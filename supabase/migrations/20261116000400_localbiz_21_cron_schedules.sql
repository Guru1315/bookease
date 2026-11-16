-- =====================================================================
-- LocalBiz Cloud · 21 · Supabase Cron (pg_cron) schedules
-- Each job is recorded in public.automation_jobs. A job failure raises an admin alert.
-- Time-of-day logic is evaluated per business in its own timezone inside the enqueue functions.
-- =====================================================================

-- Kick the Edge Function only if work is actually waiting
create or replace function private.sweep_if_pending(p_function text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.automation_logs
              where function_name = p_function and status in ('pending', 'retrying') and attempts < 5
                and (next_attempt_at is null or next_attempt_at <= now())) then
    perform private.dispatch_sweep(p_function);
    return true;
  end if;
  return false;
end $$;

-- Outbox sweeper: re-dispatches events whose original pg_net call never arrived or that are due for retry
create or replace function private.sweep_outbox() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare fn text; v jsonb := '[]'::jsonb;
begin
  for fn in select distinct function_name from public.automation_logs
             where status in ('pending', 'retrying') and attempts < 5 and function_name is not null
               and created_at < now() - interval '1 minute'
               and (next_attempt_at is null or next_attempt_at <= now())
               and (metadata->>'claimed_at' is null or (metadata->>'claimed_at')::timestamptz < now() - interval '2 minutes')
  loop
    perform private.dispatch_sweep(fn);
    v := v || to_jsonb(fn);
  end loop;
  return jsonb_build_object('dispatched', v);
end $$;

-- Retention: keep successful/skipped runs 90 days, failures 180 days, job runs & webhook ids 30 days
create or replace function private.cleanup_automation() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a int; b int; c int; d int; e int;
begin
  delete from public.automation_logs where status in ('success', 'skipped') and created_at < now() - interval '90 days';
  get diagnostics a = row_count;
  delete from public.automation_logs where status = 'failed' and created_at < now() - interval '180 days';
  get diagnostics b = row_count;
  delete from public.automation_jobs where started_at < now() - interval '30 days';
  get diagnostics c = row_count;
  delete from public.processed_events where processed_at < now() - interval '30 days';
  get diagnostics d = row_count;
  delete from private.rate_limits where window_start < now() - interval '2 days';
  get diagnostics e = row_count;
  -- runs stuck in 'running' (e.g. statement timeout) are closed as failed
  update public.automation_jobs set status = 'failed', error_message = 'Run did not finish', finished_at = now()
   where status = 'running' and started_at < now() - interval '1 hour';
  return jsonb_build_object('logs_deleted', a + b, 'jobs_deleted', c, 'events_deleted', d, 'rate_rows_deleted', e);
end $$;

create or replace function private.run_job(p_job text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_res jsonb; t0 timestamptz := clock_timestamp(); v_err text;
begin
  insert into public.automation_jobs (job_name) values (p_job) returning id into v_id;
  begin
    case p_job
      when 'appointment-reminders' then
        v_res := jsonb_build_object('queued', public.automation_enqueue_reminders(),
                                    'dispatched', private.sweep_if_pending('send-appointment-reminder'));
      when 'overdue-invoices' then
        v_res := public.automation_enqueue_overdue()
              || jsonb_build_object('dispatched', private.sweep_if_pending('send-overdue-payment-reminder'));
      when 'daily-reports' then
        v_res := jsonb_build_object('queued', public.automation_enqueue_daily_reports(),
                                    'dispatched', private.sweep_if_pending('send-daily-business-report'));
      when 'failure-monitor' then
        v_res := jsonb_build_object('alerts', public.automation_enqueue_failure_alerts(),
                                    'dispatched', private.sweep_if_pending('handle-automation-errors'));
      when 'outbox-sweeper' then
        v_res := private.sweep_outbox();
      when 'automation-cleanup' then
        v_res := private.cleanup_automation();
      else
        raise exception 'Unknown job %', p_job;
    end case;
    update public.automation_jobs set status = 'success', result = coalesce(v_res, '{}'::jsonb), finished_at = clock_timestamp(),
           duration_ms = (extract(epoch from clock_timestamp() - t0) * 1000)::int
     where id = v_id;
  exception when others then
    v_err := private.scrub(sqlerrm);
    update public.automation_jobs set status = 'failed', error_message = v_err, finished_at = clock_timestamp(),
           duration_ms = (extract(epoch from clock_timestamp() - t0) * 1000)::int
     where id = v_id;
    perform private.enqueue_automation(null, 'workflow_error', 'cron.failed', 'cron_job', v_id, 'cron-error:' || v_id, true, null,
      jsonb_build_object('kind', 'cron_failure', 'workflow_name', 'pg_cron:' || p_job, 'execution_id', v_id::text,
                         'node', p_job, 'message', v_err));
  end;
end $$;
revoke execute on function private.run_job(text), private.sweep_outbox(), private.cleanup_automation(),
  private.sweep_if_pending(text) from public, anon, authenticated;

-- Manual trigger for administrators (e.g. demo / testing "run reminders now")
create or replace function public.admin_run_job(p_job text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  perform private.rate_limit('admin-job:' || (select auth.uid()), 30, 3600);
  perform private.run_job(p_job);
end $$;
revoke execute on function public.admin_run_job(text) from public, anon;
grant execute on function public.admin_run_job(text) to authenticated;

-- ---------- Schedules (idempotent re-registration) ----------
do $$
declare j text;
begin
  foreach j in array array['localbiz-appointment-reminders', 'localbiz-overdue-invoices', 'localbiz-daily-reports',
                           'localbiz-automation-cleanup', 'localbiz-failure-monitor', 'localbiz-outbox-sweeper'] loop
    if exists (select 1 from cron.job where jobname = j) then perform cron.unschedule(j); end if;
  end loop;
end $$;

-- 1. Appointment reminders: every 15 minutes (24h and 1h windows, per notification preferences)
select cron.schedule('localbiz-appointment-reminders', '*/15 * * * *', $$select private.run_job('appointment-reminders')$$);
-- 2. Overdue invoice check: evaluated hourly, but each invoice is handled at most once per business-local day,
--    only between 09:00 and 15:00 business-local time (so it is "daily" in every timezone)
select cron.schedule('localbiz-overdue-invoices', '5 * * * *', $$select private.run_job('overdue-invoices')$$);
-- 3. Daily business reports: checked every 15 minutes against each business's configured local report time
select cron.schedule('localbiz-daily-reports', '*/15 * * * *', $$select private.run_job('daily-reports')$$);
-- 4. Automation cleanup: daily at 03:30 UTC
select cron.schedule('localbiz-automation-cleanup', '30 3 * * *', $$select private.run_job('automation-cleanup')$$);
-- 5. Failed task monitoring: every 10 minutes
select cron.schedule('localbiz-failure-monitor', '*/10 * * * *', $$select private.run_job('failure-monitor')$$);
-- 6. Outbox sweeper (safety net for missed dispatches and backoff retries): every 5 minutes
select cron.schedule('localbiz-outbox-sweeper', '*/5 * * * *', $$select private.run_job('outbox-sweeper')$$);

-- pg_cron's own run history is pruned too (keeps the cron schema small on the free tier)
do $$
begin
  if exists (select 1 from cron.job where jobname = 'localbiz-cron-history-prune') then
    perform cron.unschedule('localbiz-cron-history-prune');
  end if;
end $$;
select cron.schedule('localbiz-cron-history-prune', '0 4 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
