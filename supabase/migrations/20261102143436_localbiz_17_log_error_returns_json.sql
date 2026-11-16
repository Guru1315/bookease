-- Exported from the Supabase migration history of project Bookease (applied version 20261102143436).
-- Personal data and secret-looking values are redacted; the live database is unaffected.

drop function if exists public.automation_log_error(text, text, text, text, text);
create function public.automation_log_error(p_workflow_id text, p_workflow_name text, p_execution_id text, p_node text, p_message text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.automation_logs (workflow, event_type, entity_type, dedupe_key, status, metadata)
  values ('workflow_error', 'workflow.failed', 'workflow',
          'wf-error:' || left(coalesce(p_workflow_id, '?'), 40) || ':' || left(coalesce(p_execution_id, '?'), 40), 'pending',
          jsonb_build_object('kind', 'n8n_error', 'workflow_name', private.scrub(p_workflow_name),
                             'execution_id', left(coalesce(p_execution_id, ''), 40), 'node', private.scrub(p_node), 'message', private.scrub(p_message)))
  on conflict (dedupe_key) where dedupe_key is not null do nothing
  returning id into v_id;
  return jsonb_build_object('log_id', v_id);      -- null when this failure was already logged
end $$;
revoke execute on function public.automation_log_error(text,text,text,text,text) from public, anon, authenticated;
grant  execute on function public.automation_log_error(text,text,text,text,text) to service_role;

