-- Exported from the Supabase migration history of project Bookease (applied version 20261101150455).
-- Personal data and secret-looking values are redacted; the live database is unaffected.

-- Mark overdue (status only, never "paid") and queue follow-ups. Idempotent; reminder number is part of the key.
create or replace function public.automation_enqueue_overdue() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_marked int; v_queued int;
begin
  with m as (
    update public.invoices i set status = 'overdue'
      from public.businesses b
     where b.id = i.business_id and i.status = 'issued' and not i.is_disputed
       and i.due_date < (now() at time zone b.timezone)::date and i.due_date < current_date
    returning 1)
  select count(*) into v_marked from m;

  with due as (
    select i.id as inv_id, i.business_id, i.overdue_reminders_sent + 1 as seq
      from public.invoices i
      join public.businesses b on b.id = i.business_id and b.is_active
      join public.notification_preferences np on np.business_id = i.business_id and np.overdue_followups
     where i.status in ('overdue','partially_paid') and not i.is_disputed
       and i.amount_paid_minor < i.total_minor
       and i.due_date < (now() at time zone b.timezone)::date
       and i.overdue_reminders_sent < np.overdue_max_reminders
       and (i.last_reminder_at is null
            or (i.last_reminder_at at time zone b.timezone)::date + np.overdue_interval_days <= (now() at time zone b.timezone)::date)
       and extract(hour from (now() at time zone b.timezone)) >= 9
       and extract(hour from (now() at time zone b.timezone)) < 15            -- business-local sending window
  ), ins as (
    insert into public.automation_logs (business_id, workflow, event_type, entity_type, entity_id, dedupe_key, status, metadata)
    select business_id, 'overdue_followup', 'invoice.overdue', 'invoice', inv_id,
           'invoice-overdue:' || inv_id || ':' || seq, 'pending',
           jsonb_build_object('invoice_id', inv_id, 'reminder_number', seq)
      from due
    on conflict (dedupe_key) where dedupe_key is not null do nothing
    returning 1)
  select count(*) into v_queued from ins;
  return jsonb_build_object('marked_overdue', v_marked, 'queued', v_queued);
end $$;

-- Claim: lease the event and re-check the LATEST invoice/payment state before anything is sent
create or replace function public.automation_claim_overdue(p_log_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.automation_logs; i record; v_reason text; v_seq int; v_cur text; v_today date;
begin
  update public.automation_logs
     set attempts = attempts + 1, metadata = metadata || jsonb_build_object('claimed_at', now())
   where id = p_log_id and workflow = 'overdue_followup' and status in ('pending','retrying') and attempts < 5
     and (metadata->>'claimed_at' is null or (metadata->>'claimed_at')::timestamptz < now() - interval '2 minutes')
  returning * into l;
  if not found then return null; end if;
  v_seq := (l.metadata->>'reminder_number')::int;

  select inv.id as inv_id, inv.invoice_number, inv.status as inv_status, inv.due_date, inv.total_minor, inv.amount_paid_minor,
         inv.is_disputed, inv.overdue_reminders_sent, c.full_name, c.email,
         b.name as bname, b.contact_email, b.phone as bphone, b.currency, b.timezone,
         np.overdue_followups, np.overdue_max_reminders
    into i
    from public.invoices inv
    join public.customers c on c.id = inv.customer_id
    join public.businesses b on b.id = inv.business_id
    left join public.notification_preferences np on np.business_id = inv.business_id
   where inv.id = l.entity_id;

  v_today := (now() at time zone i.timezone)::date;
  v_reason := case when not found then 'Invoice not found'
                   when i.inv_status not in ('overdue','partially_paid') then 'Invoice is ' || i.inv_status
                   when i.is_disputed then 'Invoice is disputed'
                   when i.amount_paid_minor >= i.total_minor then 'Invoice is fully paid'
                   when i.due_date >= v_today then 'Invoice is not overdue'
                   when not coalesce(i.overdue_followups, false) then 'Overdue follow-ups are turned off'
                   when i.overdue_reminders_sent >= coalesce(i.overdue_max_reminders, 0) then 'Maximum reminders reached'
                   when i.overdue_reminders_sent + 1 <> v_seq then 'This reminder was already sent'
                   when i.email is null then 'Customer has no email address' end;
  if v_reason is not null then
    update public.automation_logs set status = 'skipped', error_message = v_reason where id = l.id;
    return jsonb_build_object('skip', true, 'reason', v_reason, 'log_id', l.id);
  end if;

  v_cur := i.currency;
  return jsonb_build_object(
    'skip', false, 'log_id', l.id, 'attempt', l.attempts, 'to_email', i.email, 'customer_name', i.full_name,
    'reminder_number', v_seq, 'max_reminders', i.overdue_max_reminders,
    'business', jsonb_build_object('name', i.bname, 'email', i.contact_email, 'phone', i.bphone),
    'invoice', jsonb_build_object(
      'number', i.invoice_number, 'due_date', to_char(i.due_date, 'FMDD FMMonth YYYY'), 'days_overdue', v_today - i.due_date,
      'total', v_cur || ' ' || to_char(i.total_minor / 100.0, 'FM999,999,990.00'),
      'paid', v_cur || ' ' || to_char(i.amount_paid_minor / 100.0, 'FM999,999,990.00'),
      'balance', v_cur || ' ' || to_char((i.total_minor - i.amount_paid_minor) / 100.0, 'FM999,999,990.00')));
end $$;

-- Finish: same as before, plus: a SUCCESSFUL overdue reminder bumps the invoice's reminder counter (never its paid status)
create or replace function public.automation_finish(p_log_id uuid, p_status text, p_error text default null, p_execution_id text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_wf text; v_meta jsonb; v_new public.automation_status;
begin
  if p_status not in ('success','failed') then raise exception 'Invalid status' using errcode = '22023'; end if;
  update public.automation_logs
     set status = case when p_status = 'success' then 'success'::public.automation_status
                       when attempts >= 5 then 'failed'::public.automation_status
                       else 'retrying'::public.automation_status end,
         error_message = case when p_status = 'success' then null else left(p_error, 500) end,
         n8n_execution_id = coalesce(p_execution_id, n8n_execution_id)
   where id = p_log_id and status in ('pending','retrying')
  returning workflow, metadata, status into v_wf, v_meta, v_new;
  if found and v_new = 'success' and v_wf = 'overdue_followup' then
    update public.invoices set overdue_reminders_sent = overdue_reminders_sent + 1, last_reminder_at = now()
     where id = (v_meta->>'invoice_id')::uuid;
  end if;
end $$;

revoke execute on function public.automation_enqueue_overdue(), public.automation_claim_overdue(uuid) from public, anon, authenticated;
grant  execute on function public.automation_enqueue_overdue(), public.automation_claim_overdue(uuid) to service_role;
revoke execute on function public.automation_finish(uuid,text,text,text) from public, anon, authenticated;
grant  execute on function public.automation_finish(uuid,text,text,text) to service_role;

