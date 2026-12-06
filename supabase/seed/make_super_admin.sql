-- Run ONCE in the Supabase SQL editor after you have signed up (or created) your first user
-- in Authentication > Users. Replace the e-mail below.
insert into public.user_roles (user_id, role)
select id, 'super_admin' from public.profiles where email = 'YOUR-EMAIL@example.com'
on conflict do nothing;
