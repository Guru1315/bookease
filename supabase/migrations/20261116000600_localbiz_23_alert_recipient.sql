-- LocalBiz Cloud · 23 · The configured alert address takes priority over platform-admin profile emails
-- (lets alerts go to the Resend account owner's inbox while the sending domain is unverified)
-- The alert address itself is personal data and is NOT committed. Set it once in the SQL editor:
--   update private.settings set value = '<your Resend account email>' where key = 'admin_alert_email';

create or replace function public.automation_claim_alert(p_log_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.automation_logs; v_emails text[];
begin
  l := private.lease_log(p_log_id, array['workflow_error']);
  if l.id is null then return null; end if;
  select string_to_array(s.value, ',') into v_emails from private.settings s where s.key = 'admin_alert_email' and s.value <> '';
  if v_emails is null then
    select array_agg(p.email order by p.email) into v_emails from public.profiles p where p.is_platform_admin and p.email is not null;
  end if;
  if v_emails is null then return private.skip_log(l.id, 'No administrator email configured'); end if;
  return jsonb_build_object('skip', false, 'log_id', l.id, 'attempt', l.attempts, 'to_emails', to_jsonb(v_emails),
    'kind', l.metadata->>'kind', 'source', l.metadata->>'workflow_name', 'execution_id', l.metadata->>'execution_id',
    'node', l.metadata->>'node', 'message', l.metadata->>'message', 'attempts', l.metadata->>'attempts',
    'event_type', l.event_type, 'raised_at', l.created_at);
end $$;
revoke execute on function public.automation_claim_alert(uuid) from public, anon, authenticated;
grant execute on function public.automation_claim_alert(uuid) to service_role;
