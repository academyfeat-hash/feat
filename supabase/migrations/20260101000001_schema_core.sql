-- =====================================================================
-- FEAT Sports Academy — Migration 001: core schema (people, groups, attendance)
-- =====================================================================
create extension if not exists pgcrypto;

-- ---------- ENUMS ----------
create type public.app_role as enum
  ('super_admin','academy_admin','exco_member','coach','imam','parent','finance_officer');
create type public.child_status as enum ('active','inactive','suspended','graduated');
create type public.gender_type as enum ('male','female');
create type public.attendance_status as enum ('present','absent','late','excused');
create type public.exco_attendance_status as enum ('present','absent','apology','late');
create type public.fee_status as enum ('pending','partially_paid','paid','waived');
create type public.txn_type as enum ('income','expense');
create type public.txn_status as enum ('posted','reversed');
create type public.work_status as enum ('not_started','in_progress','completed','delayed','cancelled');

-- ---------- SETTINGS ----------
create table public.academy_settings (
  key         text primary key,
  value       jsonb not null,
  description text,
  updated_by  uuid,
  updated_at  timestamptz not null default now()
);

-- ---------- PROFILES / ROLES ----------
create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null default '',
  email       text,
  phone       text,
  avatar_path text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.user_roles (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  role       public.app_role not null,
  granted_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (user_id, role)
);
create index on public.user_roles (user_id);

-- ---------- COACHES / PARENTS ----------
create table public.coaches (
  id             uuid primary key default gen_random_uuid(),
  profile_id     uuid unique references public.profiles(id) on delete set null,
  full_name      text not null,
  phone          text,
  email          text,
  specialization text,
  is_active      boolean not null default true,
  joined_on      date,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table public.parents (
  id         uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles(id) on delete set null,
  full_name  text not null,
  phone      text,
  email      text,
  address    text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- FEE STRUCTURES (needed by children) ----------
create table public.fee_structures (
  id             uuid primary key default gen_random_uuid(),
  name           text not null unique,
  amount         numeric(12,2) not null check (amount >= 0),
  is_default     boolean not null default false,
  is_active      boolean not null default true,
  effective_from date,
  notes          text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create unique index fee_structures_one_default on public.fee_structures (is_default) where is_default;

-- ---------- TRAINING GROUPS ----------
create table public.training_groups (
  id             uuid primary key default gen_random_uuid(),
  name           text not null unique,
  sport_category text,
  age_min        int,
  age_max        int,
  coach_id       uuid references public.coaches(id) on delete set null,
  description    text,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table public.training_schedules (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.training_groups(id) on delete cascade,
  weekday    smallint not null check (weekday between 0 and 6), -- 0 = Sunday
  start_time time not null,
  end_time   time not null,
  location   text,
  unique (group_id, weekday, start_time)
);

-- ---------- CHILDREN ----------
create sequence public.child_reg_seq start 1;

create table public.children (
  id                    uuid primary key default gen_random_uuid(),
  reg_no                text unique,
  full_name             text not null,
  photo_path            text,
  date_of_birth         date not null,
  gender                public.gender_type not null,
  address               text,
  guardian_name         text not null,
  guardian_phone        text not null,
  guardian_email        text,
  emergency_contact_name  text,
  emergency_contact_phone text,
  registration_date     date not null default current_date,
  sport_category        text,
  training_group_id     uuid references public.training_groups(id) on delete set null,
  assigned_coach_id     uuid references public.coaches(id) on delete set null,
  status                public.child_status not null default 'active',
  fee_structure_id      uuid references public.fee_structures(id) on delete set null,
  notes                 text,
  created_by            uuid references public.profiles(id),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index on public.children (training_group_id);
create index on public.children (assigned_coach_id);
create index on public.children (status);
create index on public.children using gin (to_tsvector('simple', full_name));

create table public.parent_children (
  id           uuid primary key default gen_random_uuid(),
  parent_id    uuid not null references public.parents(id) on delete cascade,
  child_id     uuid not null references public.children(id) on delete cascade,
  relationship text,
  created_at   timestamptz not null default now(),
  unique (parent_id, child_id)
);
create index on public.parent_children (child_id);

create table public.coach_children (
  id         uuid primary key default gen_random_uuid(),
  coach_id   uuid not null references public.coaches(id) on delete cascade,
  child_id   uuid not null references public.children(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (coach_id, child_id)
);
create index on public.coach_children (child_id);

-- ---------- TRAINING SESSIONS & ATTENDANCE ----------
create table public.training_sessions (
  id           uuid primary key default gen_random_uuid(),
  group_id     uuid not null references public.training_groups(id) on delete cascade,
  session_date date not null,
  start_time   time,
  end_time     time,
  location     text,
  title        text,
  status       text not null default 'scheduled' check (status in ('scheduled','completed','cancelled')),
  created_by   uuid references public.profiles(id),
  created_at   timestamptz not null default now(),
  unique (group_id, session_date)
);
create index on public.training_sessions (session_date);

create table public.children_attendance (
  id         uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.training_sessions(id) on delete cascade,
  child_id   uuid not null references public.children(id) on delete cascade,
  status     public.attendance_status not null,
  note       text,
  marked_by  uuid references public.profiles(id),
  marked_at  timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, child_id)          -- no duplicate record per child & session
);
create index on public.children_attendance (child_id);

create table public.coach_attendance (
  id               uuid primary key default gen_random_uuid(),
  coach_id         uuid not null references public.coaches(id) on delete cascade,
  work_date        date not null,
  punch_in         timestamptz not null default now(),
  punch_out        timestamptz,
  duration_minutes int,
  is_late          boolean not null default false,
  is_early_departure boolean not null default false,
  notes            text,
  corrected        boolean not null default false,
  created_at       timestamptz not null default now(),
  check (punch_out is null or punch_out >= punch_in)
);
-- Only ONE open (un-punched-out) record per coach => prevents duplicate punch-in
create unique index coach_one_open_punch on public.coach_attendance (coach_id) where punch_out is null;
create index on public.coach_attendance (coach_id, work_date);

create table public.coach_attendance_corrections (
  id            uuid primary key default gen_random_uuid(),
  attendance_id uuid not null references public.coach_attendance(id) on delete cascade,
  old_punch_in  timestamptz,
  old_punch_out timestamptz,
  new_punch_in  timestamptz,
  new_punch_out timestamptz,
  reason        text not null,
  corrected_by  uuid not null references public.profiles(id),
  corrected_at  timestamptz not null default now()
);

-- ---------- PRAYER ----------
create table public.prayer_categories (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique,
  name       text not null,
  sort_order int not null default 0,
  is_enabled boolean not null default true
);

create table public.prayer_attendance (
  id          uuid primary key default gen_random_uuid(),
  child_id    uuid not null references public.children(id) on delete cascade,
  prayer_id   uuid not null references public.prayer_categories(id) on delete cascade,
  prayer_date date not null,
  status      public.attendance_status not null,
  marked_by   uuid references public.profiles(id),
  marked_at   timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (child_id, prayer_id, prayer_date)
);
create index on public.prayer_attendance (prayer_date);
create index on public.prayer_attendance (child_id);

-- ---------- AUDIT ----------
create table public.audit_logs (
  id         bigint generated always as identity primary key,
  actor_id   uuid,
  action     text not null,
  table_name text not null,
  record_id  text,
  old_data   jsonb,
  new_data   jsonb,
  created_at timestamptz not null default now()
);
create index on public.audit_logs (table_name, created_at desc);
create index on public.audit_logs (actor_id);
