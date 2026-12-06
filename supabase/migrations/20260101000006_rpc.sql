-- =====================================================================
-- Migration 006: secure RPCs for critical operations.
-- All run as SECURITY DEFINER but RE-VALIDATE the caller's permissions.
-- =====================================================================

create or replace function public._require_auth() returns void language plpgsql as $$
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if not public.has_any_role() then raise exception 'Account has no active role' using errcode = '42501'; end if;
end $$;

-- ---------------------------------------------------------------------
-- CHILDREN PRACTICE ATTENDANCE  (idempotent => safe for offline sync)
-- p_records: [{"child_id":"uuid","status":"present|absent|late|excused","note":"..."}]
-- ---------------------------------------------------------------------
create or replace function public.submit_attendance(p_group uuid, p_date date, p_records jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_today  date := public.academy_today();
  v_window int  := coalesce(nullif(public.setting_text('edit_window_days','2'),'')::int, 2);
  v_session uuid; rec jsonb; v_child uuid; v_saved int := 0; v_rejected jsonb := '[]'::jsonb;
begin
  perform public._require_auth();
  if not (public.is_admin() or public.coach_has_group(p_group)) then
    raise exception 'You are not authorised to mark attendance for this training group' using errcode = '42501';
  end if;
  if p_date > v_today then raise exception 'Attendance cannot be marked for a future date'; end if;
  if not public.is_admin() and p_date < v_today - v_window then
    raise exception 'Editing window (% days) has passed — ask an administrator to correct this date', v_window using errcode = '42501';
  end if;
  if jsonb_typeof(p_records) <> 'array' then raise exception 'p_records must be a JSON array'; end if;

  insert into public.training_sessions (group_id, session_date, status, created_by)
  values (p_group, p_date, 'completed', auth.uid())
  on conflict (group_id, session_date) do update set status = case when public.training_sessions.status = 'cancelled' then 'cancelled' else 'completed' end
  returning id into v_session;
  if exists (select 1 from public.training_sessions where id = v_session and status = 'cancelled') then
    raise exception 'This training session is cancelled';
  end if;

  for rec in select * from jsonb_array_elements(p_records) loop
    begin
      v_child := (rec->>'child_id')::uuid;
      if not exists (select 1 from public.children c where c.id = v_child
                     and (c.training_group_id = p_group or (not public.is_admin() and public.coach_has_child(c.id)))) then
        raise exception 'Child is not part of this group';
      end if;
      insert into public.children_attendance (session_id, child_id, status, note, marked_by)
      values (v_session, v_child, (rec->>'status')::public.attendance_status, nullif(rec->>'note',''), auth.uid())
      on conflict (session_id, child_id) do update
        set status = excluded.status, note = excluded.note, marked_by = auth.uid(), marked_at = now(), updated_at = now();
      v_saved := v_saved + 1;
    exception when others then
      v_rejected := v_rejected || jsonb_build_object('child_id', rec->>'child_id', 'error', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('session_id', v_session, 'saved', v_saved, 'rejected', v_rejected);
end $$;

-- ---------------------------------------------------------------------
-- PRAYER ATTENDANCE
-- ---------------------------------------------------------------------
create or replace function public.submit_prayer_attendance(p_prayer uuid, p_date date, p_records jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_today date := public.academy_today();
  v_window int := coalesce(nullif(public.setting_text('edit_window_days','2'),'')::int, 2);
  rec jsonb; v_child uuid; v_saved int := 0; v_rejected jsonb := '[]'::jsonb;
begin
  perform public._require_auth();
  if not (public.is_admin() or public.has_role('imam')) then
    raise exception 'Only the Imam or an administrator can mark prayer attendance' using errcode = '42501';
  end if;
  if not exists (select 1 from public.prayer_categories where id = p_prayer and is_enabled) then
    raise exception 'This prayer session is not enabled';
  end if;
  if p_date > v_today then raise exception 'Cannot mark prayer attendance for a future date'; end if;
  if not public.is_admin() and p_date < v_today - v_window then
    raise exception 'Editing window (% days) has passed — ask an administrator', v_window using errcode = '42501';
  end if;

  for rec in select * from jsonb_array_elements(p_records) loop
    begin
      v_child := (rec->>'child_id')::uuid;
      if not exists (select 1 from public.children where id = v_child and status = 'active') then
        raise exception 'Child not found or not active';
      end if;
      insert into public.prayer_attendance (child_id, prayer_id, prayer_date, status, marked_by)
      values (v_child, p_prayer, p_date, (rec->>'status')::public.attendance_status, auth.uid())
      on conflict (child_id, prayer_id, prayer_date) do update
        set status = excluded.status, marked_by = auth.uid(), marked_at = now(), updated_at = now();
      v_saved := v_saved + 1;
    exception when others then
      v_rejected := v_rejected || jsonb_build_object('child_id', rec->>'child_id', 'error', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('saved', v_saved, 'rejected', v_rejected);
end $$;

-- ---------------------------------------------------------------------
-- COACH PUNCH IN / OUT
-- ---------------------------------------------------------------------
create or replace function public.punch_in(p_notes text default null)
returns public.coach_attendance language plpgsql security definer set search_path = public as $$
declare
  v_coach uuid := public.my_coach_id(); v_local timestamp := public.academy_now_local();
  v_start time := coalesce(nullif(public.setting_text('coach_shift_start','15:00'),'')::time, '15:00'::time);
  v_grace int  := coalesce(nullif(public.setting_text('late_grace_minutes','10'),'')::int, 10);
  v_open public.coach_attendance; v_row public.coach_attendance; v_late boolean;
begin
  perform public._require_auth();
  if v_coach is null then raise exception 'Only coaches can punch in' using errcode = '42501'; end if;
  select * into v_open from public.coach_attendance where coach_id = v_coach and punch_out is null;
  if found then
    raise exception 'You are already punched in (since %). Punch out first — or ask an administrator to correct a missed punch-out.', v_open.punch_in;
  end if;
  v_late := v_local::time > (v_start + make_interval(mins => v_grace))
            and not exists (select 1 from public.coach_attendance where coach_id = v_coach and work_date = v_local::date);
  insert into public.coach_attendance (coach_id, work_date, punch_in, is_late, notes)
  values (v_coach, v_local::date, now(), v_late, p_notes) returning * into v_row;
  return v_row;
exception when unique_violation then
  raise exception 'You are already punched in';
end $$;

create or replace function public.punch_out(p_notes text default null)
returns public.coach_attendance language plpgsql security definer set search_path = public as $$
declare
  v_coach uuid := public.my_coach_id(); v_local timestamp := public.academy_now_local();
  v_end time := coalesce(nullif(public.setting_text('coach_shift_end','18:00'),'')::time, '18:00'::time);
  v_grace int := coalesce(nullif(public.setting_text('early_departure_grace_minutes','10'),'')::int, 10);
  v_row public.coach_attendance;
begin
  perform public._require_auth();
  if v_coach is null then raise exception 'Only coaches can punch out' using errcode = '42501'; end if;
  select * into v_row from public.coach_attendance where coach_id = v_coach and punch_out is null for update;
  if not found then raise exception 'You have no active punch-in'; end if;
  update public.coach_attendance set
    punch_out = now(),
    duration_minutes = greatest(0, floor(extract(epoch from (now() - punch_in)) / 60))::int,
    is_early_departure = (v_local::date = work_date and v_local::time < (v_end - make_interval(mins => v_grace))),
    notes = coalesce(nullif(p_notes,''), notes)
  where id = v_row.id returning * into v_row;
  return v_row;
end $$;

create or replace function public.admin_correct_coach_attendance(
  p_id uuid, p_punch_in timestamptz, p_punch_out timestamptz, p_reason text)
returns public.coach_attendance language plpgsql security definer set search_path = public as $$
declare v_old public.coach_attendance; v_row public.coach_attendance;
begin
  perform public._require_auth();
  if not public.is_admin() then raise exception 'Only administrators can correct attendance' using errcode = '42501'; end if;
  if coalesce(trim(p_reason),'') = '' then raise exception 'A reason is required for every correction'; end if;
  if p_punch_out is not null and p_punch_out < p_punch_in then raise exception 'Punch-out cannot be before punch-in'; end if;
  select * into v_old from public.coach_attendance where id = p_id for update;
  if not found then raise exception 'Attendance record not found'; end if;
  insert into public.coach_attendance_corrections (attendance_id, old_punch_in, old_punch_out, new_punch_in, new_punch_out, reason, corrected_by)
  values (p_id, v_old.punch_in, v_old.punch_out, p_punch_in, p_punch_out, p_reason, auth.uid());
  update public.coach_attendance set
    punch_in = p_punch_in, punch_out = p_punch_out,
    work_date = (p_punch_in at time zone public.setting_text('timezone','Indian/Maldives'))::date,
    duration_minutes = case when p_punch_out is null then null else floor(extract(epoch from (p_punch_out - p_punch_in)) / 60)::int end,
    corrected = true
  where id = p_id returning * into v_row;
  return v_row;
end $$;

-- ---------------------------------------------------------------------
-- MONTHLY FEES
-- ---------------------------------------------------------------------
create or replace function public._fee_writer() returns boolean language sql stable as $$
  select public.is_admin() or public.has_role('finance_officer') $$;

create or replace function public.generate_monthly_fees(p_month date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_due_day int := coalesce(nullif(public.setting_text('fee_due_day','10'),'')::int, 10);
  v_default numeric; v_created int := 0; v_skipped int := 0; r record; v_amt numeric; v_n int;
begin
  perform public._require_auth();
  if not public._fee_writer() then raise exception 'Not authorised to generate fees' using errcode = '42501'; end if;
  select amount into v_default from public.fee_structures where is_default and is_active;
  for r in
    select c.id, fs.amount as own_amount from public.children c
    left join public.fee_structures fs on fs.id = c.fee_structure_id and fs.is_active
    where c.status = 'active' and c.registration_date <= (v_month + interval '1 month - 1 day')::date
  loop
    v_amt := coalesce(r.own_amount, v_default);
    if v_amt is null or v_amt <= 0 then v_skipped := v_skipped + 1; continue; end if;
    insert into public.monthly_fees (child_id, fee_month, amount_due, due_date, created_by)
    values (r.id, v_month, v_amt, v_month + (least(v_due_day, 28) - 1), auth.uid())
    on conflict (child_id, fee_month) do nothing;
    get diagnostics v_n = row_count;
    v_created := v_created + v_n;
  end loop;
  return jsonb_build_object('month', v_month, 'created', v_created, 'skipped_no_fee', v_skipped);
end $$;

create or replace function public.recalc_fee(p_fee uuid) returns void language plpgsql security definer set search_path = public as $$
declare v_paid numeric;
begin
  select coalesce(sum(amount),0) into v_paid from public.fee_payments where monthly_fee_id = p_fee and status = 'valid';
  update public.monthly_fees set amount_paid = v_paid,
    status = case when status = 'waived' then 'waived'
                  when v_paid >= amount_due then 'paid'::public.fee_status
                  when v_paid > 0 then 'partially_paid'::public.fee_status
                  else 'pending'::public.fee_status end
  where id = p_fee;
end $$;

create or replace function public.record_fee_payment(
  p_fee uuid, p_amount numeric, p_method text default 'cash', p_paid_on date default null,
  p_reference text default null, p_note text default null)
returns public.fee_payments language plpgsql security definer set search_path = public as $$
declare
  v_fee public.monthly_fees; v_pay public.fee_payments; v_child text; v_paid_on date;
begin
  perform public._require_auth();
  if not public._fee_writer() then raise exception 'Not authorised to record payments' using errcode = '42501'; end if;
  v_paid_on := coalesce(p_paid_on, public.academy_today());
  if v_paid_on > public.academy_today() then raise exception 'Payment date cannot be in the future'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Payment amount must be greater than zero'; end if;
  select * into v_fee from public.monthly_fees where id = p_fee for update;
  if not found then raise exception 'Fee record not found'; end if;
  if v_fee.status = 'waived' then raise exception 'This fee has been waived'; end if;
  if p_amount > (v_fee.amount_due - v_fee.amount_paid) then
    raise exception 'Amount exceeds outstanding balance (%)', (v_fee.amount_due - v_fee.amount_paid);
  end if;
  insert into public.fee_payments (monthly_fee_id, receipt_no, amount, paid_on, payment_method, reference, note, received_by)
  values (p_fee, 'R-' || to_char(v_paid_on,'YYYY') || '-' || lpad(nextval('public.receipt_seq')::text, 6, '0'),
          p_amount, v_paid_on, coalesce(p_method,'cash'), p_reference, p_note, auth.uid())
  returning * into v_pay;
  select full_name into v_child from public.children where id = v_fee.child_id;
  insert into public.finance_transactions (txn_date, txn_type, category, title, description, amount, payment_method, source_type, source_id, recorded_by)
  values (v_paid_on, 'income', 'monthly_fees', 'Monthly fee — ' || v_child || ' (' || to_char(v_fee.fee_month,'Mon YYYY') || ')',
          'Receipt ' || v_pay.receipt_no, p_amount, coalesce(p_method,'cash'), 'fee_payment', v_pay.id, auth.uid());
  perform public.recalc_fee(p_fee);
  return v_pay;
end $$;

create or replace function public._reverse_txn(p_txn uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v public.finance_transactions;
begin
  select * into v from public.finance_transactions where id = p_txn for update;
  if not found then raise exception 'Transaction not found'; end if;
  if v.status = 'reversed' then raise exception 'Transaction is already reversed'; end if;
  perform set_config('app.allow_txn_update', 'on', true);
  update public.finance_transactions set status = 'reversed', reversal_reason = p_reason where id = p_txn;
  perform set_config('app.allow_txn_update', 'off', true);
  -- contra entry kept for the audit trail (status 'reversed' => excluded from totals)
  insert into public.finance_transactions (txn_date, txn_type, category, title, description, amount, payment_method,
         related_type, related_id, source_type, source_id, status, reversal_of, reversal_reason, recorded_by)
  values (public.academy_today(), v.txn_type, v.category, 'REVERSAL — ' || v.title, p_reason, v.amount, v.payment_method,
          v.related_type, v.related_id, 'reversal', v.id, 'reversed', v.id, p_reason, auth.uid());
end $$;

create or replace function public.reverse_fee_payment(p_payment uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_pay public.fee_payments; v_txn uuid;
begin
  perform public._require_auth();
  if not public._fee_writer() then raise exception 'Not authorised' using errcode = '42501'; end if;
  if coalesce(trim(p_reason),'') = '' then raise exception 'A reason is required'; end if;
  select * into v_pay from public.fee_payments where id = p_payment for update;
  if not found then raise exception 'Payment not found'; end if;
  if v_pay.status = 'reversed' then raise exception 'Payment already reversed'; end if;
  update public.fee_payments set status = 'reversed', reversal_reason = p_reason where id = p_payment;
  select id into v_txn from public.finance_transactions where source_type = 'fee_payment' and source_id = p_payment and status = 'posted';
  if v_txn is not null then perform public._reverse_txn(v_txn, p_reason); end if;
  perform public.recalc_fee(v_pay.monthly_fee_id);
end $$;

create or replace function public.waive_fee(p_fee uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_auth();
  if not public._fee_writer() then raise exception 'Not authorised' using errcode = '42501'; end if;
  if coalesce(trim(p_reason),'') = '' then raise exception 'A reason is required'; end if;
  update public.monthly_fees set status = 'waived', waived_reason = p_reason
   where id = p_fee and amount_paid = 0 and status <> 'waived';
  if not found then raise exception 'Fee not found, already waived, or already has payments'; end if;
end $$;

create or replace function public.reverse_finance_transaction(p_txn uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v public.finance_transactions;
begin
  perform public._require_auth();
  if not public.is_finance_writer() then raise exception 'Not authorised' using errcode = '42501'; end if;
  if coalesce(trim(p_reason),'') = '' then raise exception 'A reason is required'; end if;
  select * into v from public.finance_transactions where id = p_txn;
  if not found then raise exception 'Transaction not found'; end if;
  if v.source_type = 'fee_payment' then raise exception 'Reverse fee payments from the Fees screen'; end if;
  if v.source_type = 'reversal' then raise exception 'Reversal entries cannot be reversed'; end if;
  perform public._reverse_txn(p_txn, p_reason);
  if v.source_type = 'sponsorship' then update public.sponsorships set status = 'reversed' where id = v.source_id; end if;
  if v.source_type = 'event_support' then update public.event_financial_support set status = 'reversed' where id = v.source_id; end if;
end $$;

-- ---------------------------------------------------------------------
-- ANNOUNCEMENTS -> in-app notifications (extensible: add email/push workers reading notifications)
-- ---------------------------------------------------------------------
create or replace function public.create_announcement(
  p_title text, p_body text, p_category text, p_audience text, p_targets uuid[] default '{}')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; t uuid; v_ok boolean := false;
begin
  perform public._require_auth();
  if coalesce(trim(p_title),'') = '' or coalesce(trim(p_body),'') = '' then raise exception 'Title and message are required'; end if;
  p_targets := coalesce(p_targets, '{}');

  if public.is_admin() then v_ok := true;
  elsif public.has_role('finance_officer') and p_audience in ('all_parents','children') then v_ok := true;
  elsif public.has_role('exco_member') and p_audience = 'exco' then v_ok := true;
  elsif public.has_role('coach') and p_audience = 'groups' and cardinality(p_targets) > 0 then
    v_ok := true; foreach t in array p_targets loop if not public.coach_has_group(t) then v_ok := false; end if; end loop;
  elsif public.has_role('coach') and p_audience = 'children' and cardinality(p_targets) > 0 then
    v_ok := true; foreach t in array p_targets loop if not public.coach_has_child(t) then v_ok := false; end if; end loop;
  end if;
  if not v_ok then raise exception 'You are not authorised to send to this audience' using errcode = '42501'; end if;
  if p_audience in ('groups','children') and cardinality(p_targets) = 0 then raise exception 'Select at least one target'; end if;

  insert into public.announcements (title, body, category, audience, target_ids, created_by)
  values (p_title, p_body, p_category, p_audience, p_targets, auth.uid()) returning id into v_id;

  insert into public.notifications (user_id, announcement_id, title, body, kind, link)
  select distinct u.uid, v_id, p_title, left(p_body, 300), p_category, '/announcements'
  from (
    select p.id as uid from public.profiles p
      where p_audience = 'everyone' and p.is_active and exists (select 1 from public.user_roles r where r.user_id = p.id)
    union
    select pa.profile_id from public.parents pa where p_audience = 'all_parents' and pa.profile_id is not null
    union
    select pa.profile_id from public.parents pa
      join public.parent_children pc on pc.parent_id = pa.id
      join public.children c on c.id = pc.child_id
      where p_audience = 'groups' and c.training_group_id = any(p_targets) and pa.profile_id is not null
    union
    select co.profile_id from public.training_groups g join public.coaches co on co.id = g.coach_id
      where p_audience = 'groups' and g.id = any(p_targets) and co.profile_id is not null
    union
    select co.profile_id from public.coaches co
      where p_audience = 'coaches' and co.is_active and co.profile_id is not null
        and (cardinality(p_targets) = 0 or co.id = any(p_targets))
    union
    select em.profile_id from public.exco_members em where p_audience = 'exco' and em.status = 'active' and em.profile_id is not null
    union
    select pa.profile_id from public.parents pa
      join public.parent_children pc on pc.parent_id = pa.id
      where p_audience = 'children' and pc.child_id = any(p_targets) and pa.profile_id is not null
  ) u
  join public.profiles pr on pr.id = u.uid and pr.is_active
  where u.uid is not null;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- DASHBOARD DATA — SECURITY INVOKER: numbers automatically respect the caller's RLS
-- ---------------------------------------------------------------------
create or replace function public.get_dashboard_stats() returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  v_today date := public.academy_today(); v_m date := date_trunc('month', public.academy_today())::date;
  v_dow int := extract(dow from public.academy_today())::int;
begin
  return jsonb_build_object(
    'total_children',  (select count(*) from public.children),
    'active_children', (select count(*) from public.children where status = 'active'),
    'total_coaches',   (select count(*) from public.coaches where is_active),
    'todays_sessions', (select count(*) from (
        select group_id from public.training_schedules s join public.training_groups g on g.id = s.group_id and g.is_active where s.weekday = v_dow
        union select group_id from public.training_sessions where session_date = v_today and status <> 'cancelled') x),
    'att_present', (select count(*) from public.children_attendance a join public.training_sessions s on s.id = a.session_id where s.session_date = v_today and a.status = 'present'),
    'att_late',    (select count(*) from public.children_attendance a join public.training_sessions s on s.id = a.session_id where s.session_date = v_today and a.status = 'late'),
    'att_absent',  (select count(*) from public.children_attendance a join public.training_sessions s on s.id = a.session_id where s.session_date = v_today and a.status = 'absent'),
    'att_excused', (select count(*) from public.children_attendance a join public.training_sessions s on s.id = a.session_id where s.session_date = v_today and a.status = 'excused'),
    'coach_present_today', (select count(distinct coach_id) from public.coach_attendance where work_date = v_today),
    'coach_late_today',    (select count(distinct coach_id) from public.coach_attendance where work_date = v_today and is_late),
    'prayer_present_today', (select count(*) from public.prayer_attendance where prayer_date = v_today and status in ('present','late')),
    'prayer_marked_today',  (select count(*) from public.prayer_attendance where prayer_date = v_today),
    'fees_collected_month', (select coalesce(sum(amount),0) from public.fee_payments where status = 'valid' and paid_on >= v_m and paid_on < v_m + interval '1 month'),
    'fees_outstanding',     (select coalesce(sum(amount_due - amount_paid),0) from public.monthly_fees where status in ('pending','partially_paid')),
    'fees_overdue',         (select coalesce(sum(amount_due - amount_paid),0) from public.monthly_fees where status in ('pending','partially_paid') and due_date < v_today),
    'upcoming_tournaments', (select count(*) from public.tournaments where start_date >= v_today and status <> 'cancelled'),
    'upcoming_activities',  (select count(*) from public.activities where activity_date >= v_today and not is_archived),
    'upcoming_exco_meetings', (select count(*) from public.exco_meetings where meeting_date >= v_today),
    'unread_notifications', (select count(*) from public.notifications where user_id = auth.uid() and not is_read)
  );
end $$;

create or replace function public.get_attendance_trend(p_days int default 14)
returns table (day date, present int, late int, absent int, excused int)
language sql stable security invoker set search_path = public as $$
  select d::date, count(*) filter (where a.status='present')::int, count(*) filter (where a.status='late')::int,
         count(*) filter (where a.status='absent')::int, count(*) filter (where a.status='excused')::int
  from generate_series(public.academy_today() - (p_days - 1), public.academy_today(), interval '1 day') d
  left join public.training_sessions s on s.session_date = d::date
  left join public.children_attendance a on a.session_id = s.id
  group by d order by d
$$;

create or replace function public.get_fee_trend(p_months int default 6)
returns table (month date, due numeric, collected numeric)
language sql stable security invoker set search_path = public as $$
  select m::date, coalesce(sum(f.amount_due) filter (where f.status <> 'waived'),0), coalesce(sum(f.amount_paid),0)
  from generate_series(date_trunc('month', public.academy_today()) - ((p_months - 1) * interval '1 month'),
                       date_trunc('month', public.academy_today()), interval '1 month') m
  left join public.monthly_fees f on f.fee_month = m::date
  group by m order by m
$$;

grant execute on all functions in schema public to authenticated;
revoke execute on all functions in schema public from anon, public;
grant execute on function public.has_role(public.app_role), public.academy_today(), public.setting_text(text,text) to authenticated;
