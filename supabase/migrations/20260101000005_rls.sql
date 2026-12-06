-- =====================================================================
-- Migration 005: Row Level Security — EVERY table has RLS enabled.
-- Default = deny. Direct writes are limited; critical operations go
-- through SECURITY DEFINER RPCs (migration 006) that re-validate permissions.
-- =====================================================================

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ---------- settings ----------
create policy settings_read on public.academy_settings for select to authenticated using (public.has_any_role());
create policy settings_write on public.academy_settings for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

-- ---------- profiles ----------
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_staff());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_update_admin on public.profiles for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
-- (insert happens via auth trigger; deletes cascade from auth.users)

-- ---------- user_roles ----------
create policy roles_select on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy roles_write on public.user_roles for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

-- ---------- coaches / parents / links ----------
create policy coaches_select on public.coaches for select to authenticated using (public.has_any_role());
create policy coaches_write on public.coaches for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy parents_select on public.parents for select to authenticated
  using (public.is_admin() or profile_id = auth.uid());
create policy parents_write on public.parents for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy parent_children_select on public.parent_children for select to authenticated
  using (public.is_admin() or parent_id = public.my_parent_id());
create policy parent_children_write on public.parent_children for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy coach_children_select on public.coach_children for select to authenticated
  using (public.is_admin() or coach_id = public.my_coach_id());
create policy coach_children_write on public.coach_children for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- children ----------
create policy children_select on public.children for select to authenticated using (public.can_read_child(id));
create policy children_insert on public.children for insert to authenticated with check (public.is_admin());
create policy children_update on public.children for update to authenticated using (public.is_admin()) with check (public.is_admin());
-- no DELETE policy: children are never hard-deleted (use status)

-- ---------- groups / schedules / sessions ----------
create policy groups_select on public.training_groups for select to authenticated using (public.has_any_role());
create policy groups_write on public.training_groups for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy schedules_select on public.training_schedules for select to authenticated using (public.has_any_role());
create policy schedules_write on public.training_schedules for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy sessions_select on public.training_sessions for select to authenticated
  using (public.is_admin() or public.coach_has_group(group_id)
         or exists (select 1 from public.children c where c.training_group_id = group_id and (public.parent_has_child(c.id) or public.has_role('imam'))));
create policy sessions_write on public.training_sessions for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- children attendance (writes through submit_attendance RPC; admins direct) ----------
create policy attendance_select on public.children_attendance for select to authenticated using (public.can_read_child(child_id));
create policy attendance_admin_write on public.children_attendance for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- coach attendance ----------
create policy coach_att_select on public.coach_attendance for select to authenticated
  using (public.is_admin() or coach_id = public.my_coach_id());
create policy coach_att_admin on public.coach_attendance for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy coach_corr_select on public.coach_attendance_corrections for select to authenticated using (public.is_admin());

-- ---------- prayer ----------
create policy prayer_cat_select on public.prayer_categories for select to authenticated using (public.has_any_role());
create policy prayer_cat_write on public.prayer_categories for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy prayer_att_select on public.prayer_attendance for select to authenticated using (public.can_read_child(child_id));
create policy prayer_att_admin on public.prayer_attendance for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- EXCO & work plans (confidential) ----------
do $$
declare t text;
begin
  foreach t in array array['exco_members','exco_meetings','exco_meeting_attendance','meeting_minutes','exco_documents',
                           'work_plans','work_plan_objectives','work_plan_activities','work_plan_outcomes'] loop
    execute format('create policy %I on public.%I for all to authenticated using (public.is_exco_access()) with check (public.is_exco_access())', t || '_exco_all', t);
  end loop;
end $$;

-- ---------- activities ----------
create policy activities_select on public.activities for select to authenticated using (public.is_staff());
create policy activities_write on public.activities for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy act_part_select on public.activity_participants for select to authenticated using (public.is_staff());
create policy act_part_write on public.activity_participants for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- players ----------
create policy players_select on public.players for select to authenticated using (public.can_read_child(child_id));
create policy players_write on public.players for all to authenticated
  using (public.is_admin() or public.coach_has_child(child_id)) with check (public.is_admin() or public.coach_has_child(child_id));

create policy assess_select on public.player_assessments for select to authenticated
  using (exists (select 1 from public.players p where p.id = player_id and public.can_read_child(p.child_id)));
create policy assess_write on public.player_assessments for all to authenticated
  using (exists (select 1 from public.players p where p.id = player_id and (public.is_admin() or public.coach_has_child(p.child_id))))
  with check (exists (select 1 from public.players p where p.id = player_id and (public.is_admin() or public.coach_has_child(p.child_id))));

create policy achieve_select on public.player_achievements for select to authenticated
  using (exists (select 1 from public.players p where p.id = player_id and public.can_read_child(p.child_id)));
create policy achieve_write on public.player_achievements for all to authenticated
  using (exists (select 1 from public.players p where p.id = player_id and (public.is_admin() or public.coach_has_child(p.child_id))))
  with check (exists (select 1 from public.players p where p.id = player_id and (public.is_admin() or public.coach_has_child(p.child_id))));

create policy opp_select on public.opportunities for select to authenticated using (public.has_any_role());
create policy opp_write on public.opportunities for all to authenticated
  using (public.is_admin() or public.has_role('coach')) with check (public.is_admin() or public.has_role('coach'));

create policy opp_app_select on public.opportunity_applications for select to authenticated
  using (exists (select 1 from public.players p where p.id = player_id and public.can_read_child(p.child_id)));
create policy opp_app_write on public.opportunity_applications for all to authenticated
  using (exists (select 1 from public.players p where p.id = player_id and (public.is_admin() or public.coach_has_child(p.child_id))))
  with check (exists (select 1 from public.players p where p.id = player_id and (public.is_admin() or public.coach_has_child(p.child_id))));

-- ---------- tournaments & fiesta: readable by any role holder, admin writes ----------
do $$
declare t text;
begin
  foreach t in array array['tournaments','tournament_teams','tournament_players','tournament_fixtures','tournament_results',
                           'tournament_awards','feat_fiesta_events','fiesta_categories','fiesta_participants','fiesta_schedule','fiesta_results'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.has_any_role())', t || '_sel', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t || '_wr', t);
  end loop;
end $$;

-- ---------- attachments ----------
create policy attach_select on public.attachments for select to authenticated using (
  case scope
    when 'exco'    then public.is_exco_access()
    when 'finance' then public.can_view_finance()
    else public.is_staff()
  end);
create policy attach_insert on public.attachments for insert to authenticated with check (
  uploaded_by = auth.uid() and case scope
    when 'exco'    then public.is_exco_access()
    when 'finance' then public.is_finance_writer()
    else public.is_admin() or public.has_role('coach')
  end);
create policy attach_delete on public.attachments for delete to authenticated using (
  case scope
    when 'exco'    then public.is_exco_access()
    when 'finance' then public.is_super_admin()
    else public.is_admin()
  end);

-- ---------- finance ----------
create policy exp_cat_select on public.expense_categories for select to authenticated using (public.can_view_finance());
create policy exp_cat_write on public.expense_categories for all to authenticated using (public.is_finance_writer()) with check (public.is_finance_writer());

create policy sponsors_select on public.sponsors for select to authenticated using (public.can_view_finance());
create policy sponsors_write on public.sponsors for all to authenticated using (public.is_finance_writer()) with check (public.is_finance_writer());

create policy sponsorships_select on public.sponsorships for select to authenticated using (public.can_view_finance());
create policy sponsorships_insert on public.sponsorships for insert to authenticated with check (public.is_finance_writer() and recorded_by = auth.uid());
create policy event_support_select on public.event_financial_support for select to authenticated using (public.can_view_finance());
create policy event_support_insert on public.event_financial_support for insert to authenticated with check (public.is_finance_writer() and recorded_by = auth.uid());
-- sponsorship / support reversal happens via reverse_finance_source() RPC

create policy txn_select on public.finance_transactions for select to authenticated using (public.can_view_finance());
create policy txn_insert on public.finance_transactions for insert to authenticated
  with check (public.is_finance_writer() and recorded_by = auth.uid() and status = 'posted' and reversal_of is null
              and source_type is null);   -- manual entries only; sourced entries come from triggers/RPCs
-- no UPDATE / DELETE policy + immutability trigger => controlled reversal only

create policy fee_struct_select on public.fee_structures for select to authenticated using (public.can_view_finance());
create policy fee_struct_write on public.fee_structures for all to authenticated using (public.is_finance_writer()) with check (public.is_finance_writer());

create policy monthly_fees_select on public.monthly_fees for select to authenticated
  using (public.can_view_finance() or public.parent_has_child(child_id));
-- monthly_fees / fee_payments: writes ONLY through RPCs
create policy fee_payments_select on public.fee_payments for select to authenticated
  using (public.can_view_finance() or exists (select 1 from public.monthly_fees f where f.id = monthly_fee_id and public.parent_has_child(f.child_id)));

-- ---------- announcements / notifications ----------
create policy announcements_select on public.announcements for select to authenticated using (
  public.is_admin() or created_by = auth.uid()
  or exists (select 1 from public.notifications n where n.announcement_id = announcements.id and n.user_id = auth.uid()));
-- creation only via create_announcement() RPC

create policy notifications_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

-- ---------- audit ----------
create policy audit_select on public.audit_logs for select to authenticated using (public.is_admin());

-- ---------- table privileges: authenticated only; anon gets nothing ----------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
-- audit logs: read-only to clients
revoke insert, update, delete on public.audit_logs from authenticated;
revoke insert, update, delete on public.coach_attendance_corrections from authenticated;
revoke delete on public.finance_transactions, public.fee_payments, public.monthly_fees,
                  public.sponsorships, public.event_financial_support from authenticated;
-- direct inserts of operational records blocked in favour of RPCs
revoke insert, delete on public.coach_attendance from authenticated;
revoke insert, update, delete on public.monthly_fees, public.fee_payments from authenticated;
revoke insert, update, delete on public.announcements from authenticated;
revoke insert on public.notifications from authenticated;
revoke update on public.finance_transactions from authenticated;
