-- Exported from the Supabase migration history of project Bookease (applied version 20261101094100).
-- Personal data and secret-looking values are redacted; the live database is unaffected.

create or replace function public.automation_claim_invoice(p_log_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.automation_logs; a record; i record; v_inv uuid; v_reason text; v_cur text; v_items jsonb;
begin
  update public.automation_logs
     set attempts = attempts + 1, metadata = metadata || jsonb_build_object('claimed_at', now())
   where id = p_log_id and workflow = 'invoice_delivery' and status in ('pending','retrying') and attempts < 5
     and (metadata->>'claimed_at' is null or (metadata->>'claimed_at')::timestamptz < now() - interval '2 minutes')
  returning * into l;
  if not found then return null; end if;

  select ap.id as appt_id, ap.status as appt_status, c.full_name, c.email, np.send_invoices
    into a
    from public.appointments ap
    join public.customers c on c.id = ap.customer_id
    left join public.notification_preferences np on np.business_id = ap.business_id
   where ap.id = l.entity_id;

  v_reason := case when not found then 'Appointment not found'
                   when a.appt_status <> 'completed' then 'Appointment is ' || a.appt_status
                   when not coalesce(a.send_invoices, true) then 'Invoice emails are turned off'
                   when a.email is null then 'Customer has no email address' end;
  if v_reason is not null then
    update public.automation_logs set status = 'skipped', error_message = v_reason where id = l.id;
    return jsonb_build_object('skip', true, 'reason', v_reason, 'log_id', l.id);
  end if;

  v_inv := public.create_invoice_for_appointment(a.appt_id);
  select * into i from public.invoices where id = v_inv;

  v_reason := case when i.status = 'cancelled' then 'Invoice was cancelled'
                   when i.total_minor <= 0 then 'Invoice total is zero' end;
  if v_reason is not null then
    update public.automation_logs set status = 'skipped', error_message = v_reason, metadata = metadata || jsonb_build_object('invoice_id', v_inv) where id = l.id;
    return jsonb_build_object('skip', true, 'reason', v_reason, 'log_id', l.id);
  end if;

  if i.status = 'draft' then
    update public.invoices set status = 'issued' where id = v_inv;
    select * into i from public.invoices where id = v_inv;
  end if;
  update public.automation_logs set metadata = metadata || jsonb_build_object('invoice_id', v_inv) where id = l.id;

  select b.currency into v_cur from public.businesses b where b.id = i.business_id;
  select coalesce(jsonb_agg(jsonb_build_object(
           'description', it.description, 'quantity', it.quantity,
           'unit_price', v_cur || ' ' || to_char(it.unit_price_minor / 100.0, 'FM999,999,990.00'),
           'line_total', v_cur || ' ' || to_char(it.line_total_minor / 100.0, 'FM999,999,990.00')) order by it.id), '[]'::jsonb)
    into v_items from public.invoice_items it where it.invoice_id = v_inv;

  return jsonb_build_object(
    'skip', false, 'log_id', l.id, 'attempt', l.attempts, 'invoice_id', v_inv, 'invoice_number', i.invoice_number,
    'to_email', a.email, 'customer_name', a.full_name,
    'business', (select jsonb_build_object('name', b.name, 'email', b.contact_email, 'phone', b.phone, 'address', b.address)
                   from public.businesses b where b.id = i.business_id),
    'invoice', jsonb_build_object(
      'status', i.status, 'due_date', to_char(i.due_date, 'FMDD FMMonth YYYY'),
      'tax_rate', trim_scale(i.tax_rate_bps / 100.0)::text || '%',
      'subtotal', v_cur || ' ' || to_char(i.subtotal_minor / 100.0, 'FM999,999,990.00'),
      'discount', v_cur || ' ' || to_char(i.discount_minor / 100.0, 'FM999,999,990.00'),
      'tax', v_cur || ' ' || to_char(i.tax_minor / 100.0, 'FM999,999,990.00'),
      'total', v_cur || ' ' || to_char(i.total_minor / 100.0, 'FM999,999,990.00'),
      'paid', v_cur || ' ' || to_char(i.amount_paid_minor / 100.0, 'FM999,999,990.00'),
      'balance', v_cur || ' ' || to_char((i.total_minor - i.amount_paid_minor) / 100.0, 'FM999,999,990.00'),
      'has_discount', i.discount_minor > 0),
    'items', v_items);
end $$;
revoke execute on function public.automation_claim_invoice(uuid) from public, anon, authenticated;
grant  execute on function public.automation_claim_invoice(uuid) to service_role;
