-- Exported from the Supabase migration history of project Bookease (applied version 20261031170553).
-- Personal data and secret-looking values are redacted; the live database is unaffected.

-- Pending-event lookup: add a minimum age so freshly enqueued reminders can be picked up immediately
drop function if exists public.automation_pending(text, integer);
create function public.automation_pending(p_workflow text default 'appointment_confirmation', p_limit integer default 20, p_min_age_seconds integer default 60)
returns table (log_id uuid) language sql security definer set search_path = '' as $$
  select id from public.automation_logs
   where workflow = p_workflow and status in ('pending','retrying') and attempts < 5
     and created_at < now() - make_interval(secs => greatest(p_min_age_seconds, 0))
     and (metadata->>'claimed_at' is null or (metadata->>'claimed_at')::timestamptz < now() - interval '2 minutes')
   order by created_at limit least(p_limit, 50);
$$;

-- Enqueue due reminders. Idempotent: the key includes appointment id, hours-before and the start time,
-- so re-runs never duplicate and a rescheduled appointment gets fresh reminders.
create or replace function public.automation_enqueue_reminders() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  with due as (
    select ap.id as appt_id, ap.business_id, ap.starts_at, h.hrs
    from public.appointments ap
    join public.notification_preferences np on np.business_id = ap.business_id and np.send_reminders
    join public.businesses b on b.id = ap.business_id and b.is_active
    cross join lateral unnest(np.reminder_hours) as h(hrs)
    where ap.status = 'confirmed'
      and h.hrs between 1 and 168
      and now() >= ap.starts_at - make_interval(hours => h.hrs)
      and now() <  least(ap.starts_at - interval '5 minutes', ap.starts_at - make_interval(hours => h.hrs) + interval '1 hour')
      and ap.created_at <= ap.starts_at - make_interval(hours => h.hrs)      -- not booked inside the window
  ), ins as (
    insert into public.automation_logs (business_id, workflow, event_type, entity_type, entity_id, dedupe_key, status, metadata)
    select business_id, 'appointment_reminder', 'appointment.reminder', 'appointment', appt_id,
           'appt-remind:' || appt_id || ':' || hrs || ':' || extract(epoch from starts_at)::bigint,
           'pending', jsonb_build_object('hours_before', hrs)
    from due
    on conflict (dedupe_key) where dedupe_key is not null do nothing
    returning 1
  )
  select count(*) into n from ins;
  return n;
end $$;

-- Claim a reminder and return authoritative details (re-validates everything at send time)
create or replace function public.automation_claim_reminder(p_log_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.automation_logs; a record; v_reason text; v_epoch bigint; v_hrs int;
begin
  update public.automation_logs
     set attempts = attempts + 1, metadata = metadata || jsonb_build_object('claimed_at', now())
   where id = p_log_id and workflow = 'appointment_reminder' and status in ('pending','retrying') and attempts < 5
     and (metadata->>'claimed_at' is null or (metadata->>'claimed_at')::timestamptz < now() - interval '2 minutes')
  returning * into l;
  if not found then return null; end if;

  v_hrs := (l.metadata->>'hours_before')::int;
  v_epoch := split_part(l.dedupe_key, ':', 4)::bigint;

  select ap.id as appt_id, ap.status as appt_status, ap.starts_at, c.full_name, c.email, s.name as svc, s.duration_minutes,
         m.display_name, b.name as bname, b.timezone, b.contact_email, b.phone as bphone, b.address, np.send_reminders
    into a
    from public.appointments ap
    join public.customers c on c.id = ap.customer_id
    join public.services s on s.id = ap.service_id
    join public.business_members m on m.id = ap.staff_member_id
    join public.businesses b on b.id = ap.business_id
    left join public.notification_preferences np on np.business_id = ap.business_id
   where ap.id = l.entity_id;

  v_reason := case when not found then 'Appointment not found'
                   when a.appt_status <> 'confirmed' then 'Appointment is ' || a.appt_status
                   when extract(epoch from a.starts_at)::bigint <> v_epoch then 'Appointment was rescheduled'
                   when a.starts_at <= now() then 'Appointment already started'
                   when not coalesce(a.send_reminders, false) then 'Reminders are turned off'
                   when a.email is null then 'Customer has no email address' end;
  if v_reason is not null then
    update public.automation_logs set status = 'skipped', error_message = v_reason where id = l.id;
    return jsonb_build_object('skip', true, 'reason', v_reason, 'log_id', l.id);
  end if;

  return jsonb_build_object(
    'skip', false, 'log_id', l.id, 'attempt', l.attempts, 'hours_before', v_hrs,
    'when_text', case when v_hrs = 1 then 'in about 1 hour' else 'in about ' || v_hrs || ' hours' end,
    'to_email', a.email, 'customer_name', a.full_name,
    'business', jsonb_build_object('name', a.bname, 'email', a.contact_email, 'phone', a.bphone, 'address', a.address, 'timezone', a.timezone),
    'appointment', jsonb_build_object(
      'id', a.appt_id, 'service', a.svc, 'duration_minutes', a.duration_minutes, 'staff', a.display_name,
      'date_local', to_char(a.starts_at at time zone a.timezone, 'FMDay, FMDD FMMonth YYYY'),
      'time_local', to_char(a.starts_at at time zone a.timezone, 'FMHH12:MI AM')));
end $$;

revoke execute on function public.automation_pending(text,integer,integer), public.automation_enqueue_reminders(), public.automation_claim_reminder(uuid) from public, anon, authenticated;
grant  execute on function public.automation_pending(text,integer,integer), public.automation_enqueue_reminders(), public.automation_claim_reminder(uuid) to service_role;

