-- =====================================================================
-- LocalBiz Cloud · 19 · Native workflows: outbox triggers + claim functions
-- Every claim re-reads AUTHORITATIVE rows at send time and returns raw values
-- (UTC timestamps, minor units, timezone, currency). Edge Functions format them.
-- =====================================================================

-- Generic outbox writer: same transaction as the business change, dispatched after commit by pg_net
create or replace function private.enqueue_automation(p_business_id uuid, p_workflow text, p_event_type text,
  p_entity_type text, p_entity_id uuid, p_dedupe_key text, p_enabled boolean default true,
  p_disabled_reason text default null, p_metadata jsonb default '{}'::jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_log uuid;
begin
  insert into public.automation_logs (business_id, workflow, event_type, entity_type, entity_id, dedupe_key,
                                      status, error_message, function_name, metadata)
  values (p_business_id, p_workflow, p_event_type, p_entity_type, p_entity_id, p_dedupe_key,
          (case when p_enabled then 'pending' else 'skipped' end)::public.automation_status,
          case when p_enabled then null else p_disabled_reason end,
          private.workflow_function(p_workflow), coalesce(p_metadata, '{}'::jsonb))
  on conflict (dedupe_key) where dedupe_key is not null do nothing
  returning id into v_log;
  if v_log is not null and p_enabled then perform private.dispatch_automation(v_log); end if;
  return v_log;
end $$;

-- ---------- Workflow 1: confirmation on INSERT ----------
create or replace function private.appointment_outbox() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_send boolean;
begin
  if new.status not in ('pending', 'confirmed') then return null; end if;
  select np.send_confirmations into v_send from public.notification_preferences np where np.business_id = new.business_id;
  perform private.enqueue_automation(new.business_id, 'appointment_confirmation', 'appointment.created', 'appointment',
    new.id, 'appt-confirm:' || new.id, coalesce(v_send, true), 'Confirmations are turned off in notification preferences');
  return null;
end $$;

-- ---------- Cancellation / reschedule / completion on UPDATE ----------
drop trigger if exists trg_appt_completed_outbox on public.appointments;
drop function if exists private.appointment_completed_outbox();

create or replace function private.appointment_update_outbox() returns trigger
language plpgsql security definer set search_path = '' as $$
declare np record;
begin
  select n.send_confirmations, n.send_invoices into np from public.notification_preferences n where n.business_id = new.business_id;
  if new.status = 'completed' and old.status <> 'completed' then
    -- Workflow 3. Always queued: the invoice is created even when invoice emails are off.
    perform private.enqueue_automation(new.business_id, 'invoice_delivery', 'appointment.completed', 'appointment',
      new.id, 'appt-invoice:' || new.id, true, null,
      jsonb_build_object('send_email', coalesce(np.send_invoices, true)));
  elsif new.status = 'cancelled' and old.status <> 'cancelled' then
    perform private.enqueue_automation(new.business_id, 'appointment_cancellation', 'appointment.cancelled', 'appointment',
      new.id, 'appt-cancel:' || new.id, coalesce(np.send_confirmations, true), 'Appointment emails are turned off');
  elsif new.starts_at is distinct from old.starts_at and new.status in ('pending', 'confirmed') then
    perform private.enqueue_automation(new.business_id, 'appointment_rescheduled', 'appointment.rescheduled', 'appointment',
      new.id, 'appt-resched:' || new.id || ':' || extract(epoch from new.starts_at)::bigint,
      coalesce(np.send_confirmations, true), 'Appointment emails are turned off',
      jsonb_build_object('old_starts_at', old.starts_at, 'starts_epoch', extract(epoch from new.starts_at)::bigint));
  end if;
  return null;
end $$;
create trigger trg_appt_update_outbox after update of status, starts_at on public.appointments
  for each row execute function private.appointment_update_outbox();

-- ---------- Shared: authoritative appointment snapshot ----------
create or replace function private.appointment_snapshot(p_appt uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', ap.id, 'status', ap.status, 'starts_at', ap.starts_at, 'ends_at', ap.ends_at,
    'price_minor', ap.price_minor_snapshot, 'notes', ap.notes, 'cancel_reason', ap.cancel_reason,
    'service', s.name, 'duration_minutes', s.duration_minutes, 'staff', coalesce(m.display_name, 'Our team'),
    'customer', jsonb_build_object('name', c.full_name, 'email', c.email),
    'business', jsonb_build_object('id', b.id, 'name', b.name, 'slug', b.slug, 'email', b.contact_email,
      'phone', b.phone, 'address', b.address, 'timezone', b.timezone, 'currency', b.currency,
      'cancellation_window_hours', b.cancellation_window_hours))
  from public.appointments ap
  join public.customers c on c.id = ap.customer_id
  join public.services s on s.id = ap.service_id
  join public.business_members m on m.id = ap.staff_member_id
  join public.businesses b on b.id = ap.business_id
  where ap.id = p_appt;
$$;

-- ---------- Claim: confirmation / cancellation / reschedule ----------
create or replace function public.automation_claim_appointment_email(p_log_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.automation_logs; snap jsonb; v_reason text; v_send boolean; v_st text;
begin
  l := private.lease_log(p_log_id, array['appointment_confirmation', 'appointment_cancellation', 'appointment_rescheduled']);
  if l.id is null then return null; end if;
  snap := private.appointment_snapshot(l.entity_id);
  select np.send_confirmations into v_send from public.notification_preferences np where np.business_id = l.business_id;
  v_st := snap->>'status';
  v_reason := case
    when snap is null then 'Appointment not found'
    when l.workflow = 'appointment_confirmation' and v_st not in ('pending', 'confirmed') then 'Appointment is ' || v_st
    when l.workflow = 'appointment_cancellation' and v_st <> 'cancelled' then 'Appointment is ' || v_st
    when l.workflow = 'appointment_rescheduled' and v_st not in ('pending', 'confirmed') then 'Appointment is ' || v_st
    when l.workflow = 'appointment_rescheduled'
         and extract(epoch from (snap->>'starts_at')::timestamptz)::bigint <> (l.metadata->>'starts_epoch')::bigint
      then 'Appointment was rescheduled again; a newer email is queued'
    when not coalesce(v_send, true) then 'Appointment emails are turned off'
    when snap->'customer'->>'email' is null then 'Customer has no email address' end;
  if v_reason is not null then return private.skip_log(l.id, v_reason); end if;
  return jsonb_build_object('skip', false, 'log_id', l.id, 'attempt', l.attempts, 'workflow', l.workflow,
    'business_id', l.business_id, 'appointment', snap, 'old_starts_at', l.metadata->'old_starts_at');
end $$;

-- ---------- Claim: reminders (Workflow 2) ----------
create or replace function public.automation_claim_reminder(p_log_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.automation_logs; snap jsonb; v_reason text; v_on boolean;
begin
  l := private.lease_log(p_log_id, array['appointment_reminder']);
  if l.id is null then return null; end if;
  snap := private.appointment_snapshot(l.entity_id);
  select np.send_reminders into v_on from public.notification_preferences np where np.business_id = l.business_id;
  v_reason := case
    when snap is null then 'Appointment not found'
    when snap->>'status' <> 'confirmed' then 'Appointment is ' || (snap->>'status')
    when extract(epoch from (snap->>'starts_at')::timestamptz)::bigint <> split_part(l.dedupe_key, ':', 4)::bigint
      then 'Appointment was rescheduled'
    when (snap->>'starts_at')::timestamptz <= now() then 'Appointment already started'
    when not coalesce(v_on, false) then 'Reminders are turned off'
    when snap->'customer'->>'email' is null then 'Customer has no email address' end;
  if v_reason is not null then return private.skip_log(l.id, v_reason); end if;
  return jsonb_build_object('skip', false, 'log_id', l.id, 'attempt', l.attempts, 'business_id', l.business_id,
    'hours_before', (l.metadata->>'hours_before')::int, 'appointment', snap);
end $$;

-- ---------- Invoice document (single source of truth for PDF + email) ----------
create or replace function public.automation_invoice_document(p_invoice_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', i.id, 'number', i.invoice_number, 'status', i.status, 'issue_date', i.issue_date, 'due_date', i.due_date,
    'currency', i.currency, 'tax_rate_bps', i.tax_rate_bps, 'subtotal_minor', i.subtotal_minor,
    'discount_minor', i.discount_minor, 'tax_minor', i.tax_minor, 'total_minor', i.total_minor,
    'paid_minor', i.amount_paid_minor, 'balance_minor', i.total_minor - i.amount_paid_minor,
    'notes', i.notes, 'pdf_path', i.pdf_path, 'created_at', i.created_at,
    'business', jsonb_build_object('id', b.id, 'name', b.name, 'email', b.contact_email, 'phone', b.phone,
       'address', b.address, 'timezone', b.timezone, 'slug', b.slug),
    'customer', jsonb_build_object('id', c.id, 'name', c.full_name, 'email', c.email, 'phone', c.phone),
    'items', coalesce((select jsonb_agg(jsonb_build_object('description', it.description, 'quantity', it.quantity,
        'unit_price_minor', it.unit_price_minor, 'discount_minor', it.discount_minor, 'line_total_minor', it.line_total_minor)
        order by it.id) from public.invoice_items it where it.invoice_id = i.id), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('amount_minor', p.amount_minor, 'method', p.method,
        'paid_at', p.paid_at, 'reference', p.reference) order by p.paid_at)
        from public.payments p where p.invoice_id = i.id and not p.is_void), '[]'::jsonb))
  from public.invoices i
  join public.businesses b on b.id = i.business_id
  join public.customers c on c.id = i.customer_id
  where i.id = p_invoice_id;
$$;

-- ---------- Claim: invoice generation & delivery (Workflow 3) ----------
-- entity 'appointment' -> create exactly once + issue; entity 'invoice' -> (re)send an issued invoice
create or replace function public.automation_claim_invoice(p_log_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.automation_logs; v_inv uuid; i record; v_status text; v_email text; v_send boolean; v_pref boolean;
begin
  l := private.lease_log(p_log_id, array['invoice_delivery']);
  if l.id is null then return null; end if;

  if l.entity_type = 'appointment' then
    select ap.status into v_status from public.appointments ap where ap.id = l.entity_id;
    if not found then return private.skip_log(l.id, 'Appointment not found'); end if;
    if v_status <> 'completed' then return private.skip_log(l.id, 'Appointment is ' || v_status); end if;
    v_inv := public.create_invoice_for_appointment(l.entity_id);      -- idempotent: one live invoice per appointment
    select * into i from public.invoices where id = v_inv;
    if i.status = 'cancelled' then return private.skip_log(l.id, 'Invoice was cancelled'); end if;
    if i.total_minor <= 0 then return private.skip_log(l.id, 'Invoice total is zero (free service)'); end if;
    if i.status = 'draft' then update public.invoices set status = 'issued' where id = v_inv; end if;
  else
    v_inv := l.entity_id;
    select * into i from public.invoices where id = v_inv;
    if not found then return private.skip_log(l.id, 'Invoice not found'); end if;
    if i.status in ('draft', 'cancelled') then return private.skip_log(l.id, 'Invoice is ' || i.status); end if;
  end if;

  update public.automation_logs set metadata = metadata || jsonb_build_object('invoice_id', v_inv) where id = l.id;
  select c.email into v_email from public.invoices inv join public.customers c on c.id = inv.customer_id where inv.id = v_inv;
  select np.send_invoices into v_pref from public.notification_preferences np where np.business_id = l.business_id;
  v_send := case when l.entity_type = 'invoice' then true          -- explicit "Email invoice" request by an authorised user
                 else coalesce((l.metadata->>'send_email')::boolean, true) and coalesce(v_pref, true) end;
  return jsonb_build_object('skip', false, 'log_id', l.id, 'attempt', l.attempts, 'business_id', l.business_id,
    'invoice_id', v_inv, 'send_email', v_send and v_email is not null,
    'no_email_reason', case when not v_send then 'Invoice emails are turned off' when v_email is null then 'Customer has no email address' end,
    'document', public.automation_invoice_document(v_inv));
end $$;

-- ---------- Claim: overdue follow-ups (Workflow 4) ----------
create or replace function public.automation_claim_overdue(p_log_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.automation_logs; i record; v_reason text; v_seq int; v_today date;
begin
  l := private.lease_log(p_log_id, array['overdue_followup']);
  if l.id is null then return null; end if;
  v_seq := (l.metadata->>'reminder_number')::int;
  select inv.status as inv_status, inv.due_date, inv.total_minor, inv.amount_paid_minor, inv.is_disputed,
         inv.overdue_reminders_sent, c.email, b.timezone, np.overdue_followups, np.overdue_max_reminders
    into i
    from public.invoices inv
    join public.customers c on c.id = inv.customer_id
    join public.businesses b on b.id = inv.business_id
    left join public.notification_preferences np on np.business_id = inv.business_id
   where inv.id = l.entity_id;
  if not found then return private.skip_log(l.id, 'Invoice not found'); end if;
  v_today := (now() at time zone i.timezone)::date;
  v_reason := case
    when i.inv_status not in ('overdue', 'partially_paid') then 'Invoice is ' || i.inv_status
    when i.is_disputed then 'Invoice is disputed'
    when i.amount_paid_minor >= i.total_minor then 'Invoice is fully paid'
    when i.due_date >= v_today then 'Invoice is not overdue'
    when not coalesce(i.overdue_followups, false) then 'Overdue follow-ups are turned off'
    when i.overdue_reminders_sent >= coalesce(i.overdue_max_reminders, 0) then 'Maximum reminders reached'
    when i.overdue_reminders_sent + 1 <> v_seq then 'This reminder was already sent'
    when i.email is null then 'Customer has no email address' end;
  if v_reason is not null then return private.skip_log(l.id, v_reason); end if;
  return jsonb_build_object('skip', false, 'log_id', l.id, 'attempt', l.attempts, 'business_id', l.business_id,
    'reminder_number', v_seq, 'max_reminders', i.overdue_max_reminders, 'days_overdue', v_today - i.due_date,
    'document', public.automation_invoice_document(l.entity_id));
end $$;

-- ---------- Claim: daily business report (Workflow 5) ----------
create or replace function public.automation_claim_daily_report(p_log_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.automation_logs; b record; v_date date; v_emails text[]; r jsonb;
begin
  l := private.lease_log(p_log_id, array['daily_report']);
  if l.id is null then return null; end if;
  v_date := (l.metadata->>'report_date')::date;
  select bz.id, bz.name, bz.timezone, bz.currency, bz.slug, np.daily_report into b
    from public.businesses bz left join public.notification_preferences np on np.business_id = bz.id
   where bz.id = l.entity_id;
  if not found then return private.skip_log(l.id, 'Business not found'); end if;
  if not coalesce(b.daily_report, false) then return private.skip_log(l.id, 'Daily report is turned off'); end if;
  select array_agg(p.email order by p.email) into v_emails
    from public.business_members m join public.profiles p on p.id = m.user_id
   where m.business_id = b.id and m.role = 'owner' and m.is_active and p.email is not null;
  if v_emails is null then return private.skip_log(l.id, 'No owner email address'); end if;

  select jsonb_build_object(
    'appointments', (select jsonb_build_object('scheduled', count(*), 'completed', count(*) filter (where status = 'completed'),
        'cancelled', count(*) filter (where status = 'cancelled'), 'no_show', count(*) filter (where status = 'no_show'),
        'remaining', count(*) filter (where status in ('pending', 'confirmed', 'reschedule_requested')))
        from public.appointments where business_id = b.id and (starts_at at time zone b.timezone)::date = v_date),
    'bookings_made', (select count(*) from public.appointments where business_id = b.id and (created_at at time zone b.timezone)::date = v_date),
    'collected_minor', (select coalesce(sum(amount_minor), 0) from public.payments
        where business_id = b.id and not is_void and (paid_at at time zone b.timezone)::date = v_date),
    'payments_count', (select count(*) from public.payments
        where business_id = b.id and not is_void and (paid_at at time zone b.timezone)::date = v_date),
    'invoiced_minor', (select coalesce(sum(total_minor), 0) from public.invoices
        where business_id = b.id and issue_date = v_date and status <> 'cancelled'),
    'outstanding_minor', (select coalesce(sum(total_minor - amount_paid_minor), 0) from public.invoices
        where business_id = b.id and status in ('issued', 'partially_paid', 'overdue')),
    'outstanding_count', (select count(*) from public.invoices where business_id = b.id and status in ('issued', 'partially_paid', 'overdue')),
    'overdue_minor', (select coalesce(sum(total_minor - amount_paid_minor), 0) from public.invoices
        where business_id = b.id and status in ('overdue', 'partially_paid') and due_date < v_date),
    'overdue_count', (select count(*) from public.invoices where business_id = b.id and status in ('overdue', 'partially_paid') and due_date < v_date),
    'tomorrow', (select count(*) from public.appointments where business_id = b.id
        and status in ('pending', 'confirmed') and (starts_at at time zone b.timezone)::date = v_date + 1)
  ) into r;

  return jsonb_build_object('skip', false, 'log_id', l.id, 'attempt', l.attempts, 'business_id', b.id,
    'to_emails', to_jsonb(v_emails), 'business', jsonb_build_object('name', b.name, 'timezone', b.timezone,
    'currency', b.currency, 'slug', b.slug), 'report_date', v_date, 'metrics', r);
end $$;

-- ---------- Claim: administrator alert (Workflow 6) ----------
create or replace function public.automation_claim_alert(p_log_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.automation_logs; v_emails text[];
begin
  l := private.lease_log(p_log_id, array['workflow_error']);
  if l.id is null then return null; end if;
  select array_agg(p.email order by p.email) into v_emails from public.profiles p where p.is_platform_admin and p.email is not null;
  if v_emails is null then
    select array[s.value] into v_emails from private.settings s where s.key = 'admin_alert_email';
  end if;
  if v_emails is null then return private.skip_log(l.id, 'No administrator email configured'); end if;
  return jsonb_build_object('skip', false, 'log_id', l.id, 'attempt', l.attempts, 'to_emails', to_jsonb(v_emails),
    'kind', l.metadata->>'kind', 'source', l.metadata->>'workflow_name', 'execution_id', l.metadata->>'execution_id',
    'node', l.metadata->>'node', 'message', l.metadata->>'message', 'attempts', l.metadata->>'attempts',
    'event_type', l.event_type, 'raised_at', l.created_at);
end $$;

revoke execute on function public.automation_claim_appointment_email(uuid), public.automation_claim_reminder(uuid),
  public.automation_invoice_document(uuid), public.automation_claim_invoice(uuid), public.automation_claim_overdue(uuid),
  public.automation_claim_daily_report(uuid), public.automation_claim_alert(uuid), public.automation_pending(text[], integer, integer)
  from public, anon, authenticated;
grant execute on function public.automation_claim_appointment_email(uuid), public.automation_claim_reminder(uuid),
  public.automation_invoice_document(uuid), public.automation_claim_invoice(uuid), public.automation_claim_overdue(uuid),
  public.automation_claim_daily_report(uuid), public.automation_claim_alert(uuid), public.automation_pending(text[], integer, integer)
  to service_role;
