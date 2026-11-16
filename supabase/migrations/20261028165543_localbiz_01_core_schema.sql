-- Exported from the Supabase migration history of project Bookease (applied version 20261028165543).
-- Personal data and secret-looking values are redacted; the live database is unaffected.

-- Reset old empty Bookease tables (verified 0 rows)
drop table if exists public.payments, public.invoices, public.appointments, public.customers, public.services, public.users, public.tenants cascade;

create extension if not exists btree_gist with schema extensions;
create schema if not exists private;

-- Enums
create type public.member_role as enum ('owner','staff');
create type public.appointment_status as enum ('pending','confirmed','reschedule_requested','cancelled','completed','no_show');
create type public.plan_tier as enum ('free','pro');
create type public.subscription_status as enum ('trialing','active','past_due','cancelled');

-- Shared trigger helpers
create or replace function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create or replace function private.validate_timezone() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'Invalid timezone: %', new.timezone using errcode = '22023';
  end if;
  return new;
end $$;

-- 1. profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  phone text,
  avatar_url text,
  is_platform_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. businesses
create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  name text not null check (char_length(name) between 2 and 100),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 50),
  description text,
  contact_email text,
  phone text,
  address text,
  timezone text not null default 'Asia/Kolkata',
  currency char(3) not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  tax_rate_bps integer not null default 0 check (tax_rate_bps between 0 and 10000),
  min_notice_hours integer not null default 2 check (min_notice_hours >= 0),
  cancellation_window_hours integer not null default 24 check (cancellation_window_hours >= 0),
  invoice_prefix text not null default 'INV' check (invoice_prefix ~ '^[A-Z0-9]{2,8}$'),
  next_invoice_seq bigint not null default 1,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_businesses_tz before insert or update of timezone on public.businesses
  for each row execute function private.validate_timezone();
create trigger trg_businesses_touch before update on public.businesses
  for each row execute function private.touch_updated_at();
create index idx_businesses_owner on public.businesses(owner_id);

-- 3. business_members
create table public.business_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.member_role not null default 'staff',
  display_name text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (business_id, user_id),
  unique (id, business_id)
);
create index idx_members_user on public.business_members(user_id) where is_active;

-- business hours (business-wide)
create table public.business_hours (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  open_time time,
  close_time time,
  is_closed boolean not null default false,
  unique (business_id, day_of_week),
  check (is_closed or (open_time is not null and close_time is not null and close_time > open_time))
);

-- 4. services
create table public.services (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  description text,
  duration_minutes integer not null check (duration_minutes between 5 and 720),
  price_minor bigint not null check (price_minor >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, business_id)
);
create trigger trg_services_touch before update on public.services
  for each row execute function private.touch_updated_at();
create index idx_services_business on public.services(business_id) where is_active;

-- 5. staff_availability (weekly recurring)
create table public.staff_availability (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  member_id uuid not null,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  start_time time not null,
  end_time time not null,
  check (end_time > start_time),
  foreign key (member_id, business_id) references public.business_members(id, business_id) on delete cascade
);
create index idx_availability_member on public.staff_availability(member_id, day_of_week);

-- 6. customers
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  full_name text not null check (char_length(full_name) between 1 and 120),
  email text,
  phone text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, business_id)
);
create unique index uq_customers_email on public.customers(business_id, lower(email)) where email is not null;
create unique index uq_customers_user on public.customers(business_id, user_id) where user_id is not null;
create index idx_customers_user on public.customers(user_id) where user_id is not null;
create trigger trg_customers_touch before update on public.customers
  for each row execute function private.touch_updated_at();

-- 7. appointments
create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  customer_id uuid not null,
  service_id uuid not null,
  staff_member_id uuid not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status public.appointment_status not null default 'pending',
  price_minor_snapshot bigint not null check (price_minor_snapshot >= 0),
  notes text,
  cancel_reason text,
  idempotency_key text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, business_id),
  check (ends_at > starts_at),
  foreign key (customer_id, business_id) references public.customers(id, business_id) on delete restrict,
  foreign key (service_id, business_id) references public.services(id, business_id) on delete restrict,
  foreign key (staff_member_id, business_id) references public.business_members(id, business_id) on delete restrict,
  -- DB-level double-booking prevention (race-safe)
  constraint no_overlapping_appointments exclude using gist (
    staff_member_id with =,
    tstzrange(starts_at, ends_at, '[)') with &&
  ) where (status in ('pending','confirmed','reschedule_requested'))
);
create unique index uq_appt_idem on public.appointments(business_id, idempotency_key) where idempotency_key is not null;
create index idx_appt_business_start on public.appointments(business_id, starts_at);
create index idx_appt_staff_start on public.appointments(staff_member_id, starts_at);
create index idx_appt_customer on public.appointments(customer_id);
create index idx_appt_reminders on public.appointments(starts_at) where status in ('pending','confirmed');
create trigger trg_appt_touch before update on public.appointments
  for each row execute function private.touch_updated_at();

-- 8. appointment_status_history
create table public.appointment_status_history (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  appointment_id uuid not null,
  from_status public.appointment_status,
  to_status public.appointment_status not null,
  changed_by uuid references public.profiles(id) on delete set null,
  reason text,
  changed_at timestamptz not null default now(),
  foreign key (appointment_id, business_id) references public.appointments(id, business_id) on delete cascade
);
create index idx_hist_appt on public.appointment_status_history(appointment_id, changed_at);

-- 13. plan_limits
create table public.plan_limits (
  plan public.plan_tier primary key,
  display_name text not null,
  max_staff integer not null,
  max_services integer not null,
  max_appointments_per_month integer not null,
  price_minor bigint not null default 0,
  features jsonb not null default '{}'::jsonb
);
insert into public.plan_limits (plan, display_name, max_staff, max_services, max_appointments_per_month, price_minor, features) values
 ('free','Free', 2, 5, 50, 0, '{"pdf_invoices":true,"overdue_followups":false,"daily_report":false}'),
 ('pro','Pro', 25, 100, 5000, 99900, '{"pdf_invoices":true,"overdue_followups":true,"daily_report":true}');

-- 12. subscriptions
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null unique references public.businesses(id) on delete cascade,
  plan public.plan_tier not null default 'free' references public.plan_limits(plan),
  status public.subscription_status not null default 'active',
  current_period_start timestamptz not null default now(),
  current_period_end timestamptz,
  gateway_customer_id text,
  gateway_subscription_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_subs_touch before update on public.subscriptions
  for each row execute function private.touch_updated_at();

-- 15. notification_preferences
create table public.notification_preferences (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  send_confirmations boolean not null default true,
  send_reminders boolean not null default true,
  reminder_hours integer[] not null default '{24,1}',
  send_invoices boolean not null default true,
  overdue_followups boolean not null default true,
  overdue_interval_days integer not null default 3 check (overdue_interval_days >= 1),
  overdue_max_reminders integer not null default 3 check (overdue_max_reminders between 0 and 10),
  daily_report boolean not null default true,
  daily_report_time time not null default '20:00',
  updated_at timestamptz not null default now()
);
create trigger trg_notifpref_touch before update on public.notification_preferences
  for each row execute function private.touch_updated_at();

