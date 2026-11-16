-- Exported from the Supabase migration history of project Bookease (applied version 20261029010825).
-- Personal data and secret-looking values are redacted; the live database is unaffected.

-- BEFORE triggers run before RLS WITH CHECK. Authorize first so cross-tenant callers
-- get no status leak and cannot take row locks. service_role/system calls have auth.uid() = null.

create or replace function private.payment_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare inv record;
begin
  if (select auth.uid()) is not null and not private.is_owner(new.business_id) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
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

create or replace function private.invoice_items_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare st public.invoice_status; inv uuid; bid uuid;
begin
  inv := case when tg_op = 'DELETE' then old.invoice_id else new.invoice_id end;
  bid := case when tg_op = 'DELETE' then old.business_id else new.business_id end;
  if (select auth.uid()) is not null and not private.is_owner(bid) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  select status into st from public.invoices where id = inv and business_id = bid for update;
  if st is distinct from 'draft' then
    raise exception 'Items can only change while the invoice is a draft' using errcode = '22023';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

create or replace function private.appointment_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare svc record; mem_active boolean;
begin
  if (select auth.uid()) is not null
     and not (private.is_owner(new.business_id) or new.staff_member_id = private.my_member_id(new.business_id)
              or (tg_op = 'UPDATE' and old.staff_member_id = private.my_member_id(old.business_id))) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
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

