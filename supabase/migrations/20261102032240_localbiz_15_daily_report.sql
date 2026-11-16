-- Exported from the Supabase migration history of project Bookease (applied version 20261102032240).
-- Personal data and secret-looking values are redacted; the live database is unaffected.

-- Queue one report per business per LOCAL day, inside the 3 hours after the configured report time
create or replace function public.automation_enqueue_daily_reports() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  with due as (
    select b.id as business_id, (now() at time zone b.timezone)::date as d
      from public.businesses b
      join public.notification_preferences np on np.business_id = b.id and np.daily_report
     where b.is_active
       and extract(epoch from (now() at time zone b.timezone)::time) >= extract(epoch from np.daily_report_time)
       and extract(epoch from (now() at time zone b.timezone)::time) <  extract(epoch from np.daily_report_time) + 10800
  ), ins as (
    insert into public.automation_logs (business_id, workflow, event_type, entity_type, entity_id, dedupe_key, status, metadata)
    select business_id, 'daily_report', 'report.daily', 'business', business_id,
           'daily-report:' || business_id || ':' || d, 'pending', jsonb_build_object('report_date', d)
      from due
    on conflict (dedupe_key) where dedupe_key is not null do nothing
    returning 1
  )
  select count(*) into n from ins;
  return n;
end $$;

-- Claim: lease the event and compute THIS business's metrics for its local report date
create or replace function public.automation_claim_daily_report(p_log_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.automation_logs; b record; v_date date; v_emails text; v_cur text; v_reason text;
  v_sched int; v_done int; v_canc int; v_noshow int; v_remain int; v_booked int; v_canc_made int; v_comp_made int;
  v_collected bigint; v_pay_n int; v_out bigint; v_out_n int; v_over bigint; v_over_n int;
begin
  update public.automation_logs
     set attempts = attempts + 1, metadata = metadata || jsonb_build_object('claimed_at', now())
   where id = p_log_id and workflow = 'daily_report' and status in ('pending','retrying') and attempts < 5
     and (metadata->>'claimed_at' is null or (metadata->>'claimed_at')::timestamptz < now() - interval '2 minutes')
  returning * into l;
  if not found then return null; end if;
  v_date := (l.metadata->>'report_date')::date;

  select bz.id as bid, bz.name as bname, bz.timezone, bz.currency, np.daily_report
    into b from public.businesses bz
    left join public.notification_preferences np on np.business_id = bz.id
   where bz.id = l.entity_id;

  select string_agg(p.email, ',' order by p.email) into v_emails
    from public.business_members m join public.profiles p on p.id = m.user_id
   where m.business_id = l.entity_id and m.role = 'owner' and m.is_active and p.email is not null;

  v_reason := case when not found then 'Business not found'
                   when not coalesce(b.daily_report, false) then 'Daily report is turned off'
                   when v_emails is null then 'No owner email address' end;
  if v_reason is not null then
    update public.automation_logs set status = 'skipped', error_message = v_reason where id = l.id;
    return jsonb_build_object('skip', true, 'reason', v_reason, 'log_id', l.id);
  end if;
  v_cur := b.currency;

  select count(*), count(*) filter (where status = 'completed'), count(*) filter (where status = 'cancelled'),
         count(*) filter (where status = 'no_show'), count(*) filter (where status in ('pending','confirmed','reschedule_requested'))
    into v_sched, v_done, v_canc, v_noshow, v_remain
    from public.appointments where business_id = b.bid and (starts_at at time zone b.timezone)::date = v_date;
  select count(*) into v_booked from public.appointments where business_id = b.bid and (created_at at time zone b.timezone)::date = v_date;
  select count(*) filter (where to_status = 'cancelled'), count(*) filter (where to_status = 'completed')
    into v_canc_made, v_comp_made
    from public.appointment_status_history where business_id = b.bid and (changed_at at time zone b.timezone)::date = v_date;
  select coalesce(sum(amount_minor), 0), count(*) into v_collected, v_pay_n
    from public.payments where business_id = b.bid and not is_void and (paid_at at time zone b.timezone)::date = v_date;
  select coalesce(sum(total_minor - amount_paid_minor), 0), count(*),
         coalesce(sum(total_minor - amount_paid_minor) filter (where status = 'overdue' or (status = 'partially_paid' and due_date < v_date)), 0),
         count(*) filter (where status = 'overdue' or (status = 'partially_paid' and due_date < v_date))
    into v_out, v_out_n, v_over, v_over_n
    from public.invoices where business_id = b.bid and status in ('issued','partially_paid','overdue');

  return jsonb_build_object(
    'skip', false, 'log_id', l.id, 'attempt', l.attempts, 'to_emails', v_emails, 'business_name', b.bname,
    'report_date', to_char(v_date, 'FMDay, FMDD FMMonth YYYY'), 'timezone', b.timezone,
    'appointments', jsonb_build_object('scheduled', v_sched, 'completed', v_done, 'cancelled', v_canc, 'no_show', v_noshow, 'remaining', v_remain),
    'activity', jsonb_build_object('bookings_made', v_booked, 'cancellations_made', v_canc_made, 'completions_marked', v_comp_made),
    'money', jsonb_build_object(
      'collected', v_cur || ' ' || to_char(v_collected / 100.0, 'FM999,999,990.00'), 'payments', v_pay_n,
      'outstanding', v_cur || ' ' || to_char(v_out / 100.0, 'FM999,999,990.00'), 'outstanding_invoices', v_out_n,
      'overdue', v_cur || ' ' || to_char(v_over / 100.0, 'FM999,999,990.00'), 'overdue_invoices', v_over_n));
end $$;

revoke execute on function public.automation_enqueue_daily_reports(), public.automation_claim_daily_report(uuid) from public, anon, authenticated;
grant  execute on function public.automation_enqueue_daily_reports(), public.automation_claim_daily_report(uuid) to service_role;

