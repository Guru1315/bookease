-- =====================================================================
-- LocalBiz Cloud · 18 · Native cloud automation (replaces n8n)
--   * pg_net  -> Supabase Edge Functions (shared secret kept in Vault)
--   * pg_cron -> scheduled jobs (see migration 20)
--   * New tables: email_delivery_logs, automation_jobs, processed_events
-- =====================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- ---------- private.settings hardening (not exposed through the API) ----------
alter table private.settings enable row level security;          -- no policies: owner/definer access only
revoke all on private.settings from public, anon, authenticated;
delete from private.settings where key like 'n8n_%';               -- n8n is no longer used
insert into private.settings (key, value) values
  ('project_url', 'https://ubxrlpyuscwolgtrijfl.supabase.co'),
  ('app_url', 'http://localhost:5173')
on conflict (key) do nothing;

-- ---------- Service-to-service secret in Supabase Vault ----------
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'automation_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'automation_secret',
      'Shared secret: pg_net/pg_cron -> Edge Functions (header x-automation-secret)');
  end if;
end $$;

create or replace function private.vault_secret(p_name text) returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = p_name limit 1;
$$;
revoke execute on function private.vault_secret(text) from public, anon, authenticated;

-- Edge Functions call this (service_role only) to authenticate pg_net / cron requests
create or replace function public.automation_verify_secret(p_secret text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_secret is not null and length(p_secret) = 64 and p_secret = private.vault_secret('automation_secret');
$$;
revoke execute on function public.automation_verify_secret(text) from public, anon, authenticated;
grant execute on function public.automation_verify_secret(text) to service_role;

-- Runtime configuration for Edge Functions. Env vars take precedence; Vault is the fallback.
create or replace function public.automation_get_config(p_name text) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_name not in ('resend_api_key', 'email_from', 'resend_webhook_secret', 'app_url', 'admin_alert_email') then
    raise exception 'Unknown config key' using errcode = '22023';
  end if;
  return coalesce(private.vault_secret(p_name), (select value from private.settings where key = p_name));
end $$;
revoke execute on function public.automation_get_config(text) from public, anon, authenticated;
grant execute on function public.automation_get_config(text) to service_role;

-- ---------- automation_logs: provider-neutral execution tracking ----------
alter table public.automation_logs rename column n8n_execution_id to execution_id;
alter table public.automation_logs
  add column if not exists function_name text,
  add column if not exists next_attempt_at timestamptz,
  add column if not exists started_at timestamptz,
  add column if not exists finished_at timestamptz,
  add column if not exists duration_ms integer;
create index if not exists idx_autolog_due on public.automation_logs(workflow, coalesce(next_attempt_at, created_at))
  where status in ('pending', 'retrying');

-- Workflow -> Edge Function routing
create or replace function private.workflow_function(p_workflow text) returns text
language sql immutable set search_path = '' as $$
  select case p_workflow
    when 'appointment_confirmation' then 'send-appointment-confirmation'
    when 'appointment_cancellation' then 'send-appointment-confirmation'
    when 'appointment_rescheduled'  then 'send-appointment-confirmation'
    when 'appointment_reminder'     then 'send-appointment-reminder'
    when 'invoice_delivery'         then 'generate-and-send-invoice'
    when 'overdue_followup'         then 'send-overdue-payment-reminder'
    when 'daily_report'             then 'send-daily-business-report'
    when 'workflow_error'           then 'handle-automation-errors'
  end;
$$;

-- ---------- Dispatch (fire-and-forget; never allowed to break the business transaction) ----------
drop function if exists private.dispatch_automation(uuid, text);
drop function if exists private.dispatch_automation(uuid);

create or replace function private.call_edge_function(p_function text, p_body jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secret text;
begin
  select value into v_url from private.settings where key = 'project_url';
  v_secret := private.vault_secret('automation_secret');
  if v_url is null or v_secret is null or p_function is null then return; end if;
  -- pg_net queues the request; it is only sent if the surrounding transaction commits
  perform net.http_post(
    url := v_url || '/functions/v1/' || p_function,
    body := p_body,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-automation-secret', v_secret),
    timeout_milliseconds := 30000);
exception when others then
  null;   -- the row stays pending; the outbox sweeper retries it
end $$;

create or replace function private.dispatch_automation(p_log_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_wf text;
begin
  select workflow into v_wf from public.automation_logs where id = p_log_id;
  perform private.call_edge_function(private.workflow_function(v_wf), jsonb_build_object('log_id', p_log_id));
end $$;

create or replace function private.dispatch_sweep(p_function text) returns void
language sql security definer set search_path = '' as $$
  select private.call_edge_function(p_function, jsonb_build_object('sweep', true));
$$;

-- ---------- Lease helper shared by all claim functions ----------
-- Atomically leases one event (2-minute lease, max 5 attempts, honours exponential backoff)
create or replace function private.lease_log(p_log_id uuid, p_workflows text[]) returns public.automation_logs
language plpgsql security definer set search_path = '' as $$
declare l public.automation_logs;
begin
  update public.automation_logs
     set attempts = attempts + 1,
         started_at = now(),
         function_name = private.workflow_function(workflow),
         metadata = metadata || jsonb_build_object('claimed_at', now())
   where id = p_log_id and workflow = any(p_workflows) and status in ('pending', 'retrying') and attempts < 5
     and (next_attempt_at is null or next_attempt_at <= now())
     and (metadata->>'claimed_at' is null or (metadata->>'claimed_at')::timestamptz < now() - interval '2 minutes')
  returning * into l;
  return l;   -- all-null record when nothing was leased
end $$;

create or replace function private.skip_log(p_log_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update public.automation_logs set status = 'skipped', error_message = p_reason, finished_at = now(),
         duration_ms = (extract(epoch from now() - coalesce(started_at, now())) * 1000)::int
   where id = p_log_id;
  return jsonb_build_object('skip', true, 'reason', p_reason, 'log_id', p_log_id);
end $$;

-- ---------- Finish: record the real outcome, exponential backoff for transient failures ----------
create or replace function public.automation_finish(p_log_id uuid, p_status text, p_error text default null, p_execution_id text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_wf text; v_meta jsonb; v_new public.automation_status;
begin
  if p_status not in ('success', 'failed', 'permanent_failure') then
    raise exception 'Invalid status' using errcode = '22023';
  end if;
  update public.automation_logs
     set status = case when p_status = 'success' then 'success'::public.automation_status
                       when p_status = 'permanent_failure' or attempts >= 5 then 'failed'::public.automation_status
                       else 'retrying'::public.automation_status end,
         next_attempt_at = case when p_status = 'failed' and attempts < 5
                                then now() + make_interval(mins => power(2, attempts)::int) end,
         error_message = case when p_status = 'success' then null else private.scrub(p_error) end,
         execution_id = coalesce(left(p_execution_id, 80), execution_id),
         finished_at = now(),
         duration_ms = (extract(epoch from now() - coalesce(started_at, now())) * 1000)::int,
         metadata = metadata - 'claimed_at'
   where id = p_log_id and status in ('pending', 'retrying')
  returning workflow, metadata, status into v_wf, v_meta, v_new;
  -- A successful overdue reminder bumps the reminder counter. It NEVER changes the paid status.
  if found and v_new = 'success' and v_wf = 'overdue_followup' then
    update public.invoices set overdue_reminders_sent = overdue_reminders_sent + 1, last_reminder_at = now()
     where id = (v_meta->>'invoice_id')::uuid;
  end if;
end $$;

-- Pending/retry queue for a given set of workflows
drop function if exists public.automation_pending(text, integer, integer);
create or replace function public.automation_pending(p_workflows text[], p_limit integer default 20, p_min_age_seconds integer default 0)
returns table (log_id uuid) language sql stable security definer set search_path = '' as $$
  select id from public.automation_logs
   where workflow = any(p_workflows) and status in ('pending', 'retrying') and attempts < 5
     and created_at <= now() - make_interval(secs => greatest(p_min_age_seconds, 0))
     and (next_attempt_at is null or next_attempt_at <= now())
     and (metadata->>'claimed_at' is null or (metadata->>'claimed_at')::timestamptz < now() - interval '2 minutes')
   order by created_at limit least(greatest(p_limit, 1), 50);
$$;

-- =====================================================================
-- New tables
-- =====================================================================

-- 16. Every email attempt and its provider-reported lifecycle
create table if not exists public.email_delivery_logs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses(id) on delete cascade,
  automation_log_id uuid references public.automation_logs(id) on delete set null,
  template text not null,
  recipient text not null,
  subject text not null,
  provider text not null default 'resend',
  provider_message_id text unique,
  idempotency_key text,
  attempt integer not null default 1,
  -- 'accepted' = Resend API accepted it. Only a webhook can move it to delivered/bounced/etc.
  status text not null default 'queued' check (status in
    ('queued', 'accepted', 'delivered', 'delivery_delayed', 'bounced', 'complained', 'failed', 'opened', 'clicked')),
  error_message text,
  accepted_at timestamptz,
  delivered_at timestamptz,
  last_event_at timestamptz,
  alerted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_email_business on public.email_delivery_logs(business_id, created_at desc);
create index if not exists idx_email_status on public.email_delivery_logs(status) where status in ('bounced', 'failed', 'complained');
create index if not exists idx_email_autolog on public.email_delivery_logs(automation_log_id);
create trigger trg_email_touch before update on public.email_delivery_logs
  for each row execute function private.touch_updated_at();

-- 17. Scheduled job executions (pg_cron runs)
create table if not exists public.automation_jobs (
  id uuid primary key default gen_random_uuid(),
  job_name text not null,
  status text not null default 'running' check (status in ('running', 'success', 'failed')),
  result jsonb not null default '{}'::jsonb,
  error_message text,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  duration_ms integer
);
create index if not exists idx_jobs_name on public.automation_jobs(job_name, started_at desc);

-- 18. Inbound event de-duplication (webhooks)
create table if not exists public.processed_events (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  event_id text not null,
  event_type text,
  processed_at timestamptz not null default now(),
  unique (source, event_id)
);

alter table public.email_delivery_logs enable row level security;
alter table public.automation_jobs enable row level security;
alter table public.processed_events enable row level security;
revoke all on public.email_delivery_logs, public.automation_jobs, public.processed_events from anon, authenticated;
grant select on public.email_delivery_logs, public.automation_jobs to authenticated;

create policy email_select on public.email_delivery_logs for select to authenticated
  using ((business_id is not null and private.is_owner(business_id)) or private.is_platform_admin());
create policy jobs_select on public.automation_jobs for select to authenticated
  using (private.is_platform_admin());
-- processed_events: no policies -> service_role only

-- Edge Functions record attempts through these (service_role only)
create or replace function public.email_log_attempt(p_business_id uuid, p_log_id uuid, p_template text, p_recipient text,
  p_subject text, p_idempotency_key text, p_attempt integer) returns uuid
language sql security definer set search_path = '' as $$
  insert into public.email_delivery_logs (business_id, automation_log_id, template, recipient, subject, idempotency_key, attempt)
  values (p_business_id, p_log_id, p_template, left(p_recipient, 320), left(p_subject, 300), p_idempotency_key, coalesce(p_attempt, 1))
  returning id;
$$;

create or replace function public.email_log_result(p_email_id uuid, p_message_id text, p_status text, p_error text default null)
returns void language sql security definer set search_path = '' as $$
  update public.email_delivery_logs
     set provider_message_id = coalesce(p_message_id, provider_message_id),
         status = p_status,
         error_message = private.scrub(p_error),
         accepted_at = case when p_status = 'accepted' then now() else accepted_at end,
         last_event_at = now()
   where id = p_email_id;
$$;

-- Resend webhook: idempotent status progression (never regresses delivered -> accepted)
create or replace function public.email_apply_webhook(p_event_id text, p_event_type text, p_message_id text,
  p_occurred_at timestamptz, p_error text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_status text; v_rank int; v_cur text; v_cur_rank int;
begin
  insert into public.processed_events (source, event_id, event_type) values ('resend', p_event_id, p_event_type)
  on conflict (source, event_id) do nothing;
  if not found then return jsonb_build_object('duplicate', true); end if;

  v_status := case p_event_type
    when 'email.sent' then 'accepted'
    when 'email.delivered' then 'delivered'
    when 'email.delivery_delayed' then 'delivery_delayed'
    when 'email.bounced' then 'bounced'
    when 'email.complained' then 'complained'
    when 'email.failed' then 'failed'
    when 'email.opened' then 'opened'
    when 'email.clicked' then 'clicked' end;
  if v_status is null then return jsonb_build_object('ignored', true); end if;

  select status into v_cur from public.email_delivery_logs where provider_message_id = p_message_id for update;
  if not found then return jsonb_build_object('unknown_message', true); end if;
  v_rank := case v_status when 'accepted' then 1 when 'delivery_delayed' then 2 when 'delivered' then 3
                          when 'opened' then 4 when 'clicked' then 5 else 9 end;
  v_cur_rank := case v_cur when 'queued' then 0 when 'accepted' then 1 when 'delivery_delayed' then 2 when 'delivered' then 3
                           when 'opened' then 4 when 'clicked' then 5 else 9 end;
  update public.email_delivery_logs
     set status = case when v_rank >= v_cur_rank then v_status else status end,
         delivered_at = case when v_status = 'delivered' then coalesce(p_occurred_at, now()) else delivered_at end,
         error_message = coalesce(private.scrub(p_error), error_message),
         last_event_at = coalesce(p_occurred_at, now())
   where provider_message_id = p_message_id;
  return jsonb_build_object('updated', true, 'status', v_status);
end $$;

revoke execute on function public.email_log_attempt(uuid, uuid, text, text, text, text, integer),
  public.email_log_result(uuid, text, text, text),
  public.email_apply_webhook(text, text, text, timestamptz, text) from public, anon, authenticated;
grant execute on function public.email_log_attempt(uuid, uuid, text, text, text, text, integer),
  public.email_log_result(uuid, text, text, text),
  public.email_apply_webhook(text, text, text, timestamptz, text) to service_role;

-- ---------- Error capture from Edge Functions (replaces the n8n error trigger) ----------
drop function if exists public.automation_log_error(text, text, text, text, text);
create or replace function public.automation_log_error(p_function text, p_execution_id text, p_message text,
  p_context jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.automation_logs (workflow, event_type, entity_type, dedupe_key, status, function_name, metadata)
  values ('workflow_error', 'function.failed', 'edge_function',
          'fn-error:' || left(coalesce(p_function, '?'), 60) || ':' || left(coalesce(p_execution_id, gen_random_uuid()::text), 80),
          'pending', 'handle-automation-errors',
          jsonb_build_object('kind', 'function_error', 'workflow_name', left(coalesce(p_function, ''), 60),
                             'execution_id', left(coalesce(p_execution_id, ''), 80), 'node', '',
                             'message', private.scrub(p_message),
                             'context', coalesce(p_context, '{}'::jsonb) - 'email' - 'to' - 'recipient'))
  on conflict (dedupe_key) where dedupe_key is not null do nothing
  returning id into v_id;
  if v_id is not null then perform private.dispatch_automation(v_id); end if;
  return jsonb_build_object('log_id', v_id);
end $$;
revoke execute on function public.automation_log_error(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.automation_log_error(text, text, text, jsonb) to service_role;

-- Retries exhausted, or an email bounced/failed at the provider -> one alert each (alerts never alert: no loops)
create or replace function public.automation_enqueue_failure_alerts() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer; m integer;
begin
  with src as (
    update public.automation_logs f set metadata = f.metadata || jsonb_build_object('alerted', true)
     where f.status = 'failed' and f.workflow <> 'workflow_error' and (f.metadata->>'alerted') is null
    returning f.id, f.workflow, f.error_message, f.execution_id, f.attempts, f.function_name
  ), ins as (
    insert into public.automation_logs (workflow, event_type, entity_type, entity_id, dedupe_key, status, metadata)
    select 'workflow_error', 'workflow.retries_exhausted', 'automation_log', id, 'wf-alert:' || id, 'pending',
           jsonb_build_object('kind', 'exhausted_retries', 'workflow_name', coalesce(function_name, workflow),
                              'execution_id', coalesce(execution_id, ''), 'node', workflow,
                              'message', private.scrub(error_message), 'attempts', attempts)
      from src
    on conflict (dedupe_key) where dedupe_key is not null do nothing
    returning 1
  )
  select count(*) into n from ins;

  with src as (
    update public.email_delivery_logs e set alerted = true
     where e.status in ('bounced', 'failed', 'complained') and not e.alerted
    returning e.id, e.template, e.status, e.error_message, e.provider_message_id
  ), ins as (
    insert into public.automation_logs (workflow, event_type, entity_type, entity_id, dedupe_key, status, metadata)
    select 'workflow_error', 'email.' || status, 'email_delivery_log', id, 'email-alert:' || id, 'pending',
           jsonb_build_object('kind', 'email_' || status, 'workflow_name', 'resend:' || template,
                              'execution_id', coalesce(provider_message_id, ''), 'node', template,
                              'message', coalesce(private.scrub(error_message), 'Provider reported ' || status))
      from src
    on conflict (dedupe_key) where dedupe_key is not null do nothing
    returning 1
  )
  select count(*) into m from ins;
  return n + m;
end $$;
revoke execute on function public.automation_enqueue_failure_alerts() from public, anon, authenticated;
grant execute on function public.automation_enqueue_failure_alerts() to service_role;

-- Old n8n-specific single-workflow claim is superseded by automation_claim_appointment_email (migration 19)
drop function if exists public.automation_claim(uuid);
