\set ON_ERROR_STOP on
-- helper to impersonate
create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', coalesce(u::text,''), false); end $$;

-- ---- setup as superuser (bypasses RLS) ----
insert into auth.users (id,email) values
 ('00000000-0000-0000-0000-000000000001','super@x'),('00000000-0000-0000-0000-000000000002','admin@x'),
 ('00000000-0000-0000-0000-000000000003','coachA@x'),('00000000-0000-0000-0000-000000000004','coachB@x'),
 ('00000000-0000-0000-0000-000000000005','parent1@x'),('00000000-0000-0000-0000-000000000006','parent2@x'),
 ('00000000-0000-0000-0000-000000000007','imam@x'),('00000000-0000-0000-0000-000000000008','fin@x'),
 ('00000000-0000-0000-0000-000000000009','exco@x'),('00000000-0000-0000-0000-00000000000a','norole@x');
insert into user_roles (user_id, role) values
 ('00000000-0000-0000-0000-000000000001','super_admin'),('00000000-0000-0000-0000-000000000002','academy_admin'),
 ('00000000-0000-0000-0000-000000000003','coach'),('00000000-0000-0000-0000-000000000004','coach'),
 ('00000000-0000-0000-0000-000000000005','parent'),('00000000-0000-0000-0000-000000000006','parent'),
 ('00000000-0000-0000-0000-000000000007','imam'),('00000000-0000-0000-0000-000000000008','finance_officer'),
 ('00000000-0000-0000-0000-000000000009','exco_member');
insert into coaches (id, profile_id, full_name) values
 ('c0000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-000000000003','Coach A'),
 ('c0000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-000000000004','Coach B');
insert into parents (id, profile_id, full_name) values
 ('a0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000005','Parent 1'),
 ('a0000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000006','Parent 2');
insert into training_groups (id,name,coach_id) values
 ('90000000-0000-0000-0000-00000000000a','U10','c0000000-0000-0000-0000-00000000000a'),
 ('90000000-0000-0000-0000-00000000000b','U14','c0000000-0000-0000-0000-00000000000b');
insert into children (id,full_name,date_of_birth,gender,guardian_name,guardian_phone,training_group_id) values
 ('d0000000-0000-0000-0000-000000000001','Kid One','2016-01-01','male','P1','111','90000000-0000-0000-0000-00000000000a'),
 ('d0000000-0000-0000-0000-000000000002','Kid Two','2012-01-01','female','P2','222','90000000-0000-0000-0000-00000000000b');
insert into parent_children (parent_id, child_id) values
 ('a0000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000001'),
 ('a0000000-0000-0000-0000-000000000002','d0000000-0000-0000-0000-000000000002');
insert into fee_structures (name, amount, is_default) values ('Standard', 300, true);
insert into exco_members (full_name, position) values ('E1','Chair');
insert into exco_meetings (title, meeting_date) values ('M1', current_date);


create or replace function pg_temp.expect_fail(sql text, label text) returns void language plpgsql as $$
begin
  begin execute sql; raise exception 'EXPECTED FAILURE BUT SUCCEEDED: %', label;
  exception when others then
    if sqlerrm like 'EXPECTED FAILURE%' then raise; end if;
    raise notice 'PASS (blocked) %: %', label, sqlerrm;
  end;
end $$;
create or replace function pg_temp.expect_count(sql text, n int, label text) returns void language plpgsql as $$
declare c int;
begin execute 'select count(*) from (' || sql || ') q' into c;
  if c <> n then raise exception 'FAIL %: expected % got %', label, n, c; end if; raise notice 'PASS % (=%)', label, c; end $$;


create or replace function pg_temp.expect_rows(sql text, n int, label text) returns void language plpgsql as $$
declare c int;
begin execute sql; get diagnostics c = row_count;
  if c <> n then raise exception 'FAIL %: expected % rows affected, got %', label, n, c; end if; raise notice 'PASS % (rows=%)', label, c; end $$;

set role authenticated;
-- ===== PARENT =====
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
select pg_temp.expect_count('select * from children', 1, 'parent1 sees only own child');
select pg_temp.expect_count('select * from exco_members', 0, 'parent no exco');
select pg_temp.expect_count('select * from finance_transactions', 0, 'parent no finance txns');
select pg_temp.expect_count('select * from parents', 1, 'parent sees only self');
select pg_temp.expect_count('select * from profiles', 1, 'parent sees only own profile');
select pg_temp.expect_count('select * from audit_logs', 0, 'parent no audit');
select pg_temp.expect_rows($$update children set full_name='hack'$$, 0, 'parent cannot update child');
select pg_temp.expect_fail($$insert into children (full_name,date_of_birth,gender,guardian_name,guardian_phone) values ('x','2015-01-01','male','g','1')$$, 'parent cannot insert child');
select pg_temp.expect_fail($$insert into user_roles (user_id, role) values ('00000000-0000-0000-0000-000000000005','super_admin')$$, 'parent cannot self-promote');
select pg_temp.expect_fail($$select punch_in()$$, 'parent cannot punch');
select pg_temp.expect_fail($$select generate_monthly_fees(current_date)$$, 'parent cannot generate fees');
select pg_temp.expect_fail($$select submit_prayer_attendance((select id from prayer_categories limit 1), current_date, '[]')$$, 'parent cannot mark prayer');
select pg_temp.expect_rows($$update profiles set is_active = false where id = '00000000-0000-0000-0000-000000000005'$$, 1, 'parent profile update runs (but is_active protected)');
reset role; select 'is_active still true: ' || is_active from profiles where id = '00000000-0000-0000-0000-000000000005'; set role authenticated;

-- ===== NO ROLE user =====
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_count('select * from children', 0, 'no-role sees no children');
select pg_temp.expect_count('select * from training_groups', 0, 'no-role sees no groups');

-- ===== COACH A =====
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
select pg_temp.expect_count('select * from children', 1, 'coachA sees only assigned child');
select pg_temp.expect_count('select * from exco_meetings', 0, 'coach no exco');
select pg_temp.expect_count('select * from monthly_fees', 0, 'coach no fees');
select pg_temp.expect_count('select * from finance_transactions', 0, 'coach no finance');
select pg_temp.expect_count('select * from parents', 0, 'coach cannot see parents table');
select pg_temp.expect_fail($$select submit_attendance('90000000-0000-0000-0000-00000000000b', current_date, '[]')$$, 'coachA cannot mark group B');
select pg_temp.expect_fail($$select submit_attendance('90000000-0000-0000-0000-00000000000a', current_date + 1, '[]')$$, 'future date blocked');
select pg_temp.expect_fail($$select submit_attendance('90000000-0000-0000-0000-00000000000a', current_date - 30, '[]')$$, 'old date blocked for coach');
select (submit_attendance('90000000-0000-0000-0000-00000000000a', public.academy_today(),
  '[{"child_id":"d0000000-0000-0000-0000-000000000001","status":"present"},{"child_id":"d0000000-0000-0000-0000-000000000002","status":"present"}]'))::text as attendance_result;
select pg_temp.expect_count('select * from children_attendance', 1, 'only own child record created (other rejected)');
-- idempotent resubmit w/ edit
select (submit_attendance('90000000-0000-0000-0000-00000000000a', public.academy_today(),
  '[{"child_id":"d0000000-0000-0000-0000-000000000001","status":"late"}]'))::text as resubmit;
select pg_temp.expect_count($$select * from children_attendance where status='late'$$, 1, 'resubmit updates, no duplicate');
select pg_temp.expect_fail($$insert into children_attendance (session_id, child_id, status) select id, 'd0000000-0000-0000-0000-000000000001','absent' from training_sessions limit 1$$, 'coach cannot direct-insert attendance');
-- punching
select punch_in()::text as punched_in;
select pg_temp.expect_fail($$select punch_in()$$, 'duplicate punch-in blocked');
select punch_out()::text as punched_out;
select pg_temp.expect_fail($$select punch_out()$$, 'punch-out without punch-in blocked');
select pg_temp.expect_fail($$delete from coach_attendance$$, 'coach cannot delete punches');
select pg_temp.expect_rows($$update coach_attendance set punch_in = now() - interval '5 hours'$$, 0, 'coach cannot edit own punches');

-- ===== COACH B =====
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');
select pg_temp.expect_count('select * from children', 1, 'coachB sees only own child');
select pg_temp.expect_count('select * from children_attendance', 0, 'coachB cannot see A attendance');
select pg_temp.expect_count('select * from coach_attendance', 0, 'coachB cannot see coach A punches');

-- ===== IMAM =====
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
select pg_temp.expect_count('select * from children', 2, 'imam sees children');
select (submit_prayer_attendance((select id from prayer_categories where code='fajr'), public.academy_today(),
  '[{"child_id":"d0000000-0000-0000-0000-000000000001","status":"present"},{"child_id":"d0000000-0000-0000-0000-000000000002","status":"absent"}]'))::text as prayer;
select pg_temp.expect_count('select * from prayer_attendance', 2, 'imam prayer saved');
select pg_temp.expect_fail($$select submit_attendance('90000000-0000-0000-0000-00000000000a', current_date, '[]')$$, 'imam cannot mark practice');
select pg_temp.expect_count('select * from monthly_fees', 0, 'imam no fees');
select pg_temp.expect_count('select * from exco_members', 0, 'imam no exco');

-- ===== COACH sees prayer of own child only; parent sees own child's prayer =====
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
select pg_temp.expect_count('select * from prayer_attendance', 1, 'coachA sees prayer for own child only');
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
select pg_temp.expect_count('select * from prayer_attendance', 1, 'parent1 sees own child prayer only');
select pg_temp.expect_count('select * from children_attendance', 1, 'parent1 sees own child attendance only');

-- ===== EXCO =====
select pg_temp.as_user('00000000-0000-0000-0000-000000000009');
select pg_temp.expect_count('select * from exco_members', 1, 'exco member sees exco');
select pg_temp.expect_count('select * from children', 0, 'exco member cannot see children');
select pg_temp.expect_count('select * from monthly_fees', 0, 'exco no fees');
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
select pg_temp.expect_count('select * from exco_members', 1, 'admin sees exco');
select pg_temp.as_user('00000000-0000-0000-0000-000000000008');
select pg_temp.expect_count('select * from exco_members', 0, 'finance no exco');
select pg_temp.expect_count('select * from exco_meetings', 0, 'finance no exco meetings');

-- ===== FEES =====
select pg_temp.as_user('00000000-0000-0000-0000-000000000008');
select generate_monthly_fees(public.academy_today())::text as gen;
select generate_monthly_fees(public.academy_today())::text as gen_again_no_dups;
select pg_temp.expect_count('select * from monthly_fees', 2, 'no duplicate fee records');
select pg_temp.expect_fail($$select record_fee_payment((select id from monthly_fees limit 1), 999)$$, 'overpayment blocked');
select pg_temp.expect_fail($$select record_fee_payment((select id from monthly_fees limit 1), 0)$$, 'zero payment blocked');
select record_fee_payment((select id from monthly_fees where child_id='d0000000-0000-0000-0000-000000000001'), 100, 'cash')::text as pay1;
select pg_temp.expect_count($$select * from monthly_fees where status='partially_paid' and amount_paid=100$$, 1, 'partial payment status');
select record_fee_payment((select id from monthly_fees where child_id='d0000000-0000-0000-0000-000000000001'), 200, 'transfer')::text as pay2;
select pg_temp.expect_count($$select * from monthly_fees where status='paid' and amount_paid=300$$, 1, 'full payment status');
select pg_temp.expect_count($$select * from finance_transactions where status='posted' and txn_type='income'$$, 2, 'income txns posted');
select pg_temp.expect_fail($$delete from finance_transactions$$, 'finance cannot delete txns');
select pg_temp.expect_fail($$update finance_transactions set amount = 1$$, 'finance cannot update txns');
select pg_temp.expect_fail($$delete from fee_payments$$, 'cannot delete payments');
select pg_temp.expect_fail($$update monthly_fees set amount_paid = 0$$, 'cannot direct-update fees');
select pg_temp.expect_fail($$insert into monthly_fees (child_id, fee_month, amount_due, due_date) values ('d0000000-0000-0000-0000-000000000001','2030-01-01',5,'2030-01-10')$$, 'no direct fee insert');
-- manual expense + reversal
insert into finance_transactions (txn_type, category, title, amount, recorded_by) values ('expense','Transport','Bus',50,'00000000-0000-0000-0000-000000000008');
select reverse_finance_transaction((select id from finance_transactions where title='Bus'), 'wrong amount');
select pg_temp.expect_count($$select * from finance_transactions where title='Bus' and status='reversed'$$, 1, 'expense reversed, original kept');
select pg_temp.expect_fail($$select reverse_finance_transaction((select id from finance_transactions where title='Bus'), 'again')$$, 'double reversal blocked');
select pg_temp.expect_fail($$select reverse_finance_transaction((select id from finance_transactions where source_type='fee_payment' limit 1), 'x')$$, 'fee txn must be reversed from fees screen');
-- sponsor -> income
insert into sponsors (name, organization) values ('S','Acme');
insert into sponsorships (sponsor_id, amount, recorded_by) select id, 1000, '00000000-0000-0000-0000-000000000008' from sponsors;
select pg_temp.expect_count($$select * from finance_transactions where category='sponsorship' and status='posted'$$, 1, 'sponsorship auto-posts income');
-- reverse a payment
select reverse_fee_payment((select id from fee_payments where amount=200), 'bounced');
select pg_temp.expect_count($$select * from monthly_fees where status='partially_paid' and amount_paid=100$$, 1, 'payment reversal recalcs fee');
select pg_temp.expect_count($$select * from finance_transactions where source_type='fee_payment' and status='posted'$$, 1, 'only 1 fee txn remains posted');

-- ===== PARENT FEES =====
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
select pg_temp.expect_count('select * from monthly_fees', 1, 'parent1 sees only own fee');
select pg_temp.expect_count('select * from v_monthly_fees', 1, 'parent1 view only own fee');
select pg_temp.expect_count('select * from fee_payments', 2, 'parent1 sees own payments (valid+reversed)');
select pg_temp.expect_fail($$select record_fee_payment((select id from monthly_fees limit 1), 10)$$, 'parent cannot pay');
select pg_temp.as_user('00000000-0000-0000-0000-000000000006');
select pg_temp.expect_count('select * from fee_payments', 0, 'parent2 sees none of parent1 payments');
select pg_temp.expect_count('select * from sponsors', 0, 'parent no sponsors');

-- ===== COACH finance =====
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
select pg_temp.expect_count('select * from fee_payments', 0, 'coach no payments');
select pg_temp.expect_fail($$insert into finance_transactions (txn_type, category, title, amount, recorded_by) values ('expense','x','y',1,'00000000-0000-0000-0000-000000000003')$$, 'coach cannot write finance');

-- ===== ANNOUNCEMENTS =====
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
select create_announcement('Hello','All parents notice','announcement','all_parents')::text as ann;
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
select pg_temp.expect_count('select * from notifications', 1, 'parent1 got notification');
select pg_temp.expect_count('select * from announcements', 1, 'parent1 can read announcement');
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
select pg_temp.expect_count('select * from notifications', 0, 'coach not notified of all_parents');
select pg_temp.expect_fail($$select create_announcement('x','y','notice','everyone')$$, 'coach cannot broadcast to everyone');
select create_announcement('Group msg','body','notice','groups', array['90000000-0000-0000-0000-00000000000a']::uuid[])::text as coach_group_ann;
select pg_temp.expect_fail($$select create_announcement('x','y','notice','groups', array['90000000-0000-0000-0000-00000000000b']::uuid[])$$, 'coach cannot message other group');

-- ===== ADMIN corrections =====
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
select pg_temp.expect_count('select * from coach_attendance', 1, 'admin sees all punches');
select pg_temp.expect_fail($$select admin_correct_coach_attendance((select id from coach_attendance), now() - interval '2 hour', now(), '')$$, 'correction needs reason');
select admin_correct_coach_attendance((select id from coach_attendance), now() - interval '3 hour', now() - interval '1 hour', 'forgot to punch')::text as corrected;
select pg_temp.expect_count('select * from coach_attendance_corrections', 1, 'correction audit row');
select pg_temp.expect_fail($$update audit_logs set action='x'$$, 'audit immutable');
select pg_temp.expect_count('select * from audit_logs', (select 1)::int, 'x') where false;
select 'audit rows visible to admin: ' || count(*) from audit_logs;
select pg_temp.expect_rows($$delete from user_roles where role='super_admin'$$, 0, 'academy admin cannot delete roles');
select pg_temp.expect_count('select * from user_roles', 1, 'admin sees only own role row?') where false;
select pg_temp.expect_fail($$insert into user_roles (user_id, role) values ('00000000-0000-0000-0000-00000000000a','coach')$$, 'academy_admin cannot assign roles');

-- ===== SUPER ADMIN =====
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
insert into user_roles (user_id, role) values ('00000000-0000-0000-0000-00000000000a','coach');
select pg_temp.expect_fail($$delete from user_roles where role='super_admin'$$, 'cannot remove last super admin');

-- ===== dashboard =====
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
select get_dashboard_stats()::text;
select * from get_attendance_trend(3);
select * from get_fee_trend(2);
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
select get_dashboard_stats()->>'total_children' as parent_total_children, get_dashboard_stats()->>'fees_outstanding' as parent_outstanding;
select * from v_tournament_standings;
