-- Exported from the Supabase migration history of project Bookease (applied version 20261029025928).
-- Personal data and secret-looking values are redacted; the live database is unaffected.

-- Let the signed-in customer's own booking/cancel pass the appointment guard.
-- (Direct table writes by customers are still blocked by RLS; only the RPCs below use this path.)
create or replace function private.appointment_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare svc record; mem_active boolean;
begin
  if (select auth.uid()) is not null
     and not (private.is_owner(new.business_id)
              or new.staff_member_id = private.my_member_id(new.business_id)
              or (tg_op = 'UPDATE' and old.staff_member_id = private.my_member_id(old.business_id))
              or private.is_my_customer(new.customer_id)) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and old.status in ('cancelled','completed','no_show') and new.status is distinct from old.status then
    raise exception 'Appointment is % and cannot change status', old.status using errcode = '22023';
  end if;
  if tg_op = 'INSERT' or new.service_id is distinct from old.service_id or new.starts_at is distinct from old.starts_at then
    select s.duration_minutes, s.price_minor, s.is_active into svc
      from public.services s where s.id = new.service_id and s.business_id = new.business_id;
    if not found then raise exception 'Service not found for this business' using errcode = '23503'; end if;
    if tg_op = 'INSERT' and not svc.is_active then raise exception 'Service is not active' using errcode = '22023'; end if;
    new.ends_at := new.starts_at + make_interval(mins => svc.duration_minutes);
    if tg_op = 'INSERT' then new.price_minor_snapshot := svc.price_minor; end if;
  end if;
  if tg_op = 'INSERT' or new.staff_member_id is distinct from old.staff_member_id then
    select m.is_active into mem_active from public.business_members m
      where m.id = new.staff_member_id and m.business_id = new.business_id;
    if mem_active is distinct from true then raise exception 'Staff member unavailable' using errcode = '22023'; end if;
  end if;
  return new;
end $$;

-- ===== Available slots (public: powers the booking page) =====
-- Business hours are the outer limit. A member with no personal availability rows follows business hours.
-- Day of week: 0 = Sunday. Slots start on a 15-minute grid in the BUSINESS timezone.
create or replace function public.get_available_slots(
  p_business_id uuid, p_service_id uuid, p_date date, p_staff_member_id uuid default null)
returns table (o_staff_id uuid, slot_start timestamptz, slot_end timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare v_tz text; v_notice int; v_dur int; v_dow int; v_today date;
begin
  select b.timezone, b.min_notice_hours into v_tz, v_notice
    from public.businesses b where b.id = p_business_id and b.is_active;
  if not found then return; end if;
  select s.duration_minutes into v_dur
    from public.services s where s.id = p_service_id and s.business_id = p_business_id and s.is_active;
  if not found then return; end if;
  v_today := (now() at time zone v_tz)::date;
  if p_date < v_today or p_date > v_today + 90 then return; end if;
  v_dow := extract(dow from p_date)::int;

  return query
  with hrs as (
    select h.open_time, h.close_time from public.business_hours h
    where h.business_id = p_business_id and h.day_of_week = v_dow and not h.is_closed
  ), wins as (
    select m.id as mid,
           greatest(coalesce(a.start_time, hrs.open_time), hrs.open_time) as ws,
           least(coalesce(a.end_time, hrs.close_time), hrs.close_time) as we
    from public.business_members m
    cross join hrs
    left join public.staff_availability a on a.member_id = m.id and a.day_of_week = v_dow
    where m.business_id = p_business_id and m.is_active
      and (p_staff_member_id is null or m.id = p_staff_member_id)
      and (a.id is not null or not exists (select 1 from public.staff_availability a2 where a2.member_id = m.id))
  ), cand as (
    select w.mid, (g.ts at time zone v_tz) as s
    from wins w
    cross join lateral generate_series(p_date + w.ws, p_date + w.we - make_interval(mins => v_dur), interval '15 minutes') as g(ts)
    where w.we > w.ws
  )
  select c.mid, c.s, c.s + make_interval(mins => v_dur)
  from cand c
  where c.s >= now() + make_interval(hours => v_notice)
    and not exists (
      select 1 from public.appointments ap
      where ap.staff_member_id = c.mid
        and ap.status in ('pending','confirmed','reschedule_requested')
        and tstzrange(ap.starts_at, ap.ends_at, '[)') && tstzrange(c.s, c.s + make_interval(mins => v_dur), '[)'))
  order by c.s, c.mid;
end $$;

-- ===== Book (customer must be signed in; idempotent; race-safe via exclusion constraint) =====
create or replace function public.book_appointment(
  p_business_id uuid, p_service_id uuid, p_starts_at timestamptz,
  p_staff_member_id uuid default null, p_idempotency_key text default null, p_notes text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); v_tz text; v_staff uuid; v_cust uuid; v_appt uuid;
        v_name text; v_email text; v_active int;
begin
  if uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if p_idempotency_key is not null and char_length(p_idempotency_key) > 100 then
    raise exception 'Invalid idempotency key' using errcode = '22023'; end if;

  -- Replay of the same request returns the same appointment
  if p_idempotency_key is not null then
    select a.id into v_appt from public.appointments a
      where a.business_id = p_business_id and a.idempotency_key = p_idempotency_key and a.created_by = uid;
    if found then return v_appt; end if;
  end if;

  select b.timezone into v_tz from public.businesses b where b.id = p_business_id and b.is_active;
  if not found then raise exception 'BUSINESS_NOT_FOUND' using errcode = 'P0002'; end if;

  -- Slot must be genuinely available
  select s.o_staff_id into v_staff
    from public.get_available_slots(p_business_id, p_service_id, (p_starts_at at time zone v_tz)::date, p_staff_member_id) s
    where s.slot_start = p_starts_at order by s.o_staff_id limit 1;
  if v_staff is null then raise exception 'SLOT_UNAVAILABLE' using errcode = '22023'; end if;

  -- Customer record for this business: own record, else link a matching staff-created one, else create
  select c.id into v_cust from public.customers c where c.business_id = p_business_id and c.user_id = uid;
  if v_cust is null then
    select p.full_name, p.email into v_name, v_email from public.profiles p where p.id = uid;
    if v_email is not null then
      update public.customers c set user_id = uid
        where c.business_id = p_business_id and c.user_id is null and lower(c.email) = lower(v_email)
        returning c.id into v_cust;
    end if;
    if v_cust is null then
      insert into public.customers (business_id, user_id, full_name, email)
        values (p_business_id, uid, coalesce(nullif(v_name, ''), split_part(coalesce(v_email, 'Customer'), '@', 1)), v_email)
        returning id into v_cust;
    end if;
  end if;

  select count(*) into v_active from public.appointments a
    where a.customer_id = v_cust and a.status in ('pending','confirmed','reschedule_requested') and a.starts_at > now();
  if v_active >= 5 then raise exception 'BOOKING_LIMIT' using errcode = '22023'; end if;

  begin
    insert into public.appointments (business_id, customer_id, service_id, staff_member_id, starts_at, ends_at,
                                     status, price_minor_snapshot, notes, idempotency_key, created_by)
      values (p_business_id, v_cust, p_service_id, v_staff, p_starts_at, p_starts_at, 'confirmed', 0,
              left(p_notes, 500), p_idempotency_key, uid)
      returning id into v_appt;
  exception
    when exclusion_violation then raise exception 'SLOT_UNAVAILABLE' using errcode = '23P01';
    when unique_violation then
      select a.id into v_appt from public.appointments a
        where a.business_id = p_business_id and a.idempotency_key = p_idempotency_key and a.created_by = uid;
      if v_appt is null then raise; end if;
  end;
  return v_appt;
end $$;

-- ===== Cancel (customer within policy window; owner/assigned staff any time) =====
create or replace function public.cancel_appointment(p_appointment_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); a record; v_window int; v_is_staff boolean;
begin
  if uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select ap.* into a from public.appointments ap where ap.id = p_appointment_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  v_is_staff := private.is_owner(a.business_id) or a.staff_member_id = private.my_member_id(a.business_id);
  if not (v_is_staff or private.is_my_customer(a.customer_id)) then
    raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if a.status not in ('pending','confirmed','reschedule_requested') then
    raise exception 'NOT_CANCELLABLE' using errcode = '22023'; end if;
  if not v_is_staff then
    select b.cancellation_window_hours into v_window from public.businesses b where b.id = a.business_id;
    if a.starts_at - now() < make_interval(hours => v_window) then
      raise exception 'CANCELLATION_WINDOW' using errcode = '22023'; end if;
  end if;
  update public.appointments set status = 'cancelled', cancel_reason = left(p_reason, 300) where id = p_appointment_id;
end $$;

-- ===== Customer asks to reschedule (staff then moves it and confirms) =====
create or replace function public.request_reschedule(p_appointment_id uuid, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); a record; v_window int;
begin
  if uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select ap.* into a from public.appointments ap where ap.id = p_appointment_id;
  if not found or not private.is_my_customer(a.customer_id) then
    raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if a.status not in ('pending','confirmed') then raise exception 'NOT_RESCHEDULABLE' using errcode = '22023'; end if;
  select b.cancellation_window_hours into v_window from public.businesses b where b.id = a.business_id;
  if a.starts_at - now() < make_interval(hours => v_window) then
    raise exception 'RESCHEDULE_WINDOW' using errcode = '22023'; end if;
  update public.appointments set status = 'reschedule_requested',
    notes = left(coalesce(notes || E'\n', '') || 'Reschedule requested: ' || coalesce(p_note, ''), 1000)
    where id = p_appointment_id;
end $$;

revoke execute on function public.get_available_slots(uuid,uuid,date,uuid) from public;
grant  execute on function public.get_available_slots(uuid,uuid,date,uuid) to anon, authenticated;
revoke execute on function public.book_appointment(uuid,uuid,timestamptz,uuid,text,text) from public, anon;
grant  execute on function public.book_appointment(uuid,uuid,timestamptz,uuid,text,text) to authenticated;
revoke execute on function public.cancel_appointment(uuid,text) from public, anon;
grant  execute on function public.cancel_appointment(uuid,text) to authenticated;
revoke execute on function public.request_reschedule(uuid,text) from public, anon;
grant  execute on function public.request_reschedule(uuid,text) to authenticated;

