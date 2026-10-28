-- BookEase: multi-tenant schema (shared database, shared schema, tenant_id on every row)
-- Run this in the Supabase SQL editor (or any PostgreSQL database).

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

-- Backstop against double booking: same tenant cannot have two active appointments
-- starting at the same instant. (Overlap is also checked in the API inside a transaction.)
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

-- Optional: Row Level Security (talking point for the report).
-- If you query Supabase directly from the browser, enable RLS so the database
-- itself enforces tenant isolation. The Express API below enforces it in code
-- by always filtering on tenant_id taken from the verified JWT.
-- alter table services enable row level security;
-- create policy tenant_isolation on services
--   using (tenant_id = (auth.jwt() ->> 'tenant_id')::uuid);

-- ---------------------------------------------------------------------------
-- Invoices (added in v0.2)
-- Private storage bucket for invoice PDFs; downloads use short-lived signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('invoices', 'invoices', false, 5242880, array['application/pdf'])
on conflict (id) do nothing;

-- One invoice per appointment
alter table invoices add constraint invoices_appointment_id_key unique (appointment_id);

-- Lock tables down from Supabase's public API (the Express backend connects as the owner).
alter table tenants      enable row level security;
alter table users        enable row level security;
alter table services     enable row level security;
alter table customers    enable row level security;
alter table appointments enable row level security;
alter table invoices     enable row level security;

-- ---------------------------------------------------------------------------
-- Payments (added in v0.3): one row per Razorpay order for plan upgrades
create table if not exists payments (
  id                   uuid primary key default gen_random_uuid(),
  tenant_id            uuid not null references tenants(id) on delete cascade,
  plan                 text not null check (plan in ('pro','business')),
  amount_paise         int  not null check (amount_paise > 0),
  razorpay_order_id    text not null unique,
  razorpay_payment_id  text,
  status               text not null default 'created' check (status in ('created','paid','failed')),
  created_at           timestamptz not null default now(),
  paid_at              timestamptz
);
create index if not exists idx_payments_tenant on payments (tenant_id);
alter table payments enable row level security;
