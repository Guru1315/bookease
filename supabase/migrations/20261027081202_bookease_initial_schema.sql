-- Exported from the Supabase migration history of project Bookease (applied version 20261027081202).
-- Personal data and secret-looking values are redacted; the live database is unaffected.

create extension if not exists "pgcrypto";

create table if not exists tenants (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  subdomain     text not null unique check (subdomain ~ '^[a-z0-9-]{3,30}$'),
  plan          text not null default 'free' check (plan in ('free','pro','business')),
  open_hour     int  not null default 9  check (open_hour between 0 and 23),
  close_hour    int  not null default 17 check (close_hour between 1 and 24),
  tz_offset     text not null default '+05:30',
  brand_color   text not null default '#2563eb',
  logo_url      text,
  created_at    timestamptz not null default now()
);

create table if not exists users (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references tenants(id) on delete cascade,
  email         text not null unique,
  password_hash text not null,
  role          text not null default 'owner' check (role in ('owner','staff')),
  created_at    timestamptz not null default now()
);

create table if not exists services (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references tenants(id) on delete cascade,
  name          text not null,
  duration_min  int  not null check (duration_min between 5 and 480),
  price         numeric(10,2) not null check (price >= 0),
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);

create table if not exists customers (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references tenants(id) on delete cascade,
  name          text not null,
  email         text not null,
  phone         text,
  created_at    timestamptz not null default now(),
  unique (tenant_id, email)
);

create table if not exists appointments (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references tenants(id) on delete cascade,
  service_id    uuid not null references services(id),
  customer_id   uuid not null references customers(id),
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  status        text not null default 'booked' check (status in ('booked','completed','cancelled')),
  reminded      boolean not null default false,
  created_at    timestamptz not null default now(),
  check (ends_at > starts_at)
);

create unique index if not exists uniq_active_slot
  on appointments (tenant_id, starts_at) where status <> 'cancelled';

create index if not exists idx_appt_tenant_time on appointments (tenant_id, starts_at);

create table if not exists invoices (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null references tenants(id) on delete cascade,
  appointment_id uuid not null references appointments(id),
  amount         numeric(10,2) not null,
  pdf_url        text,
  created_at     timestamptz not null default now()
);

-- Lock the tables down: the Express API connects as the database owner and is unaffected,
-- but Supabase's public REST API (anon/authenticated keys) gets no access without a policy.
alter table tenants      enable row level security;
alter table users        enable row level security;
alter table services     enable row level security;
alter table customers    enable row level security;
alter table appointments enable row level security;
alter table invoices     enable row level security;
