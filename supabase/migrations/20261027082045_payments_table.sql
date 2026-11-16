-- Exported from the Supabase migration history of project Bookease (applied version 20261027082045).
-- Personal data and secret-looking values are redacted; the live database is unaffected.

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
