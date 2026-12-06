-- =====================================================================
-- Migration 007: storage buckets + policies, seed data
-- All buckets are PRIVATE. The app uses short-lived signed URLs.
-- Path conventions:
--   child-photos/{child_id}/{file}
--   exco-documents/{anything}
--   finance-docs/{anything}
--   academy-media/{entity_type}/{entity_id}/{file}
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit) values
  ('child-photos',   'child-photos',   false, 5242880),
  ('exco-documents', 'exco-documents', false, 26214400),
  ('finance-docs',   'finance-docs',   false, 15728640),
  ('academy-media',  'academy-media',  false, 15728640)
on conflict (id) do nothing;

create or replace function public.storage_child_id(p_name text) returns uuid language sql immutable as $$
  select case when split_part(p_name,'/',1) ~ '^[0-9a-f-]{36}$' then split_part(p_name,'/',1)::uuid end $$;

-- child photos
create policy "child photos read" on storage.objects for select to authenticated
  using (bucket_id = 'child-photos' and public.can_read_child(public.storage_child_id(name)));
create policy "child photos write" on storage.objects for insert to authenticated
  with check (bucket_id = 'child-photos' and public.is_admin());
create policy "child photos update" on storage.objects for update to authenticated
  using (bucket_id = 'child-photos' and public.is_admin());
create policy "child photos delete" on storage.objects for delete to authenticated
  using (bucket_id = 'child-photos' and public.is_admin());

-- EXCO documents (confidential)
create policy "exco docs all" on storage.objects for all to authenticated
  using (bucket_id = 'exco-documents' and public.is_exco_access())
  with check (bucket_id = 'exco-documents' and public.is_exco_access());

-- finance documents
create policy "finance docs read" on storage.objects for select to authenticated
  using (bucket_id = 'finance-docs' and public.can_view_finance());
create policy "finance docs write" on storage.objects for insert to authenticated
  with check (bucket_id = 'finance-docs' and public.is_finance_writer());
create policy "finance docs delete" on storage.objects for delete to authenticated
  using (bucket_id = 'finance-docs' and public.is_super_admin());

-- general media (activities, tournaments, fiesta, players)
create policy "media read" on storage.objects for select to authenticated
  using (bucket_id = 'academy-media' and public.is_staff());
create policy "media write" on storage.objects for insert to authenticated
  with check (bucket_id = 'academy-media' and (public.is_admin() or public.has_role('coach')));
create policy "media delete" on storage.objects for delete to authenticated
  using (bucket_id = 'academy-media' and public.is_admin());

-- ---------- seed ----------
insert into public.academy_settings (key, value, description) values
  ('academy_name',       '"FEAT Sports Academy"', 'Display name'),
  ('currency',           '"MVR"',                 'Default currency (Maldivian Rufiyaa)'),
  ('timezone',           '"Indian/Maldives"',     'IANA time zone used for "today", punch times, lateness'),
  ('coach_shift_start',  '"15:00"',               'Expected coach start time (HH:MM)'),
  ('coach_shift_end',    '"18:00"',               'Expected coach finish time (HH:MM)'),
  ('late_grace_minutes', '"10"',                  'Minutes after shift start before a punch-in is late'),
  ('early_departure_grace_minutes', '"10"',       'Minutes before shift end allowed without early-departure flag'),
  ('fee_due_day',        '"10"',                  'Day of month monthly fees fall due (1-28)'),
  ('edit_window_days',   '"2"',                   'Days a coach/imam may still edit attendance')
on conflict (key) do nothing;

insert into public.prayer_categories (code, name, sort_order, is_enabled) values
  ('fajr','Fajr',1,true), ('dhuhr','Dhuhr',2,true), ('asr','Asr',3,true), ('maghrib','Maghrib',4,true), ('isha','Isha',5,true)
on conflict (code) do nothing;

insert into public.expense_categories (name) values
  ('Equipment & kit'),('Transport'),('Venue & facilities'),('Coach allowances'),('Utilities'),
  ('Events & tournaments'),('Refreshments'),('Printing & stationery'),('Medical & first aid'),('Other')
on conflict (name) do nothing;
