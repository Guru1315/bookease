-- LocalBiz 24: platform approver
-- One designated platform user (profiles.is_approver) is the only person who can:
--   * accept (confirm) appointments, in every business
--   * add new services, in every business
-- New bookings therefore start as 'pending' and the "booking confirmed" email is sent on acceptance.
-- is_approver has no column grant, so users cannot set it on themselves; it is set by an operator with SQL.

alter table public.profiles add column if not exists is_approver boolean not null default false;

create or replace function private.is_approver() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_approver from public.profiles p where p.id = (select auth.uid())), false);
$$;
revoke execute on function private.is_approver() from public;
grant execute on function private.is_approver() to anon, authenticated;

-- ---------- Appointment guard: only the approver may confirm ----------
create or replace function private.appointment_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare svc record; mem_active boolean; allowed boolean; v_uid uuid := (select auth.uid());
begin
  if v_uid is not null then
    allowed := private.is_owner(new.business_id)
            or coalesce(new.staff_member_id = private.my_member_id(new.business_id), false)
            or (tg_op = 'UPDATE' and coalesce(old.staff_member_id = private.my_member_id(old.business_id), false))
            or private.is_my_customer(new.customer_id)
            or private.is_approver();
    if not coalesce(allowed, false) then
      raise exception 'Forbidden' using errcode = '42501';
    end if;
    -- Acceptance is reserved for the approver. Bookings made by anyone else wait as 'pending'.
    if new.status = 'confirmed' and not private.is_approver() then
      if tg_op = 'INSERT' then
        new.status := 'pending';
      elsif old.status is distinct from 'confirmed' then
        raise exception 'ONLY_APPROVER_CAN_CONFIRM' using errcode = '42501';
      end if;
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

-- ---------- Status changes: 'confirmed' is approver-only and works across businesses ----------
create or replace function public.set_appointment_status(p_appointment_id uuid, p_status public.appointment_status,
  p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select ap.* into a from public.appointments ap where ap.id = p_appointment_id;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if p_status = 'confirmed' then
    if not private.is_approver() then raise exception 'ONLY_APPROVER_CAN_CONFIRM' using errcode = '42501'; end if;
    if a.status not in ('pending', 'reschedule_requested') then raise exception 'INVALID_TRANSITION' using errcode = '22023'; end if;
    update public.appointments set status = 'confirmed' where id = p_appointment_id;
    return;
  end if;
  if not (private.is_owner(a.business_id)
          or a.staff_member_id is not distinct from private.my_member_id(a.business_id)) then
    raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if p_status = 'cancelled' then perform public.cancel_appointment(p_appointment_id, p_reason); return; end if;
  if p_status not in ('completed', 'no_show') then raise exception 'INVALID_STATUS' using errcode = '22023'; end if;
  if a.status not in ('pending', 'confirmed', 'reschedule_requested') then
    raise exception 'INVALID_TRANSITION' using errcode = '22023'; end if;
  if a.starts_at > now() + interval '12 hours' then
    raise exception 'NOT_STARTED_YET' using errcode = '22023'; end if;
  update public.appointments set status = p_status, cancel_reason = coalesce(left(p_reason, 300), cancel_reason)
   where id = p_appointment_id;
end $$;

-- ---------- Reschedule by owner/staff: keep 'confirmed' only if it already was ----------
create or replace function public.reschedule_appointment(p_appointment_id uuid, p_new_starts_at timestamptz,
  p_staff_member_id uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare a record; v_tz text; v_dur int; v_local timestamp; h record;
begin
  select ap.* into a from public.appointments ap where ap.id = p_appointment_id;
  if not found or not (private.is_owner(a.business_id)
                       or a.staff_member_id is not distinct from private.my_member_id(a.business_id)) then
    raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if a.status not in ('pending', 'confirmed', 'reschedule_requested') then
    raise exception 'NOT_RESCHEDULABLE' using errcode = '22023'; end if;
  if p_new_starts_at <= now() then raise exception 'INVALID_TIME' using errcode = '22023'; end if;
  if p_staff_member_id is not null and p_staff_member_id <> a.staff_member_id and not private.is_owner(a.business_id) then
    raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select b.timezone into v_tz from public.businesses b where b.id = a.business_id;
  select s.duration_minutes into v_dur from public.services s where s.id = a.service_id;
  v_local := p_new_starts_at at time zone v_tz;
  select * into h from public.business_hours where business_id = a.business_id and day_of_week = extract(dow from v_local)::int;
  if not found or h.is_closed or v_local::time < h.open_time or (v_local + make_interval(mins => v_dur))::time > h.close_time then
    raise exception 'OUTSIDE_BUSINESS_HOURS' using errcode = '22023'; end if;
  begin
    update public.appointments
       set starts_at = p_new_starts_at, staff_member_id = coalesce(p_staff_member_id, staff_member_id),
           status = case when a.status = 'confirmed' or private.is_approver() then 'confirmed'::public.appointment_status
                         else 'pending'::public.appointment_status end
     where id = p_appointment_id;
  exception when exclusion_violation then raise exception 'SLOT_UNAVAILABLE' using errcode = '23P01';
  end;
end $$;

-- ---------- Emails: "booking confirmed" goes out when the approver accepts ----------
create or replace function private.appointment_outbox() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_send boolean;
begin
  if new.status <> 'confirmed' then return null; end if;   -- pending bookings wait for acceptance
  select np.send_confirmations into v_send from public.notification_preferences np where np.business_id = new.business_id;
  perform private.enqueue_automation(new.business_id, 'appointment_confirmation', 'appointment.created', 'appointment',
    new.id, 'appt-confirm:' || new.id, coalesce(v_send, true), 'Confirmations are turned off in notification preferences');
  return null;
end $$;

create or replace function private.appointment_update_outbox() returns trigger
language plpgsql security definer set search_path = '' as $$
declare np record;
begin
  select n.send_confirmations, n.send_invoices into np from public.notification_preferences n where n.business_id = new.business_id;
  if new.status = 'completed' and old.status <> 'completed' then
    perform private.enqueue_automation(new.business_id, 'invoice_delivery', 'appointment.completed', 'appointment',
      new.id, 'appt-invoice:' || new.id, true, null,
      jsonb_build_object('send_email', coalesce(np.send_invoices, true)));
  elsif new.status = 'cancelled' and old.status <> 'cancelled' then
    perform private.enqueue_automation(new.business_id, 'appointment_cancellation', 'appointment.cancelled', 'appointment',
      new.id, 'appt-cancel:' || new.id, coalesce(np.send_confirmations, true), 'Appointment emails are turned off');
  elsif new.status = 'confirmed' and old.status = 'pending' then
    -- accepted by the approver: this is the customer's confirmation email (deduped per appointment)
    perform private.enqueue_automation(new.business_id, 'appointment_confirmation', 'appointment.accepted', 'appointment',
      new.id, 'appt-confirm:' || new.id, coalesce(np.send_confirmations, true), 'Confirmations are turned off in notification preferences');
  elsif new.starts_at is distinct from old.starts_at and new.status in ('pending', 'confirmed') then
    perform private.enqueue_automation(new.business_id, 'appointment_rescheduled', 'appointment.rescheduled', 'appointment',
      new.id, 'appt-resched:' || new.id || ':' || extract(epoch from new.starts_at)::bigint,
      coalesce(np.send_confirmations, true), 'Appointment emails are turned off',
      jsonb_build_object('old_starts_at', old.starts_at, 'starts_epoch', extract(epoch from new.starts_at)::bigint));
  end if;
  return null;
end $$;

-- ---------- RLS: approver sees every appointment; only the approver adds services ----------
drop policy if exists appts_select on public.appointments;
create policy appts_select on public.appointments for select to authenticated
  using (private.is_owner(business_id)
         or staff_member_id = private.my_member_id(business_id)
         or private.is_my_customer(customer_id)
         or private.is_approver());

drop policy if exists services_select on public.services;
create policy services_select on public.services for select to anon, authenticated
  using ((is_active and exists (select 1 from public.businesses b where b.id = business_id and b.is_active))
         or private.is_member(business_id) or private.is_approver());

drop policy if exists services_write on public.services;
drop policy if exists services_insert on public.services;
drop policy if exists services_update on public.services;
drop policy if exists services_delete on public.services;
create policy services_insert on public.services for insert to authenticated
  with check (private.is_approver());
create policy services_update on public.services for update to authenticated
  using (private.is_owner(business_id) or private.is_approver())
  with check (private.is_owner(business_id) or private.is_approver());
create policy services_delete on public.services for delete to authenticated
  using (private.is_owner(business_id) or private.is_approver());

-- ---------- Approval queue for the approver (all businesses) ----------
create or replace function public.approver_pending_appointments()
returns table (id uuid, business_id uuid, business_name text, business_slug text, timezone text, currency text,
               customer_name text, customer_email text, service_name text, staff_name text,
               starts_at timestamptz, ends_at timestamptz, status public.appointment_status, notes text,
               price_minor bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_approver() then raise exception 'Forbidden' using errcode = '42501'; end if;
  return query
    select a.id, b.id, b.name::text, b.slug::text, b.timezone::text, b.currency::text, c.full_name::text, c.email::text,
           s.name::text, m.display_name::text, a.starts_at, a.ends_at, a.status, a.notes::text,
           a.price_minor_snapshot::bigint, a.created_at
      from public.appointments a
      join public.businesses b on b.id = a.business_id
      join public.customers c on c.id = a.customer_id
      join public.services s on s.id = a.service_id
      left join public.business_members m on m.id = a.staff_member_id
     where a.status in ('pending', 'reschedule_requested') and a.ends_at > now()
     order by a.starts_at;
end $$;
revoke execute on function public.approver_pending_appointments() from public, anon;
grant execute on function public.approver_pending_appointments() to authenticated;
