-- =====================================================================
-- Migration 002: EXCO, work plans, activities, players, opportunities,
--                tournaments, FEAT Fiesta, attachments
-- =====================================================================

-- ---------- EXCO ----------
create table public.exco_members (
  id           uuid primary key default gen_random_uuid(),
  profile_id   uuid unique references public.profiles(id) on delete set null,
  full_name    text not null,
  position     text not null,
  phone        text,
  email        text,
  status       text not null default 'active' check (status in ('active','inactive','resigned')),
  appointed_on date,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.exco_meetings (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  meeting_date date not null,
  start_time   time,
  location     text,
  meeting_type text not null default 'regular',
  notes        text,
  created_by   uuid references public.profiles(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index on public.exco_meetings (meeting_date);

create table public.exco_meeting_attendance (
  id         uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.exco_meetings(id) on delete cascade,
  member_id  uuid not null references public.exco_members(id) on delete cascade,
  status     public.exco_attendance_status not null,
  remarks    text,
  marked_by  uuid references public.profiles(id),
  unique (meeting_id, member_id)
);

create table public.meeting_minutes (
  id           uuid primary key default gen_random_uuid(),
  meeting_id   uuid references public.exco_meetings(id) on delete set null,
  title        text not null,
  meeting_date date not null,
  attendees    text,
  agenda       text,
  discussion   text,
  decisions    text,
  action_items jsonb not null default '[]'::jsonb, -- [{task, responsible, deadline, done}]
  created_by   uuid references public.profiles(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.exco_documents (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  category    text not null default 'General',
  description text,
  file_path   text not null,
  file_name   text,
  meeting_id  uuid references public.exco_meetings(id) on delete set null,
  uploaded_by uuid references public.profiles(id),
  created_at  timestamptz not null default now()
);
create index on public.exco_documents (category);

-- ---------- WORK PLANS ----------
create table public.work_plans (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  plan_type   text not null check (plan_type in ('annual','quarterly')),
  year        int not null,
  quarter     int check (quarter between 1 and 4),
  description text,
  status      public.work_status not null default 'not_started',
  created_by  uuid references public.profiles(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check ((plan_type = 'quarterly') = (quarter is not null))
);

create table public.work_plan_objectives (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid not null references public.work_plans(id) on delete cascade,
  title       text not null,
  goal        text,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);

create table public.work_plan_activities (
  id                uuid primary key default gen_random_uuid(),
  plan_id           uuid not null references public.work_plans(id) on delete cascade,
  objective_id      uuid references public.work_plan_objectives(id) on delete set null,
  title             text not null,
  expected_outcome  text,
  indicator         text,
  target_value      numeric(14,2),
  responsible_person text,
  responsible_user  uuid references public.profiles(id),
  start_date        date,
  target_date       date,
  actual_completion date,
  budget            numeric(12,2) not null default 0,
  status            public.work_status not null default 'not_started',
  progress_pct      int not null default 0 check (progress_pct between 0 and 100),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index on public.work_plan_activities (plan_id);

create table public.work_plan_outcomes (
  id           uuid primary key default gen_random_uuid(),
  activity_id  uuid not null references public.work_plan_activities(id) on delete cascade,
  description  text not null,
  achieved_value numeric(14,2),
  recorded_on  date not null default current_date,
  recorded_by  uuid references public.profiles(id),
  created_at   timestamptz not null default now()
);

-- ---------- ACTIVITIES ----------
create table public.activities (
  id             uuid primary key default gen_random_uuid(),
  title          text not null,
  activity_type  text not null default 'Community activity',
  description    text,
  activity_date  date not null,
  location       text,
  organizer      text,
  responsible_staff text,
  budget         numeric(12,2) not null default 0,
  expenses       numeric(12,2) not null default 0,
  outcomes       text,
  is_archived    boolean not null default false,
  created_by     uuid references public.profiles(id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index on public.activities (activity_date);

create table public.activity_participants (
  id          uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.activities(id) on delete cascade,
  child_id    uuid references public.children(id) on delete cascade,
  name        text,
  role        text,
  check (child_id is not null or name is not null),
  unique (activity_id, child_id)
);

-- ---------- PLAYERS ----------
create table public.players (
  id             uuid primary key default gen_random_uuid(),
  child_id       uuid not null unique references public.children(id) on delete cascade,
  sport_category text,
  position       text,
  specialization text,
  development_goals text,
  coach_evaluation  text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table public.player_assessments (
  id          uuid primary key default gen_random_uuid(),
  player_id   uuid not null references public.players(id) on delete cascade,
  assessed_on date not null default current_date,
  kind        text not null check (kind in ('physical','skills','performance','evaluation')),
  height_cm   numeric(5,1),
  weight_kg   numeric(5,1),
  rating      int check (rating between 1 and 10),
  metrics     jsonb not null default '{}'::jsonb,
  notes       text,
  assessed_by uuid references public.profiles(id),
  created_at  timestamptz not null default now()
);
create index on public.player_assessments (player_id, assessed_on desc);

create table public.player_achievements (
  id          uuid primary key default gen_random_uuid(),
  player_id   uuid not null references public.players(id) on delete cascade,
  kind        text not null check (kind in ('achievement','award','competition')),
  title       text not null,
  achieved_on date,
  description text,
  created_by  uuid references public.profiles(id),
  created_at  timestamptz not null default now()
);

create table public.opportunities (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  opportunity_type text not null default 'Trial',
  description   text,
  eligibility   text,
  deadline      date,
  location      text,
  contact_details text,
  status        text not null default 'open' check (status in ('open','closed','archived')),
  created_by    uuid references public.profiles(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.opportunity_applications (
  id             uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.opportunities(id) on delete cascade,
  player_id      uuid not null references public.players(id) on delete cascade,
  status         text not null default 'linked' check (status in ('linked','applied','shortlisted','accepted','rejected','withdrawn')),
  notes          text,
  linked_by      uuid references public.profiles(id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (opportunity_id, player_id)
);

-- ---------- TOURNAMENTS ----------
create table public.tournaments (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  category      text,
  sport         text,
  age_category  text,
  format        text not null default 'league' check (format in ('league','knockout','group_knockout','custom')),
  start_date    date not null,
  end_date      date,
  venue         text,
  status        text not null default 'planned' check (status in ('planned','ongoing','completed','cancelled')),
  points_win    int not null default 3,
  points_draw   int not null default 1,
  points_loss   int not null default 0,
  description   text,
  report        text,
  created_by    uuid references public.profiles(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.tournament_teams (
  id            uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  name          text not null,
  group_label   text,
  manager       text,
  contact       text,
  unique (tournament_id, name)
);

create table public.tournament_players (
  id            uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  team_id       uuid not null references public.tournament_teams(id) on delete cascade,
  child_id      uuid references public.children(id) on delete set null,
  player_name   text not null,
  jersey_no     int,
  unique (team_id, player_name)
);

create table public.tournament_fixtures (
  id            uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  round_label   text,
  home_team_id  uuid not null references public.tournament_teams(id) on delete cascade,
  away_team_id  uuid not null references public.tournament_teams(id) on delete cascade,
  scheduled_at  timestamptz,
  venue         text,
  status        text not null default 'scheduled' check (status in ('scheduled','played','postponed','cancelled')),
  check (home_team_id <> away_team_id)
);
create index on public.tournament_fixtures (tournament_id);

create table public.tournament_results (
  id          uuid primary key default gen_random_uuid(),
  fixture_id  uuid not null unique references public.tournament_fixtures(id) on delete cascade,
  home_score  int not null check (home_score >= 0),
  away_score  int not null check (away_score >= 0),
  notes       text,
  recorded_by uuid references public.profiles(id),
  recorded_at timestamptz not null default now()
);

create table public.tournament_awards (
  id            uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  award         text not null,
  recipient     text not null,
  notes         text
);

-- ---------- FEAT FIESTA ----------
create table public.feat_fiesta_events (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  year        int not null,
  event_date  date not null,
  end_date    date,
  location    text,
  status      text not null default 'planned' check (status in ('planned','ongoing','completed','cancelled')),
  description text,
  final_report text,
  created_by  uuid references public.profiles(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.fiesta_categories (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.feat_fiesta_events(id) on delete cascade,
  name       text not null,
  kind       text not null default 'competition' check (kind in ('competition','activity','exhibition')),
  age_group  text,
  description text,
  unique (event_id, name)
);

create table public.fiesta_participants (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.feat_fiesta_events(id) on delete cascade,
  category_id uuid references public.fiesta_categories(id) on delete set null,
  child_id    uuid references public.children(id) on delete set null,
  name        text not null,
  team_name   text,
  contact     text
);
create index on public.fiesta_participants (event_id);

create table public.fiesta_schedule (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.feat_fiesta_events(id) on delete cascade,
  category_id uuid references public.fiesta_categories(id) on delete set null,
  title       text not null,
  starts_at   timestamptz not null,
  ends_at     timestamptz,
  venue       text,
  status      text not null default 'scheduled' check (status in ('scheduled','ongoing','done','cancelled')),
  notes       text
);

create table public.fiesta_results (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.feat_fiesta_events(id) on delete cascade,
  category_id uuid references public.fiesta_categories(id) on delete set null,
  position    int not null check (position > 0),
  winner_name text not null,
  participant_id uuid references public.fiesta_participants(id) on delete set null,
  award       text,
  notes       text
);

-- ---------- ATTACHMENTS (photos & documents for any entity) ----------
-- scope decides which RLS rule/bucket applies: media | finance | exco | child
create table public.attachments (
  id          uuid primary key default gen_random_uuid(),
  scope       text not null check (scope in ('media','finance','exco')),
  entity_type text not null,
  entity_id   uuid not null,
  kind        text not null default 'document' check (kind in ('photo','document')),
  file_path   text not null,
  file_name   text,
  caption     text,
  uploaded_by uuid references public.profiles(id),
  created_at  timestamptz not null default now()
);
create index on public.attachments (entity_type, entity_id);
