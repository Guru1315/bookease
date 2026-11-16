-- LocalBiz Cloud · 22 · A failed administrator-alert email must never raise another alert (no loops)
create or replace function public.automation_enqueue_failure_alerts() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer; m integer;
begin
  with src as (
    update public.automation_logs f set metadata = f.metadata || jsonb_build_object('alerted', true)
     where f.status = 'failed' and f.workflow <> 'workflow_error' and (f.metadata->>'alerted') is null
    returning f.id, f.workflow, f.error_message, f.execution_id, f.attempts, f.function_name
  ), ins as (
    insert into public.automation_logs (workflow, event_type, entity_type, entity_id, dedupe_key, status, function_name, metadata)
    select 'workflow_error', 'workflow.retries_exhausted', 'automation_log', id, 'wf-alert:' || id, 'pending',
           'handle-automation-errors',
           jsonb_build_object('kind', 'exhausted_retries', 'workflow_name', coalesce(function_name, workflow),
                              'execution_id', coalesce(execution_id, ''), 'node', workflow,
                              'message', private.scrub(error_message), 'attempts', attempts)
      from src
    on conflict (dedupe_key) where dedupe_key is not null do nothing
    returning 1
  )
  select count(*) into n from ins;

  update public.email_delivery_logs set alerted = true where template = 'admin_alert' and not alerted;

  with src as (
    update public.email_delivery_logs e set alerted = true
     where e.status in ('bounced', 'failed', 'complained') and not e.alerted and e.template <> 'admin_alert'
       -- a send-time failure is already covered by the automation retry/exhaustion path
       and (e.provider_message_id is not null)
    returning e.id, e.template, e.status, e.error_message, e.provider_message_id
  ), ins as (
    insert into public.automation_logs (workflow, event_type, entity_type, entity_id, dedupe_key, status, function_name, metadata)
    select 'workflow_error', 'email.' || status, 'email_delivery_log', id, 'email-alert:' || id, 'pending',
           'handle-automation-errors',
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
