-- Exported from the Supabase migration history of project Bookease (applied version 20261031173407).
-- Personal data and secret-looking values are redacted; the live database is unaffected.

-- Generalise webhook dispatch: choose which stored URL to ping (same shared secret)
drop function if exists private.dispatch_automation(uuid);
create or replace function private.dispatch_automation(p_log_id uuid, p_url_key text default 'n8n_confirmation_webhook_url') returns void
language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secret text;
begin
  select value into v_url from private.settings where key = p_url_key;
  select value into v_secret from private.settings where key = 'n8n_webhook_secret';
  if v_url is null or v_secret is null then return; end if;
  perform net.http_post(url := v_url, body := jsonb_build_object('log_id', p_log_id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-LocalBiz-Secret', v_secret));
exception when others then
  null;
end $$;

-- Outbox row when an appointment becomes completed (written in the same transaction)
create or replace function private.appointment_completed_outbox() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_send boolean; v_log uuid;
begin
  if new.status <> 'completed' or old.status = 'completed' then return null; end if;
  select np.send_invoices into v_send from public.notification_preferences np where np.business_id = new.business_id;
  v_send := coalesce(v_send, true);
  insert into public.automation_logs (business_id, workflow, event_type, entity_type, entity_id, dedupe_key, status, error_message)
    values (new.business_id, 'invoice_delivery', 'appointment.completed', 'appointment', new.id,
            'appt-invoice:' || new.id,
            (case when v_send then 'pending' else 'skipped' end)::public.automation_status,
            case when v_send then null else 'Invoice emails are turned off in notification preferences' end)
    on conflict (dedupe_key) where dedupe_key is not null do nothing
    returning id into v_log;
  if v_log is not null and v_send then perform private.dispatch_automation(v_log, 'n8n_invoice_webhook_url'); end if;
  return null;
end $$;
drop trigger if exists trg_appt_completed_outbox on public.appointments;
create trigger trg_appt_completed_outbox after update of status on public.appointments
  for each row execute function private.appointment_completed_outbox();

-- Claim: lease the event, create the invoice exactly once, issue it, return authoritative email details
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

  v_inv := public.create_invoice_for_appointment(a.appt_id);   -- idempotent: returns the existing live invoice if any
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
      'status', i.status, 'due_date', to_char(i.due_date, 'FMDD FMMonth YYYY'), 'tax_rate', (i.tax_rate_bps / 100.0)::text || '%',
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

-- The webhook URL is not secret; the shared secret is already stored
insert into private.settings (key, value) values
  ('n8n_invoice_webhook_url', 'https://<redacted-n8n-url>')
on conflict (key) do update set value = excluded.value;

