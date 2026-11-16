-- Exported from the Supabase migration history of project Bookease (applied version 20261030012617).
-- Personal data and secret-looking values are redacted; the live database is unaffected.

create extension if not exists pg_net with schema extensions;

-- Private settings (webhook URL + shared secret). Not exposed through the API; set once via the SQL editor.
create table if not exists private.settings (key text primary key, value text not null);
revoke all on private.settings from public, anon, authenticated;

-- Fire-and-forget delivery of the "log_id" hint to n8n. Never allowed to break a booking.
create or replace function private.dispatch_automation(p_log_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secret text;
begin
  select value into v_url from private.settings where key = 'n8n_confirmation_webhook_url';
  select value into v_secret from private.settings where key = 'n8n_webhook_secret';
  if v_url is null or v_secret is null then return; end if;   -- not configured yet: row stays pending for the sweeper
  perform net.http_post(url := v_url, body := jsonb_build_object('log_id', p_log_id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-LocalBiz-Secret', v_secret));
exception when others then
  null;
end $$;

-- Outbox row written in the SAME transaction as the appointment
create or replace function private.appointment_outbox() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_send boolean; v_log uuid;
begin
  if new.status not in ('pending','confirmed') then return null; end if;
  select np.send_confirmations into v_send from public.notification_preferences np where np.business_id = new.business_id;
  v_send := coalesce(v_send, true);
  insert into public.automation_logs (business_id, workflow, event_type, entity_type, entity_id, dedupe_key, status, error_message)
    values (new.business_id, 'appointment_confirmation', 'appointment.created', 'appointment', new.id,
            'appt-confirm:' || new.id,
            (case when v_send then 'pending' else 'skipped' end)::public.automation_status,
            case when v_send then null else 'Confirmations are turned off in notification preferences' end)
    on conflict (dedupe_key) where dedupe_key is not null do nothing
    returning id into v_log;
  if v_log is not null and v_send then perform private.dispatch_automation(v_log); end if;
  return null;
end $$;
drop trigger if exists trg_appt_outbox on public.appointments;
create trigger trg_appt_outbox after insert on public.appointments
  for each row execute function private.appointment_outbox();

-- Claim: atomically lock one event (2-minute lease, max 5 attempts) and return AUTHORITATIVE details
create or replace function public.automation_claim(p_log_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.automation_logs; a record; v_reason text;
begin
  update public.automation_logs
     set attempts = attempts + 1, metadata = metadata || jsonb_build_object('claimed_at', now())
   where id = p_log_id and workflow = 'appointment_confirmation' and status in ('pending','retrying') and attempts < 5
     and (metadata->>'claimed_at' is null or (metadata->>'claimed_at')::timestamptz < now() - interval '2 minutes')
  returning * into l;
  if not found then return null; end if;

  select ap.id as appt_id, ap.status as appt_status, ap.starts_at, ap.price_minor_snapshot,
         c.full_name, c.email, s.name as svc, s.duration_minutes, m.display_name,
         b.name as bname, b.timezone, b.contact_email, b.phone as bphone, b.address, b.currency
    into a
    from public.appointments ap
    join public.customers c on c.id = ap.customer_id
    join public.services s on s.id = ap.service_id
    join public.business_members m on m.id = ap.staff_member_id
    join public.businesses b on b.id = ap.business_id
   where ap.id = l.entity_id;

  v_reason := case when not found then 'Appointment not found'
                   when a.appt_status not in ('pending','confirmed') then 'Appointment is ' || a.appt_status
                   when a.email is null then 'Customer has no email address' end;
  if v_reason is not null then
    update public.automation_logs set status = 'skipped', error_message = v_reason where id = l.id;
    return jsonb_build_object('skip', true, 'reason', v_reason, 'log_id', l.id);
  end if;

  return jsonb_build_object(
    'skip', false, 'log_id', l.id, 'attempt', l.attempts, 'to_email', a.email, 'customer_name', a.full_name,
    'business', jsonb_build_object('name', a.bname, 'email', a.contact_email, 'phone', a.bphone, 'address', a.address, 'timezone', a.timezone),
    'appointment', jsonb_build_object(
      'id', a.appt_id, 'service', a.svc, 'duration_minutes', a.duration_minutes, 'staff', a.display_name,
      'date_local', to_char(a.starts_at at time zone a.timezone, 'FMDay, FMDD FMMonth YYYY'),
      'time_local', to_char(a.starts_at at time zone a.timezone, 'FMHH12:MI AM'),
      'price_display', a.currency || ' ' || to_char(a.price_minor_snapshot / 100.0, 'FM999,999,990.00')));
end $$;

-- Finish: record the real outcome. Failures retry (after the lease expires) up to 5 attempts.
create or replace function public.automation_finish(p_log_id uuid, p_status text, p_error text default null, p_execution_id text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_status not in ('success','failed') then raise exception 'Invalid status' using errcode = '22023'; end if;
  update public.automation_logs
     set status = case when p_status = 'success' then 'success'::public.automation_status
                       when attempts >= 5 then 'failed'::public.automation_status
                       else 'retrying'::public.automation_status end,
         error_message = case when p_status = 'success' then null else left(p_error, 500) end,
         n8n_execution_id = coalesce(p_execution_id, n8n_execution_id)
   where id = p_log_id and status in ('pending','retrying');
end $$;

-- Sweeper input: events whose webhook never arrived, or whose send failed and may retry
create or replace function public.automation_pending(p_workflow text default 'appointment_confirmation', p_limit integer default 20)
returns table (log_id uuid) language sql security definer set search_path = '' as $$
  select id from public.automation_logs
   where workflow = p_workflow and status in ('pending','retrying') and attempts < 5
     and created_at < now() - interval '1 minute'
     and (metadata->>'claimed_at' is null or (metadata->>'claimed_at')::timestamptz < now() - interval '2 minutes')
   order by created_at limit least(p_limit, 50);
$$;

revoke execute on function public.automation_claim(uuid), public.automation_finish(uuid,text,text,text), public.automation_pending(text,integer) from public, anon, authenticated;
grant  execute on function public.automation_claim(uuid), public.automation_finish(uuid,text,text,text), public.automation_pending(text,integer) to service_role;

