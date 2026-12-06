-- =====================================================================
-- Migration 004: helper functions (used by RLS), triggers, audit
-- =====================================================================

-- ---------- settings helpers ----------
create or replace function public.setting_text(p_key text, p_default text)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select value #>> '{}' from public.academy_settings where key = p_key), p_default)
$$;

create or replace function public.academy_now_local()
returns timestamp language sql stable security definer set search_path = public as $$
  select now() at time zone public.setting_text('timezone','Indian/Maldives')
$$;

create or replace function public.academy_today()
returns date language sql stable security definer set search_path = public as $$
  select public.academy_now_local()::date
$$;

-- ---------- identity / role helpers (SECURITY DEFINER: avoid RLS recursion) ----------
create or replace function public.has_role(r public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    where ur.user_id = auth.uid() and ur.role = r and p.is_active
  )
$$;

create or replace function public.is_super_admin() returns boolean language sql stable as $$
  select public.has_role('super_admin') $$;
create or replace function public.is_admin() returns boolean language sql stable as $$
  select public.has_role('super_admin') or public.has_role('academy_admin') $$;
-- may WRITE finance data
create or replace function public.is_finance_writer() returns boolean language sql stable as $$
  select public.has_role('super_admin') or public.has_role('finance_officer') $$;
-- may READ finance data
create or replace function public.can_view_finance() returns boolean language sql stable as $$
  select public.has_role('super_admin') or public.has_role('academy_admin') or public.has_role('finance_officer') $$;
-- EXCO confidential access: EXCO members + administrators
create or replace function public.is_exco_access() returns boolean language sql stable as $$
  select public.has_role('super_admin') or public.has_role('academy_admin') or public.has_role('exco_member') $$;
-- any internal staff role (not parent)
create or replace function public.is_staff() returns boolean language sql stable as $$
  select public.has_role('super_admin') or public.has_role('academy_admin') or public.has_role('coach')
      or public.has_role('imam') or public.has_role('exco_member') or public.has_role('finance_officer') $$;
create or replace function public.has_any_role() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles ur join public.profiles p on p.id = ur.user_id
                 where ur.user_id = auth.uid() and p.is_active)
$$;

create or replace function public.my_coach_id() returns uuid
language sql stable security definer set search_path = public as $$
  select c.id from public.coaches c
  join public.profiles p on p.id = c.profile_id
  where c.profile_id = auth.uid() and c.is_active and p.is_active
$$;

create or replace function public.my_parent_id() returns uuid
language sql stable security definer set search_path = public as $$
  select pa.id from public.parents pa
  join public.profiles p on p.id = pa.profile_id
  where pa.profile_id = auth.uid() and p.is_active
$$;

-- Parent ownership check
create or replace function public.parent_has_child(p_child uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.parent_children pc
    join public.parents pa on pa.id = pc.parent_id
    join public.profiles pr on pr.id = pa.profile_id
    where pc.child_id = p_child and pa.profile_id = auth.uid() and pr.is_active
  )
$$;

-- Coach assignment check (assigned directly, via coach_children, or via the group's coach)
create or replace function public.coach_has_child(p_child uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_coach_id() is not null and exists (
    select 1 from public.children ch
    where ch.id = p_child and (
      ch.assigned_coach_id = public.my_coach_id()
      or exists (select 1 from public.coach_children cc where cc.child_id = ch.id and cc.coach_id = public.my_coach_id())
      or exists (select 1 from public.training_groups g where g.id = ch.training_group_id and g.coach_id = public.my_coach_id())
    )
  )
$$;

create or replace function public.coach_has_group(p_group uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_coach_id() is not null and (
    exists (select 1 from public.training_groups g where g.id = p_group and g.coach_id = public.my_coach_id())
    or exists (select 1 from public.children ch where ch.training_group_id = p_group
               and (ch.assigned_coach_id = public.my_coach_id()
                    or exists (select 1 from public.coach_children cc where cc.child_id = ch.id and cc.coach_id = public.my_coach_id())))
  )
$$;

-- Who may READ a child's record (basic profile, attendance, prayer). Finance may read for fee work.
create or replace function public.can_read_child(p_child uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or public.has_role('imam') or public.has_role('finance_officer')
      or public.coach_has_child(p_child) or public.parent_has_child(p_child)
$$;

-- ---------- generic triggers ----------
create or replace function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_logs (actor_id, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), tg_op, tg_table_name,
          coalesce(to_jsonb(new)->>'id', to_jsonb(old)->>'id', to_jsonb(new)->>'key', to_jsonb(old)->>'key'),
          case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

-- attach updated_at + audit triggers
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','coaches','parents','fee_structures','training_groups','children','exco_members','exco_meetings',
    'meeting_minutes','work_plans','work_plan_activities','activities','players','opportunities',
    'opportunity_applications','tournaments','feat_fiesta_events','monthly_fees'] loop
    execute format('create trigger trg_%I_updated before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;

  foreach t in array array[
    'user_roles','profiles','children','parent_children','coach_children','coaches','parents','training_groups',
    'children_attendance','coach_attendance','prayer_attendance','prayer_categories','exco_members','exco_meetings',
    'exco_meeting_attendance','meeting_minutes','exco_documents','work_plans','work_plan_activities','activities',
    'players','opportunities','tournaments','tournament_results','feat_fiesta_events','sponsors','sponsorships',
    'event_financial_support','fee_structures','monthly_fees','fee_payments','finance_transactions',
    'announcements','academy_settings'] loop
    execute format('create trigger trg_%I_audit after insert or update or delete on public.%I for each row execute function public.audit_row()', t, t);
  end loop;
end $$;

-- audit logs are append-only
create or replace function public.block_mutation() returns trigger language plpgsql as $$
begin raise exception 'Table % is append-only', tg_table_name using errcode = '42501'; end $$;
create trigger trg_audit_logs_immutable before update or delete on public.audit_logs
  for each row execute function public.block_mutation();
create trigger trg_corrections_immutable before update or delete on public.coach_attendance_corrections
  for each row execute function public.block_mutation();

-- ---------- registration number ----------
create or replace function public.set_child_reg_no() returns trigger language plpgsql as $$
begin
  if new.reg_no is null or new.reg_no = '' then
    new.reg_no := 'FEAT-' || to_char(coalesce(new.registration_date, current_date), 'YY') || '-' ||
                  lpad(nextval('public.child_reg_seq')::text, 4, '0');
  end if;
  return new;
end $$;
create trigger trg_children_reg_no before insert on public.children
  for each row execute function public.set_child_reg_no();

-- ---------- new auth user => profile ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email, phone)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)), new.email,
          new.raw_user_meta_data->>'phone')
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- non-admins may not change privileged profile fields
create or replace function public.protect_profile() returns trigger language plpgsql as $$
begin
  if not public.is_admin() then
    new.is_active := old.is_active;
    new.email := old.email;
    new.id := old.id;
  end if;
  return new;
end $$;
create trigger trg_profiles_protect before update on public.profiles
  for each row execute function public.protect_profile();

-- prevent removing the last super admin / self-lockout
create or replace function public.protect_super_admin() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'super_admin' and (select count(*) from public.user_roles where role = 'super_admin' and id <> old.id) = 0 then
    raise exception 'Cannot remove the last Super Administrator';
  end if;
  return old;
end $$;
create trigger trg_user_roles_last_super before delete on public.user_roles
  for each row execute function public.protect_super_admin();

-- ---------- finance immutability ----------
-- finance_transactions: no DELETE ever; UPDATE only through reversal functions (app.allow_txn_update)
create or replace function public.guard_finance_txn() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Financial transactions cannot be deleted. Use a reversal entry.' using errcode = '42501';
  end if;
  if coalesce(current_setting('app.allow_txn_update', true), '') <> 'on' then
    raise exception 'Financial transactions are immutable. Use a reversal/correction entry.' using errcode = '42501';
  end if;
  -- even in reversal mode only status/reversal_reason may change
  if new.amount <> old.amount or new.txn_type <> old.txn_type or new.txn_date <> old.txn_date
     or new.category <> old.category or new.title <> old.title then
    raise exception 'Immutable financial fields cannot be changed';
  end if;
  return new;
end $$;
create trigger trg_finance_txn_guard before update or delete on public.finance_transactions
  for each row execute function public.guard_finance_txn();

create or replace function public.guard_no_delete() returns trigger language plpgsql as $$
begin raise exception 'Deleting records from % is not allowed', tg_table_name using errcode = '42501'; end $$;
create trigger trg_fee_payments_nodelete before delete on public.fee_payments
  for each row execute function public.guard_no_delete();
create trigger trg_monthly_fees_nodelete before delete on public.monthly_fees
  for each row execute function public.guard_no_delete();
create trigger trg_sponsorships_nodelete before delete on public.sponsorships
  for each row execute function public.guard_no_delete();
create trigger trg_event_support_nodelete before delete on public.event_financial_support
  for each row execute function public.guard_no_delete();

-- sponsorships / event support automatically post an income transaction
create or replace function public.post_sponsorship_income() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  select coalesce(nullif(organization,''), name) into v_name from public.sponsors where id = new.sponsor_id;
  insert into public.finance_transactions
    (txn_date, txn_type, category, title, description, amount, related_type, related_id, source_type, source_id, recorded_by)
  values (new.sponsored_on, 'income', 'sponsorship', 'Sponsorship — ' || v_name, new.purpose, new.amount,
          new.related_type, new.related_id, 'sponsorship', new.id, coalesce(new.recorded_by, auth.uid()));
  return new;
end $$;
create trigger trg_sponsorship_income after insert on public.sponsorships
  for each row execute function public.post_sponsorship_income();

create or replace function public.post_support_income() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.finance_transactions
    (txn_date, txn_type, category, title, description, amount, related_type, related_id, source_type, source_id, recorded_by)
  values (new.received_on, 'income', 'event_contribution', 'Event support — ' || new.event_name || ' (' || new.supporter || ')',
          new.purpose, new.amount, new.related_type, new.related_id, 'event_support', new.id, coalesce(new.recorded_by, auth.uid()));
  return new;
end $$;
create trigger trg_support_income after insert on public.event_financial_support
  for each row execute function public.post_support_income();

-- ---------- view: fees with effective (overdue-aware) status ----------
create or replace view public.v_monthly_fees with (security_invoker = on) as
select f.*,
       (f.amount_due - f.amount_paid) as balance,
       case
         when f.status in ('paid','waived') then f.status::text
         when f.due_date < public.academy_today() then 'overdue'
         else f.status::text
       end as effective_status,
       c.full_name as child_name, c.reg_no, c.training_group_id
from public.monthly_fees f
join public.children c on c.id = f.child_id;

-- ---------- view: tournament standings ----------
create or replace view public.v_tournament_standings with (security_invoker = on) as
with m as (
  select f.tournament_id, f.home_team_id as team_id, r.home_score as gf, r.away_score as ga from public.tournament_fixtures f join public.tournament_results r on r.fixture_id = f.id
  union all
  select f.tournament_id, f.away_team_id, r.away_score, r.home_score from public.tournament_fixtures f join public.tournament_results r on r.fixture_id = f.id
)
select t.id as team_id, t.tournament_id, t.name as team_name, t.group_label,
       count(m.team_id)::int as played,
       count(*) filter (where m.gf > m.ga)::int as won,
       count(*) filter (where m.gf = m.ga)::int as drawn,
       count(*) filter (where m.gf < m.ga)::int as lost,
       coalesce(sum(m.gf),0)::int as gf, coalesce(sum(m.ga),0)::int as ga,
       (coalesce(sum(m.gf),0) - coalesce(sum(m.ga),0))::int as gd,
       (count(*) filter (where m.gf > m.ga) * tn.points_win
        + count(*) filter (where m.gf = m.ga) * tn.points_draw
        + count(*) filter (where m.gf < m.ga) * tn.points_loss)::int as points
from public.tournament_teams t
join public.tournaments tn on tn.id = t.tournament_id
left join m on m.team_id = t.id
group by t.id, t.tournament_id, t.name, t.group_label, tn.points_win, tn.points_draw, tn.points_loss;
