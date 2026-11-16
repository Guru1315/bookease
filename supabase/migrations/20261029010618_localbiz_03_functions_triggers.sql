-- Exported from the Supabase migration history of project Bookease (applied version 20261029010618).
-- Personal data and secret-looking values are redacted; the live database is unaffected.

-- ===== Auth helpers used by RLS (security definer, stable) =====
create or replace function private.is_member(bid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.business_members m
    where m.business_id = bid and m.user_id = (select auth.uid()) and m.is_active);
$$;
create or replace function private.is_owner(bid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.business_members m
    where m.business_id = bid and m.user_id = (select auth.uid()) and m.is_active and m.role = 'owner');
$$;
create or replace function private.my_member_id(bid uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select m.id from public.business_members m
  where m.business_id = bid and m.user_id = (select auth.uid()) and m.is_active limit 1;
$$;
create or replace function private.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_platform_admin from public.profiles p where p.id = (select auth.uid())), false);
$$;
create or replace function private.is_my_customer(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.customers c where c.id = cid and c.user_id = (select auth.uid()));
$$;

-- ===== New auth user -> profile =====
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'),
          new.raw_user_meta_data->>'avatar_url')
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ===== Business onboarding RPC (only way to create a business) =====
create or replace function public.create_business(p_name text, p_slug text, p_timezone text default 'Asia/Kolkata')
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); bid uuid; dname text;
begin
  if uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select coalesce(full_name, email) into dname from public.profiles where id = uid;
  if not found then raise exception 'Profile missing' using errcode = '23503'; end if;
  insert into public.businesses (owner_id, name, slug, timezone)
    values (uid, trim(p_name), lower(trim(p_slug)), p_timezone) returning id into bid;
  insert into public.business_members (business_id, user_id, role, display_name) values (bid, uid, 'owner', dname);
  insert into public.subscriptions (business_id) values (bid);
  insert into public.notification_preferences (business_id) values (bid);
  insert into public.business_hours (business_id, day_of_week, open_time, close_time, is_closed)
    select bid, d, case when d = 0 then null else time '09:00' end, case when d = 0 then null else time '18:00' end, d = 0
    from generate_series(0, 6) d;   -- 0 = Sunday
  return bid;
end $$;

-- ===== Platform admin: activate / suspend a business =====
create or replace function public.admin_set_business_status(p_business_id uuid, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'Forbidden' using errcode = '42501'; end if;
  update public.businesses set is_active = p_active where id = p_business_id;
end $$;

-- ===== Appointments: server-side price/end-time + terminal-state guard =====
create or replace function private.appointment_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare svc record; mem_active boolean;
begin
  if tg_op = 'UPDATE' and old.status in ('cancelled','completed','no_show') and new.status is distinct from old.status then
    raise exception 'Appointment is % and cannot change status', old.status using errcode = '22023';
  end if;
  if tg_op = 'INSERT' or new.service_id is distinct from old.service_id or new.starts_at is distinct from old.starts_at then
    select s.duration_minutes, s.price_minor, s.is_active into svc
      from public.services s where s.id = new.service_id and s.business_id = new.business_id;
    if not found then raise exception 'Service not found for this business' using errcode = '23503'; end if;
    if tg_op = 'INSERT' and not svc.is_active then raise exception 'Service is not active' using errcode = '22023'; end if;
    new.ends_at := new.starts_at + make_interval(mins => svc.duration_minutes);
    if tg_op = 'INSERT' then new.price_minor_snapshot := svc.price_minor; end if;
  end if;
  if tg_op = 'INSERT' or new.staff_member_id is distinct from old.staff_member_id then
    select m.is_active into mem_active from public.business_members m
      where m.id = new.staff_member_id and m.business_id = new.business_id;
    if mem_active is distinct from true then raise exception 'Staff member unavailable' using errcode = '22023'; end if;
  end if;
  return new;
end $$;
create trigger trg_appt_guard before insert or update on public.appointments
  for each row execute function private.appointment_guard();

-- ===== Appointment status history =====
create or replace function private.log_appointment_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.appointment_status_history (business_id, appointment_id, from_status, to_status, changed_by)
    values (new.business_id, new.id, null, new.status, (select auth.uid()));
  elsif new.status is distinct from old.status then
    insert into public.appointment_status_history (business_id, appointment_id, from_status, to_status, changed_by, reason)
    values (new.business_id, new.id, old.status, new.status, (select auth.uid()), new.cancel_reason);
  end if;
  return null;
end $$;
create trigger trg_appt_history after insert or update of status on public.appointments
  for each row execute function private.log_appointment_status();

-- ===== Invoices: numbering, zeroed totals on insert =====
alter table public.invoices alter column invoice_number set default 'pending';
alter table public.invoices alter column currency set default 'INR';

create or replace function private.invoice_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare b record;
begin
  update public.businesses set next_invoice_seq = next_invoice_seq + 1
    where id = new.business_id
    returning invoice_prefix, next_invoice_seq - 1 as seq, currency, tax_rate_bps into b;
  if not found then raise exception 'Business not found' using errcode = '23503'; end if;
  new.invoice_number := b.invoice_prefix || '-' || to_char(now(), 'YYYY') || '-' || lpad(b.seq::text, 5, '0');
  new.currency := b.currency;
  new.tax_rate_bps := b.tax_rate_bps;
  new.subtotal_minor := 0; new.discount_minor := 0; new.tax_minor := 0; new.total_minor := 0; new.amount_paid_minor := 0;
  new.status := 'draft'; new.issue_date := null; new.due_date := null;
  return new;
end $$;
create trigger trg_invoice_ins before insert on public.invoices
  for each row execute function private.invoice_before_insert();

-- ===== Invoices: block direct tampering with system-managed fields =====
create or replace function private.invoice_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if pg_trigger_depth() < 2 then   -- direct update (not from items/payments triggers)
    if (new.subtotal_minor, new.discount_minor, new.tax_minor, new.total_minor, new.amount_paid_minor,
        new.invoice_number, new.currency, new.tax_rate_bps, new.business_id, new.appointment_id)
       is distinct from
       (old.subtotal_minor, old.discount_minor, old.tax_minor, old.total_minor, old.amount_paid_minor,
        old.invoice_number, old.currency, old.tax_rate_bps, old.business_id, old.appointment_id) then
      raise exception 'Billing fields are managed by the system' using errcode = '42501';
    end if;
    if new.status is distinct from old.status then
      if old.status = 'draft' and new.status = 'issued' then
        if old.total_minor <= 0 then raise exception 'Cannot issue an empty invoice' using errcode = '22023'; end if;
        new.issue_date := coalesce(new.issue_date, current_date);
        new.due_date := coalesce(new.due_date, new.issue_date + 14);
      elsif old.status in ('draft','issued','overdue') and new.status = 'cancelled' then
        null;
      elsif old.status = 'issued' and new.status = 'overdue' and old.due_date < current_date then
        null;
      else
        raise exception 'Invalid invoice status change % -> %', old.status, new.status using errcode = '22023';
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger trg_invoice_guard before update on public.invoices
  for each row execute function private.invoice_guard();

-- ===== Invoice items: draft-only edits and server-side totals =====
create or replace function private.recalc_invoice(p_invoice uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare sub bigint; disc bigint; rate integer; tax bigint;
begin
  select coalesce(sum(quantity * unit_price_minor), 0), coalesce(sum(discount_minor), 0)
    into sub, disc from public.invoice_items where invoice_id = p_invoice;
  select tax_rate_bps into rate from public.invoices where id = p_invoice;
  tax := round(((sub - disc) * rate) / 10000.0);
  update public.invoices set subtotal_minor = sub, discount_minor = disc, tax_minor = tax,
         total_minor = sub - disc + tax where id = p_invoice;
end $$;

create or replace function private.invoice_items_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare st public.invoice_status; inv uuid;
begin
  inv := case when tg_op = 'DELETE' then old.invoice_id else new.invoice_id end;
  select status into st from public.invoices where id = inv for update;
  if st is distinct from 'draft' then
    raise exception 'Items can only change while the invoice is a draft' using errcode = '22023';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger trg_items_guard before insert or update or delete on public.invoice_items
  for each row execute function private.invoice_items_guard();

create or replace function private.invoice_items_recalc() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.recalc_invoice(case when tg_op = 'DELETE' then old.invoice_id else new.invoice_id end);
  return null;
end $$;
create trigger trg_items_recalc after insert or update or delete on public.invoice_items
  for each row execute function private.invoice_items_recalc();

-- ===== Payments: row-lock invoice, forbid overpayment, derive status =====
create or replace function private.payment_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare inv record;
begin
  select status, total_minor, amount_paid_minor into inv from public.invoices
    where id = new.invoice_id and business_id = new.business_id for update;
  if not found then raise exception 'Invoice not found' using errcode = '23503'; end if;
  if inv.status not in ('issued','partially_paid','overdue') then
    raise exception 'Cannot record payment on a % invoice', inv.status using errcode = '22023';
  end if;
  if new.amount_minor > inv.total_minor - inv.amount_paid_minor then
    raise exception 'Payment exceeds outstanding balance' using errcode = '22023';
  end if;
  new.is_void := false;
  new.recorded_by := coalesce(new.recorded_by, (select auth.uid()));
  return new;
end $$;
create trigger trg_payment_ins before insert on public.payments
  for each row execute function private.payment_before_insert();

create or replace function private.payment_after_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare paid bigint; inv record;
begin
  select * into inv from public.invoices where id = new.invoice_id for update;
  select coalesce(sum(amount_minor), 0) into paid from public.payments where invoice_id = new.invoice_id and not is_void;
  update public.invoices set amount_paid_minor = paid,
    status = case when paid >= total_minor then 'paid'::public.invoice_status
                  when paid > 0 then 'partially_paid'::public.invoice_status
                  when due_date < current_date then 'overdue'::public.invoice_status
                  else 'issued'::public.invoice_status end
  where id = new.invoice_id;
  return null;
end $$;
create trigger trg_payment_after after insert or update of is_void on public.payments
  for each row execute function private.payment_after_change();

create or replace function private.payment_update_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.amount_minor, new.invoice_id, new.business_id, new.method, new.paid_at)
     is distinct from (old.amount_minor, old.invoice_id, old.business_id, old.method, old.paid_at)
     or (old.is_void and not new.is_void) then
    raise exception 'Payments are immutable; only voiding is allowed' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger trg_payment_upd before update on public.payments
  for each row execute function private.payment_update_guard();

-- ===== Overdue sweep for n8n Workflow 4 (service_role only) =====
create or replace function public.mark_overdue_invoices() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  update public.invoices set status = 'overdue'
    where status = 'issued' and due_date < current_date and not is_disputed;
  get diagnostics n = row_count;
  return n;
end $$;

-- ===== Function privileges =====
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_member(uuid), private.is_owner(uuid), private.my_member_id(uuid),
  private.is_platform_admin(), private.is_my_customer(uuid) to anon, authenticated;

revoke execute on function public.create_business(text,text,text) from public, anon;
grant execute on function public.create_business(text,text,text) to authenticated;
revoke execute on function public.admin_set_business_status(uuid,boolean) from public, anon;
grant execute on function public.admin_set_business_status(uuid,boolean) to authenticated;
revoke execute on function public.mark_overdue_invoices() from public, anon, authenticated;
grant execute on function public.mark_overdue_invoices() to service_role;

