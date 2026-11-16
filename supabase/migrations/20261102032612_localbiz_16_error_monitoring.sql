-- Exported from the Supabase migration history of project Bookease (applied version 20261102032612).
-- Personal data and secret-looking values are redacted; the live database is unaffected.

-- Default alert address (change any time by updating private.settings 'admin_alert_email'; a platform admin's email takes priority)
insert into private.settings (key, value) values ('admin_alert_email', '<redacted-email>') on conflict (key) do nothing;

-- Remove personal data and secrets-looking strings from anything stored for an alert
create or replace function private.scrub(p text) returns text
language sql immutable set search_path = '' as $$
  select left(
    regexp_replace(regexp_replace(coalesce(p, ''), '[^\s@]+@[^\s@]+', '[email]', 'g'), '[A-Za-z0-9_\-\.]{32,}', '[redacted]', 'g'),
    300)
$$;

-- A whole n8n run failed. Idempotent per (workflow, execution): the error trigger can never create two alerts for one failure.
create or replace function public.automation_log_error(p_workflow_id text, p_workflow_name text, p_execution_id text, p_node text, p_message text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.automation_logs (workflow, event_type, entity_type, dedupe_key, status, metadata)
  values ('workflow_error', 'workflow.failed', 'workflow',
          'wf-error:' || left(coalesce(p_workflow_id, '?'), 40) || ':' || left(coalesce(p_execution_id, '?'), 40), 'pending',
          jsonb_build_object('kind', 'n8n_error', 'workflow_name', private.scrub(p_workflow_name),
                             'execution_id', left(coalesce(p_execution_id, ''), 40), 'node', private.scrub(p_node), 'message', private.scrub(p_message)))
  on conflict (dedupe_key) where dedupe_key is not null do nothing
  returning id into v_id;
  return v_id;
end $$;

-- Events that used up all 5 attempts: raise one alert each, mark the original as alerted. Alerts themselves never alert (no loops).
create or replace function public.automation_enqueue_failure_alerts() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  with src as (
    update public.automation_logs f set metadata = f.metadata || jsonb_build_object('alerted', true)
     where f.status = 'failed' and f.workflow <> 'workflow_error' and (f.metadata->>'alerted') is null
    returning f.id, f.workflow, f.error_message, f.n8n_execution_id, f.attempts
  ), ins as (
    insert into public.automation_logs (workflow, event_type, entity_type, entity_id, dedupe_key, status, metadata)
    select 'workflow_error', 'workflow.retries_exhausted', 'automation_log', id, 'wf-alert:' || id, 'pending',
           jsonb_build_object('kind', 'exhausted_retries', 'workflow_name', workflow, 'execution_id', coalesce(n8n_execution_id, ''),
                              'node', '', 'message', private.scrub(error_message), 'attempts', attempts)
      from src
    on conflict (dedupe_key) where dedupe_key is not null do nothing
    returning 1
  )
  select count(*) into n from ins;
  return n;
end $$;

-- Claim an alert and resolve the recipient (platform admins first, then the configured address)
create or replace function public.automation_claim_alert(p_log_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.automation_logs; v_emails text;
begin
  update public.automation_logs
     set attempts = attempts + 1, metadata = metadata || jsonb_build_object('claimed_at', now())
   where id = p_log_id and workflow = 'workflow_error' and status in ('pending','retrying') and attempts < 5
     and (metadata->>'claimed_at' is null or (metadata->>'claimed_at')::timestamptz < now() - interval '2 minutes')
  returning * into l;
  if not found then return null; end if;

  select string_agg(p.email, ',' order by p.email) into v_emails from public.profiles p where p.is_platform_admin and p.email is not null;
  if v_emails is null then select s.value into v_emails from private.settings s where s.key = 'admin_alert_email'; end if;
  if v_emails is null then
    update public.automation_logs set status = 'skipped', error_message = 'No administrator email configured' where id = l.id;
    return jsonb_build_object('skip', true, 'reason', 'No administrator email configured', 'log_id', l.id);
  end if;

  return jsonb_build_object('skip', false, 'log_id', l.id, 'to_emails', v_emails, 'kind', l.metadata->>'kind',
    'workflow_name', l.metadata->>'workflow_name', 'execution_id', l.metadata->>'execution_id', 'node', l.metadata->>'node',
    'message', l.metadata->>'message', 'attempts', l.metadata->>'attempts',
    'raised_at', to_char(l.created_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS') || ' UTC');
end $$;

revoke execute on function public.automation_log_error(text,text,text,text,text), public.automation_enqueue_failure_alerts(), public.automation_claim_alert(uuid) from public, anon, authenticated;
grant  execute on function public.automation_log_error(text,text,text,text,text), public.automation_enqueue_failure_alerts(), public.automation_claim_alert(uuid) to service_role;

