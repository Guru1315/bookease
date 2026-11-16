-- Exported from the Supabase migration history of project Bookease (applied version 20261029071349).
-- Personal data and secret-looking values are redacted; the live database is unaffected.

-- Exactly-once invoice creation from a completed appointment.
-- Callable by the business owner (browser) or service_role (n8n). Price comes from the appointment's booked-price snapshot.
create or replace function public.create_invoice_for_appointment(p_appointment_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare a record; v_inv uuid; v_name text;
begin
  select ap.id, ap.business_id, ap.customer_id, ap.service_id, ap.status, ap.price_minor_snapshot into a
    from public.appointments ap where ap.id = p_appointment_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if (select auth.uid()) is not null and not private.is_owner(a.business_id) then
    raise exception 'NOT_FOUND' using errcode = 'P0002';      -- same answer as "does not exist"
  end if;
  if a.status <> 'completed' then raise exception 'NOT_COMPLETED' using errcode = '22023'; end if;

  select i.id into v_inv from public.invoices i where i.appointment_id = a.id and i.status <> 'cancelled';
  if found then return v_inv; end if;

  select s.name into v_name from public.services s where s.id = a.service_id;
  begin
    insert into public.invoices (business_id, customer_id, appointment_id)
      values (a.business_id, a.customer_id, a.id) returning id into v_inv;
  exception when unique_violation then
    select i.id into v_inv from public.invoices i where i.appointment_id = a.id and i.status <> 'cancelled';
    return v_inv;
  end;
  insert into public.invoice_items (business_id, invoice_id, service_id, description, quantity, unit_price_minor)
    values (a.business_id, v_inv, a.service_id, coalesce(v_name, 'Service'), 1, a.price_minor_snapshot);
  return v_inv;
end $$;

revoke execute on function public.create_invoice_for_appointment(uuid) from public, anon;
grant  execute on function public.create_invoice_for_appointment(uuid) to authenticated, service_role;

