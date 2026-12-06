-- =====================================================================
-- Migration 003: finance, monthly fees, announcements, notifications
-- Currency default: MVR.  Financial rows are NEVER deleted — only reversed.
-- =====================================================================
create sequence public.receipt_seq start 1;

create table public.expense_categories (
  id        uuid primary key default gen_random_uuid(),
  name      text not null unique,
  is_active boolean not null default true
);

create table public.sponsors (
  id             uuid primary key default gen_random_uuid(),
  name           text not null,
  organization   text,
  contact_person text,
  phone          text,
  email          text,
  notes          text,
  created_by     uuid references public.profiles(id),
  created_at     timestamptz not null default now()
);

create table public.sponsorships (
  id               uuid primary key default gen_random_uuid(),
  sponsor_id       uuid not null references public.sponsors(id),
  sponsorship_type text not null default 'Cash',
  amount           numeric(12,2) not null check (amount > 0),
  sponsored_on     date not null default current_date,
  purpose          text,
  agreement_notes  text,
  related_type     text,              -- 'tournament' | 'fiesta' | 'activity' | null
  related_id       uuid,
  status           text not null default 'active' check (status in ('active','reversed')),
  recorded_by      uuid references public.profiles(id),
  created_at       timestamptz not null default now()
);

create table public.event_financial_support (
  id            uuid primary key default gen_random_uuid(),
  event_name    text not null,
  supporter     text not null,
  amount        numeric(12,2) not null check (amount > 0),
  received_on   date not null default current_date,
  purpose       text,
  related_type  text,
  related_id    uuid,
  status        text not null default 'active' check (status in ('active','reversed')),
  recorded_by   uuid references public.profiles(id),
  created_at    timestamptz not null default now()
);

create table public.monthly_fees (
  id           uuid primary key default gen_random_uuid(),
  child_id     uuid not null references public.children(id),
  fee_month    date not null check (fee_month = date_trunc('month', fee_month)::date),
  amount_due   numeric(12,2) not null check (amount_due >= 0),
  amount_paid  numeric(12,2) not null default 0 check (amount_paid >= 0),
  due_date     date not null,
  status       public.fee_status not null default 'pending',
  waived_reason text,
  notes        text,
  created_by   uuid references public.profiles(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (child_id, fee_month)             -- prevents duplicate monthly fee records
);
create index on public.monthly_fees (fee_month);
create index on public.monthly_fees (status);

create table public.finance_transactions (
  id             uuid primary key default gen_random_uuid(),
  txn_date       date not null default current_date,
  txn_type       public.txn_type not null,
  category       text not null,          -- income: monthly_fees|sponsorship|donation|event_contribution|other ; expense: expense_categories.name
  title          text not null,
  description    text,
  amount         numeric(12,2) not null check (amount > 0),
  payment_method text,
  related_type   text,                   -- tournament | fiesta | activity | ...
  related_id     uuid,
  source_type    text,                   -- fee_payment | sponsorship | event_support
  source_id      uuid,
  receipt_path   text,
  status         public.txn_status not null default 'posted',
  reversal_of    uuid references public.finance_transactions(id),
  reversal_reason text,
  recorded_by    uuid references public.profiles(id),
  created_at     timestamptz not null default now()
);
create index on public.finance_transactions (txn_date);
create index on public.finance_transactions (txn_type, category);
create index on public.finance_transactions (source_type, source_id);

create table public.fee_payments (
  id             uuid primary key default gen_random_uuid(),
  monthly_fee_id uuid not null references public.monthly_fees(id),
  receipt_no     text not null unique,
  amount         numeric(12,2) not null check (amount > 0),
  paid_on        date not null default current_date,
  payment_method text not null default 'cash',
  reference      text,
  note           text,
  status         text not null default 'valid' check (status in ('valid','reversed')),
  reversal_reason text,
  received_by    uuid references public.profiles(id),
  created_at     timestamptz not null default now()
);
create index on public.fee_payments (monthly_fee_id);

-- ---------- ANNOUNCEMENTS / NOTIFICATIONS ----------
create table public.announcements (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  body       text not null,
  category   text not null default 'announcement'
             check (category in ('announcement','schedule_change','tournament','activity','fee_reminder','notice')),
  audience   text not null check (audience in ('everyone','all_parents','groups','coaches','exco','children')),
  target_ids uuid[] not null default '{}',
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.notifications (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  announcement_id uuid references public.announcements(id) on delete cascade,
  title           text not null,
  body            text,
  kind            text not null default 'announcement',
  link            text,
  is_read         boolean not null default false,
  created_at      timestamptz not null default now()
);
create index on public.notifications (user_id, is_read, created_at desc);
