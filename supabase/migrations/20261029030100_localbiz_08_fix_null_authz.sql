-- Exported from the Supabase migration history of project Bookease (applied version 20261029030100).
-- Personal data and secret-looking values are redacted; the live database is unaffected.

-- NULL-safe authorization: "x = my_member_id()" is NULL (not false) for non-members, and NOT NULL is NULL.
create or replace function private.appointment_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare svc record; mem_active boolean; allowed boolean;
begin
  if (select auth.uid()) is not null then
    allowed := private.is_owner(new.business_id)
            or coalesce(new.staff_member_id = private.my_member_id(new.business_id), false)
            or (tg_op = 'UPDATE' and coalesce(old.staff_member_id = private.my_member_id(old.business_id), false))
            or private.is_my_customer(new.customer_id);
    if not coalesce(allowed, false) then
      raise exception 'Forbidden' using errcode = '42501';
    end if;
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

create or replace function public.cancel_appointment(p_appointment_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); a record; v_window int; v_is_staff boolean; v_is_customer boolean;
begin
  if uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select ap.* into a from public.appointments ap where ap.id = p_appointment_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  v_is_staff := private.is_owner(a.business_id)
             or coalesce(a.staff_member_id = private.my_member_id(a.business_id), false);
  v_is_customer := private.is_my_customer(a.customer_id);
  if not (v_is_staff or v_is_customer) then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if a.status not in ('pending','confirmed','reschedule_requested') then
    raise exception 'NOT_CANCELLABLE' using errcode = '22023'; end if;
  if not v_is_staff then
    select b.cancellation_window_hours into v_window from public.businesses b where b.id = a.business_id;
    if a.starts_at - now() < make_interval(hours => v_window) then
      raise exception 'CANCELLATION_WINDOW' using errcode = '22023'; end if;
  end if;
  update public.appointments set status = 'cancelled', cancel_reason = left(p_reason, 300) where id = p_appointment_id;
end $$;

