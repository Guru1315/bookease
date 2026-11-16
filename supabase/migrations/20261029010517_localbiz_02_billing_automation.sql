-- Exported from the Supabase migration history of project Bookease (applied version 20261029010517).
-- Personal data and secret-looking values are redacted; the live database is unaffected.

create type public.invoice_status as enum ('draft','issued','partially_paid','paid','overdue','cancelled');
create type public.payment_method as enum ('cash','upi','card','bank_transfer','other');
create type public.automation_status as enum ('pending','success','failed','retrying','skipped');

-- 9. invoices
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  customer_id uuid not null,
  appointment_id uuid,
  invoice_number text not null,
  status public.invoice_status not null default 'draft',
  issue_date date,
  due_date date,
  currency char(3) not null,
  tax_rate_bps integer not null default 0 check (tax_rate_bps between 0 and 10000),
  subtotal_minor bigint not null default 0 check (subtotal_minor >= 0),
  discount_minor bigint not null default 0 check (discount_minor >= 0),
  tax_minor bigint not null default 0 check (tax_minor >= 0),
  total_minor bigint not null default 0 check (total_minor >= 0),
  amount_paid_minor bigint not null default 0 check (amount_paid_minor >= 0),
  pdf_path text,
  notes text,
  is_disputed boolean not null default false,
  overdue_reminders_sent integer not null default 0,
  last_reminder_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, business_id),
  unique (business_id, invoice_number),
  check (amount_paid_minor <= total_minor),
  check (due_date is null or issue_date is null or due_date >= issue_date),
  foreign key (customer_id, business_id) references public.customers(id, business_id) on delete restrict,
  foreign key (appointment_id, business_id) references public.appointments(id, business_id) on delete set null (appointment_id)
);
-- One live invoice per appointment (duplicate prevention)
create unique index uq_invoice_per_appointment on public.invoices(appointment_id) where appointment_id is not null and status <> 'cancelled';
create index idx_invoices_report on public.invoices(business_id, status, due_date);
create index idx_invoices_customer on public.invoices(customer_id);
create trigger trg_invoices_touch before update on public.invoices
  for each row execute function private.touch_updated_at();

-- 10. invoice_items
create table public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  invoice_id uuid not null,
  service_id uuid,
  description text not null check (char_length(description) between 1 and 300),
  quantity integer not null default 1 check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  discount_minor bigint not null default 0 check (discount_minor >= 0),
  line_total_minor bigint generated always as (quantity * unit_price_minor - discount_minor) stored,
  check (discount_minor <= quantity * unit_price_minor),
  foreign key (invoice_id, business_id) references public.invoices(id, business_id) on delete cascade
);
create index idx_items_invoice on public.invoice_items(invoice_id);

-- 11. payments (manual recording; online gateway is a later extension)
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  invoice_id uuid not null,
  amount_minor bigint not null check (amount_minor > 0),
  method public.payment_method not null default 'cash',
  reference text,
  paid_at timestamptz not null default now(),
  is_void boolean not null default false,
  idempotency_key text,
  recorded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (invoice_id, business_id) references public.invoices(id, business_id) on delete restrict
);
create unique index uq_payment_idem on public.payments(business_id, idempotency_key) where idempotency_key is not null;
create index idx_payments_invoice on public.payments(invoice_id);
create index idx_payments_report on public.payments(business_id, paid_at) where not is_void;

-- 14. automation_logs
create table public.automation_logs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses(id) on delete cascade,
  workflow text not null,
  event_type text not null,
  entity_type text,
  entity_id uuid,
  dedupe_key text,
  status public.automation_status not null default 'pending',
  attempts integer not null default 0,
  n8n_execution_id text,
  error_message text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Exactly-once side effects: one row per dedupe key
create unique index uq_automation_dedupe on public.automation_logs(dedupe_key) where dedupe_key is not null;
create index idx_autolog_business on public.automation_logs(business_id, created_at desc);
create index idx_autolog_status on public.automation_logs(workflow, status);
create trigger trg_autolog_touch before update on public.automation_logs
  for each row execute function private.touch_updated_at();

