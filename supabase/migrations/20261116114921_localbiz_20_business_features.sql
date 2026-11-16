-- =====================================================================
-- LocalBiz Cloud · 20 · Staff permissions & invitations, plan limits,
-- appointment management RPCs, invoices, analytics, rate limiting
-- =====================================================================

-- ---------- Rate limiting (fixed window, per key) ----------
create table if not exists private.rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (key, window_start)
);
alter table private.rate_limits enable row level security;
revoke all on private.rate_limits from public, anon, authenticated;

create or replace function private.rate_limit(p_key text, p_max integer, p_window_seconds integer) returns void
language plpgsql security definer set search_path = '' as $$
declare v_start timestamptz; v_hits int;
begin
  v_start := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  insert into private.rate_limits (key, window_start, hits) values (p_key, v_start, 1)
  on conflict (key, window_start) do update set hits = private.rate_limits.hits + 1
  returning hits into v_hits;
  if v_hits > p_max then raise exception 'RATE_LIMITED' using errcode = '53400'; end if;
end $$;

-- ---------- Staff permissions ----------
alter table public.business_members
  add column if not exists can_view_billing boolean not null default false,
  add column if not exists can_record_payments boolean not null default false,
  add column if not exists email text;
update public.business_members m set email = p.email from public.profiles p where p.id = m.user_id and m.email is null;
update public.business_members set can_view_billing = true, can_record_payments = true where role = 'owner';
grant update (display_name, is_active, can_view_billing, can_record_payments) on public.business_members to authenticated;

create or replace function private.can_bill(bid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.business_members m where m.business_id = bid and m.user_id = (select auth.uid())
                  and m.is_active and (m.role = 'owner' or m.can_view_billing));
$$;
create or replace function private.can_record_payments(bid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.business_members m where m.business_id = bid and m.user_id = (select auth.uid())
                  and m.is_active and (m.role = 'owner' or m.can_record_payments));
$$;

-- Billing visibility now honours staff permissions
drop policy if exists invoices_select on public.invoices;
create policy invoices_select on public.invoices for select to authenticated
  using (private.can_bill(business_id) or (private.is_my_customer(customer_id) and status <> 'draft'));
drop policy if exists payments_insert on public.payments;
create policy payments_insert on public.payments for insert to authenticated
  with check (private.can_record_payments(business_id));

-- ---------- Staff invitations (accepted automatically on Google sign-in with the same verified email) ----------
create table if not exists public.staff_invitations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  display_name text,
  can_view_billing boolean not null default false,
  can_record_payments boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  invited_by uuid references public.profiles(id) on delete set null,
  accepted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);
create unique index if not exists uq_invite_pending on public.staff_invitations(business_id, lower(email)) where status = 'pending';
alter table public.staff_invitations enable row level security;
revoke all on public.staff_invitations from anon, authenticated;
grant select on public.staff_invitations to authenticated;
create policy invites_select on public.staff_invitations for select to authenticated
  using (private.is_owner(business_id));

-- ---------- Plan limits ----------
create or replace function private.effective_plan(bid uuid) returns public.plan_limits
language sql stable security definer set search_path = '' as $$
  select pl.* from public.plan_limits pl
  where pl.plan = coalesce((select case when s.status in ('active', 'trialing', 'past_due') then s.plan else 'free' end
                              from public.subscriptions s where s.business_id = bid), 'free');
$$;

create or replace function private.enforce_plan_limits() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pl public.plan_limits; n int; v_tz text;
begin
  pl := private.effective_plan(new.business_id);
  if tg_table_name = 'services' then
    select count(*) into n from public.services where business_id = new.business_id and is_active;
    if n >= pl.max_services then
      raise exception 'PLAN_LIMIT: % plan allows % active services', pl.display_name, pl.max_services using errcode = 'P0001';
    end if;
  elsif tg_table_name = 'business_members' then
    select count(*) into n from public.business_members where business_id = new.business_id and is_active;
    if n >= pl.max_staff then
      raise exception 'PLAN_LIMIT: % plan allows % team members', pl.display_name, pl.max_staff using errcode = 'P0001';
    end if;
  elsif tg_table_name = 'appointments' then
    select timezone into v_tz from public.businesses where id = new.business_id;
    select count(*) into n from public.appointments
     where business_id = new.business_id
       and date_trunc('month', created_at at time zone v_tz) = date_trunc('month', now() at time zone v_tz);
    if n >= pl.max_appointments_per_month then
      raise exception 'PLAN_LIMIT: % plan allows % appointments per month', pl.display_name, pl.max_appointments_per_month using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_services_plan on public.services;
create trigger trg_services_plan before insert on public.services for each row execute function private.enforce_plan_limits();
drop trigger if exists trg_members_plan on public.business_members;
create trigger trg_members_plan before insert on public.business_members for each row
  when (new.role = 'staff') execute function private.enforce_plan_limits();
drop trigger if exists trg_appts_plan on public.appointments;
create trigger trg_appts_plan before insert on public.appointments for each row execute function private.enforce_plan_limits();

create or replace function public.business_usage(p_business_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare pl public.plan_limits; v_tz text; s record;
begin
  if not private.is_member(p_business_id) and not private.is_platform_admin() then
    raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  pl := private.effective_plan(p_business_id);
  select timezone into v_tz from public.businesses where id = p_business_id;
  select * into s from public.subscriptions where business_id = p_business_id;
  return jsonb_build_object(
    'plan', s.plan, 'status', s.status, 'effective_plan', pl.plan, 'period_end', s.current_period_end,
    'limits', jsonb_build_object('staff', pl.max_staff, 'services', pl.max_services, 'appointments', pl.max_appointments_per_month),
    'features', pl.features,
    'usage', jsonb_build_object(
      'staff', (select count(*) from public.business_members where business_id = p_business_id and is_active),
      'services', (select count(*) from public.services where business_id = p_business_id and is_active),
      'appointments', (select count(*) from public.appointments where business_id = p_business_id
          and date_trunc('month', created_at at time zone v_tz) = date_trunc('month', now() at time zone v_tz))));
end $$;

-- Plan change. No payment gateway is connected yet: Pro starts as a 14-day trial and is NOT a paid subscription.
create or replace function public.change_plan(p_business_id uuid, p_plan public.plan_tier) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare pl public.plan_limits; u jsonb;
begin
  if not private.is_owner(p_business_id) then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  perform private.rate_limit('plan:' || p_business_id, 5, 3600);
  select * into pl from public.plan_limits where plan = p_plan;
  if p_plan = 'free' then
    u := public.business_usage(p_business_id)->'usage';
    if (u->>'staff')::int > pl.max_staff or (u->>'services')::int > pl.max_services then
      raise exception 'DOWNGRADE_BLOCKED: reduce to % staff and % active services first', pl.max_staff, pl.max_services
        using errcode = 'P0001';
    end if;
    update public.subscriptions set plan = 'free', status = 'active', current_period_start = now(), current_period_end = null
     where business_id = p_business_id;
  else
    update public.subscriptions set plan = p_plan, status = 'trialing', current_period_start = now(),
           current_period_end = now() + interval '14 days'
     where business_id = p_business_id and (plan <> p_plan or status = 'cancelled');
  end if;
  return public.business_usage(p_business_id);
end $$;

-- ---------- Team management ----------
create or replace function public.invite_staff(p_business_id uuid, p_email text, p_display_name text default null,
  p_can_view_billing boolean default false, p_can_record_payments boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_email text := lower(trim(p_email)); pl public.plan_limits; n int; v_uid uuid;
begin
  if not private.is_owner(p_business_id) then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  perform private.rate_limit('invite:' || p_business_id, 20, 3600);
  if v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'INVALID_EMAIL' using errcode = '22023'; end if;
  if exists (select 1 from public.business_members m join public.profiles p on p.id = m.user_id
              where m.business_id = p_business_id and lower(p.email) = v_email and m.is_active) then
    raise exception 'ALREADY_MEMBER' using errcode = '23505'; end if;
  pl := private.effective_plan(p_business_id);
  select (select count(*) from public.business_members where business_id = p_business_id and is_active)
       + (select count(*) from public.staff_invitations where business_id = p_business_id and status = 'pending') into n;
  if n >= pl.max_staff then
    raise exception 'PLAN_LIMIT: % plan allows % team members', pl.display_name, pl.max_staff using errcode = 'P0001'; end if;
  insert into public.staff_invitations (business_id, email, display_name, can_view_billing, can_record_payments, invited_by)
  values (p_business_id, v_email, nullif(trim(p_display_name), ''), p_can_view_billing, p_can_record_payments, (select auth.uid()))
  returning id into v_id;
  -- If that person already has an account, add them right away
  select id into v_uid from public.profiles where lower(email) = v_email;
  if v_uid is not null then perform private.accept_invitations_for(v_uid); end if;
  return v_id;
end $$;

create or replace function private.accept_invitations_for(p_uid uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_email text; r record; n int := 0;
begin
  select u.email into v_email from auth.users u where u.id = p_uid and u.email_confirmed_at is not null;
  if v_email is null then return 0; end if;
  for r in select * from public.staff_invitations where status = 'pending' and lower(email) = lower(v_email) loop
    insert into public.business_members (business_id, user_id, role, display_name, email, can_view_billing, can_record_payments)
    values (r.business_id, p_uid, 'staff',
            coalesce(r.display_name, (select coalesce(full_name, email) from public.profiles where id = p_uid)),
            v_email, r.can_view_billing, r.can_record_payments)
    on conflict (business_id, user_id) do update set is_active = true,
      can_view_billing = excluded.can_view_billing, can_record_payments = excluded.can_record_payments;
    update public.staff_invitations set status = 'accepted', accepted_by = p_uid, accepted_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.accept_my_invitations() returns integer
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then return 0; end if;
  return private.accept_invitations_for((select auth.uid()));
end $$;

create or replace function public.revoke_invitation(p_invitation_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_bid uuid;
begin
  select business_id into v_bid from public.staff_invitations where id = p_invitation_id and status = 'pending';
  if v_bid is null or not private.is_owner(v_bid) then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  update public.staff_invitations set status = 'revoked' where id = p_invitation_id;
end $$;

-- Public booking page: staff names only (no emails / permissions)
create or replace function public.public_business_staff(p_business_id uuid) returns table (id uuid, display_name text)
language sql stable security definer set search_path = '' as $$
  select m.id, coalesce(m.display_name, 'Team member') from public.business_members m
  join public.businesses b on b.id = m.business_id and b.is_active
  where m.business_id = p_business_id and m.is_active order by m.role, m.display_name;
$$;

-- ---------- Appointment management ----------
create or replace function public.create_staff_appointment(p_business_id uuid, p_customer_id uuid, p_service_id uuid,
  p_starts_at timestamptz, p_staff_member_id uuid, p_notes text default null, p_idempotency_key text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); v_id uuid;
begin
  if not private.is_member(p_business_id) then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if not private.is_owner(p_business_id) and p_staff_member_id is distinct from private.my_member_id(p_business_id) then
    raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if not exists (select 1 from public.customers where id = p_customer_id and business_id = p_business_id) then
    raise exception 'CUSTOMER_NOT_FOUND' using errcode = 'P0002'; end if;
  if p_starts_at < now() - interval '1 day' then raise exception 'INVALID_TIME' using errcode = '22023'; end if;
  if p_idempotency_key is not null then
    select id into v_id from public.appointments where business_id = p_business_id and idempotency_key = p_idempotency_key;
    if found then return v_id; end if;
  end if;
  begin
    insert into public.appointments (business_id, customer_id, service_id, staff_member_id, starts_at, ends_at, status,
                                     price_minor_snapshot, notes, idempotency_key, created_by)
    values (p_business_id, p_customer_id, p_service_id, p_staff_member_id, p_starts_at, p_starts_at, 'confirmed', 0,
            left(p_notes, 500), left(p_idempotency_key, 100), uid)
    returning id into v_id;
  exception
    when exclusion_violation then raise exception 'SLOT_UNAVAILABLE' using errcode = '23P01';
    when unique_violation then
      select id into v_id from public.appointments where business_id = p_business_id and idempotency_key = p_idempotency_key;
      if v_id is null then raise; end if;
  end;
  return v_id;
end $$;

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
       set starts_at = p_new_starts_at, staff_member_id = coalesce(p_staff_member_id, staff_member_id), status = 'confirmed'
     where id = p_appointment_id;
  exception when exclusion_violation then raise exception 'SLOT_UNAVAILABLE' using errcode = '23P01';
  end;
end $$;

create or replace function public.set_appointment_status(p_appointment_id uuid, p_status public.appointment_status,
  p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select ap.* into a from public.appointments ap where ap.id = p_appointment_id;
  if not found or not (private.is_owner(a.business_id)
                       or a.staff_member_id is not distinct from private.my_member_id(a.business_id)) then
    raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if p_status = 'cancelled' then perform public.cancel_appointment(p_appointment_id, p_reason); return; end if;
  if p_status not in ('confirmed', 'completed', 'no_show') then raise exception 'INVALID_STATUS' using errcode = '22023'; end if;
  if p_status = 'confirmed' and a.status not in ('pending', 'reschedule_requested') then
    raise exception 'INVALID_TRANSITION' using errcode = '22023'; end if;
  if p_status in ('completed', 'no_show') and a.status not in ('pending', 'confirmed', 'reschedule_requested') then
    raise exception 'INVALID_TRANSITION' using errcode = '22023'; end if;
  if p_status in ('completed', 'no_show') and a.starts_at > now() + interval '12 hours' then
    raise exception 'NOT_STARTED_YET' using errcode = '22023'; end if;
  update public.appointments set status = p_status, cancel_reason = coalesce(left(p_reason, 300), cancel_reason)
   where id = p_appointment_id;
end $$;

-- ---------- Invoices ----------
alter table public.invoices add column if not exists idempotency_key text;
create unique index if not exists uq_invoice_idem on public.invoices(business_id, idempotency_key) where idempotency_key is not null;

-- Manual invoice. Service lines are always priced from the database; custom lines require billing rights.
create or replace function public.create_manual_invoice(p_business_id uuid, p_customer_id uuid, p_items jsonb,
  p_notes text default null, p_idempotency_key text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_inv uuid; it jsonb; v_price bigint; v_name text; v_qty int; v_disc bigint;
begin
  if not private.can_bill(p_business_id) then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 50 then
    raise exception 'INVALID_ITEMS' using errcode = '22023'; end if;
  if not exists (select 1 from public.customers where id = p_customer_id and business_id = p_business_id) then
    raise exception 'CUSTOMER_NOT_FOUND' using errcode = 'P0002'; end if;
  if p_idempotency_key is not null then
    select id into v_inv from public.invoices where business_id = p_business_id and idempotency_key = p_idempotency_key;
    if found then return v_inv; end if;
  end if;
  begin
    insert into public.invoices (business_id, customer_id, notes, idempotency_key)
    values (p_business_id, p_customer_id, left(p_notes, 1000), left(p_idempotency_key, 100)) returning id into v_inv;
  exception when unique_violation then
    select id into v_inv from public.invoices where business_id = p_business_id and idempotency_key = p_idempotency_key;
    return v_inv;
  end;
  for it in select * from jsonb_array_elements(p_items) loop
    v_qty := greatest(1, least(coalesce((it->>'quantity')::int, 1), 1000));
    v_disc := greatest(0, coalesce((it->>'discount_minor')::bigint, 0));
    if it ? 'service_id' and nullif(it->>'service_id', '') is not null then
      select s.price_minor, s.name into v_price, v_name from public.services s
       where s.id = (it->>'service_id')::uuid and s.business_id = p_business_id;
      if not found then raise exception 'SERVICE_NOT_FOUND' using errcode = 'P0002'; end if;
    else
      v_price := (it->>'unit_price_minor')::bigint;
      v_name := nullif(trim(it->>'description'), '');
      if v_price is null or v_price < 0 or v_price > 100000000000 or v_name is null then
        raise exception 'INVALID_ITEM' using errcode = '22023'; end if;
    end if;
    if v_disc > v_price * v_qty then raise exception 'DISCOUNT_TOO_LARGE' using errcode = '22023'; end if;
    insert into public.invoice_items (business_id, invoice_id, service_id, description, quantity, unit_price_minor, discount_minor)
    values (p_business_id, v_inv, nullif(it->>'service_id', '')::uuid, left(v_name, 300), v_qty, v_price, v_disc);
  end loop;
  return v_inv;
end $$;

-- "Email invoice" button: queue a delivery (rate limited, deduplicated per minute)
create or replace function public.request_invoice_email(p_invoice_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare i record; v_log uuid;
begin
  select * into i from public.invoices where id = p_invoice_id;
  if not found or not private.can_bill(i.business_id) then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if i.status in ('draft', 'cancelled') then raise exception 'INVOICE_NOT_ISSUED' using errcode = '22023'; end if;
  perform private.rate_limit('invoice-email:' || p_invoice_id, 3, 3600);
  v_log := private.enqueue_automation(i.business_id, 'invoice_delivery', 'invoice.send_requested', 'invoice', i.id,
    'invoice-send:' || i.id || ':' || floor(extract(epoch from now()) / 60)::bigint, true, null,
    jsonb_build_object('requested_by', (select auth.uid())));
  return v_log;
end $$;

-- ---------- Analytics ----------
create or replace function public.business_dashboard(p_business_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_tz text; v_cur text; v_today date; v_bill boolean; v_staff uuid; v_owner boolean; r jsonb;
begin
  if not private.is_member(p_business_id) then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  select timezone, currency into v_tz, v_cur from public.businesses where id = p_business_id;
  v_today := (now() at time zone v_tz)::date;
  v_bill := private.can_bill(p_business_id);
  v_owner := private.is_owner(p_business_id);
  v_staff := case when v_owner then null else private.my_member_id(p_business_id) end;

  with ap as (
    select * from public.appointments where business_id = p_business_id and (v_staff is null or staff_member_id = v_staff)
  )
  select jsonb_build_object(
    'timezone', v_tz, 'currency', v_cur, 'today', v_today, 'can_bill', v_bill, 'is_owner', v_owner,
    'appointments', jsonb_build_object(
      'today', (select count(*) from ap where (starts_at at time zone v_tz)::date = v_today and status not in ('cancelled')),
      'upcoming_7d', (select count(*) from ap where starts_at > now() and starts_at < now() + interval '7 days'
                        and status in ('pending', 'confirmed', 'reschedule_requested')),
      'completed_30d', (select count(*) from ap where status = 'completed' and starts_at > now() - interval '30 days'),
      'cancelled_30d', (select count(*) from ap where status = 'cancelled' and starts_at > now() - interval '30 days'),
      'no_show_30d', (select count(*) from ap where status = 'no_show' and starts_at > now() - interval '30 days'),
      'reschedule_requests', (select count(*) from ap where status = 'reschedule_requested')),
    'today_list', coalesce((select jsonb_agg(x order by x->>'starts_at') from (
        select jsonb_build_object('id', a.id, 'starts_at', a.starts_at, 'ends_at', a.ends_at, 'status', a.status,
               'customer', c.full_name, 'service', s.name, 'staff', m.display_name) x
        from ap a join public.customers c on c.id = a.customer_id join public.services s on s.id = a.service_id
        join public.business_members m on m.id = a.staff_member_id
        where (a.starts_at at time zone v_tz)::date = v_today order by a.starts_at limit 20) t), '[]'::jsonb),
    'recent_activity', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('at', h.changed_at, 'from', h.from_status, 'to', h.to_status,
               'customer', c.full_name, 'service', s.name, 'appointment_id', a.id) x
        from public.appointment_status_history h join ap a on a.id = h.appointment_id
        join public.customers c on c.id = a.customer_id join public.services s on s.id = a.service_id
        where h.business_id = p_business_id order by h.changed_at desc limit 10) t), '[]'::jsonb),
    'services', coalesce((select jsonb_agg(x order by (x->>'bookings')::int desc) from (
        select jsonb_build_object('service', s.name, 'bookings', count(a.id),
               'completed', count(a.id) filter (where a.status = 'completed'),
               'cancelled', count(a.id) filter (where a.status = 'cancelled'),
               'revenue_minor', case when v_bill then coalesce(sum(a.price_minor_snapshot) filter (where a.status = 'completed'), 0) end) x
        from public.services s left join ap a on a.service_id = s.id and a.starts_at > now() - interval '90 days'
        where s.business_id = p_business_id group by s.id, s.name) t), '[]'::jsonb)
  ) into r;

  if v_bill then
    r := r || jsonb_build_object('money', jsonb_build_object(
      'collected_30d', (select coalesce(sum(amount_minor), 0) from public.payments
                         where business_id = p_business_id and not is_void and paid_at > now() - interval '30 days'),
      'collected_all', (select coalesce(sum(amount_minor), 0) from public.payments where business_id = p_business_id and not is_void),
      'invoiced_30d', (select coalesce(sum(total_minor), 0) from public.invoices where business_id = p_business_id
                         and status not in ('draft', 'cancelled') and issue_date > v_today - 30),
      'outstanding', (select coalesce(sum(total_minor - amount_paid_minor), 0) from public.invoices
                       where business_id = p_business_id and status in ('issued', 'partially_paid', 'overdue')),
      'outstanding_count', (select count(*) from public.invoices where business_id = p_business_id and status in ('issued', 'partially_paid', 'overdue')),
      'overdue', (select coalesce(sum(total_minor - amount_paid_minor), 0) from public.invoices
                   where business_id = p_business_id and (status = 'overdue' or (status = 'partially_paid' and due_date < v_today))),
      'overdue_count', (select count(*) from public.invoices where business_id = p_business_id
                         and (status = 'overdue' or (status = 'partially_paid' and due_date < v_today)))),
      'monthly', (select jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'),
          'invoiced', (select coalesce(sum(total_minor), 0) from public.invoices where business_id = p_business_id
                        and status not in ('draft', 'cancelled') and date_trunc('month', issue_date::timestamp) = m),
          'collected', (select coalesce(sum(amount_minor), 0) from public.payments where business_id = p_business_id
                        and not is_void and date_trunc('month', paid_at at time zone v_tz) = m)) order by m)
        from generate_series(date_trunc('month', v_today::timestamp) - interval '11 months', date_trunc('month', v_today::timestamp), interval '1 month') m));
  end if;

  if v_owner then
    r := r || jsonb_build_object(
      'emails_30d', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (
          select status, count(*) n from public.email_delivery_logs
          where business_id = p_business_id and created_at > now() - interval '30 days' group by status) t),
      'automation_7d', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (
          select status::text, count(*) n from public.automation_logs
          where business_id = p_business_id and created_at > now() - interval '7 days' group by status) t),
      'recent_failures', coalesce((select jsonb_agg(x) from (
          select jsonb_build_object('id', id, 'workflow', workflow, 'error', error_message, 'at', updated_at, 'attempts', attempts) x
          from public.automation_logs where business_id = p_business_id and status in ('failed', 'retrying')
          order by updated_at desc limit 5) t), '[]'::jsonb));
  end if;
  return r;
end $$;

create or replace function public.admin_platform_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return jsonb_build_object(
    'businesses', (select count(*) from public.businesses),
    'active_businesses', (select count(*) from public.businesses where is_active),
    'users', (select count(*) from public.profiles),
    'appointments_30d', (select count(*) from public.appointments where created_at > now() - interval '30 days'),
    'collected_30d', (select coalesce(sum(amount_minor), 0) from public.payments where not is_void and paid_at > now() - interval '30 days'),
    'plans', (select coalesce(jsonb_object_agg(plan, n), '{}'::jsonb) from (select plan::text, count(*) n from public.subscriptions group by plan) t),
    'emails_30d', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (
        select status, count(*) n from public.email_delivery_logs where created_at > now() - interval '30 days' group by status) t),
    'automation_7d', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (
        select status::text, count(*) n from public.automation_logs where created_at > now() - interval '7 days' group by status) t),
    'business_list', coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
        select jsonb_build_object('id', b.id, 'name', b.name, 'slug', b.slug, 'is_active', b.is_active, 'created_at', b.created_at,
          'owner_email', p.email, 'plan', s.plan, 'plan_status', s.status, 'timezone', b.timezone,
          'appointments', (select count(*) from public.appointments a where a.business_id = b.id),
          'members', (select count(*) from public.business_members m where m.business_id = b.id and m.is_active),
          'email_failures', (select count(*) from public.email_delivery_logs e where e.business_id = b.id and e.status in ('failed', 'bounced', 'complained'))) x
        from public.businesses b left join public.profiles p on p.id = b.owner_id
        left join public.subscriptions s on s.business_id = b.id) t), '[]'::jsonb),
    'cron_jobs', coalesce((select jsonb_agg(x) from (
        select distinct on (job_name) jsonb_build_object('job', job_name, 'status', status, 'at', started_at,
          'duration_ms', duration_ms, 'result', result, 'error', error_message) x
        from public.automation_jobs order by job_name, started_at desc) t), '[]'::jsonb));
end $$;

-- ---------- Platform admin bootstrap: the configured alert address becomes the first admin ----------
insert into private.settings (key, value)
select 'platform_admin_emails', value from private.settings where key = 'admin_alert_email'
on conflict (key) do nothing;

create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_admins text;
begin
  select value into v_admins from private.settings where key = 'platform_admin_emails';
  insert into public.profiles (id, email, full_name, avatar_url, is_platform_admin)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'),
          new.raw_user_meta_data->>'avatar_url',
          new.email is not null and lower(new.email) = any(string_to_array(lower(coalesce(v_admins, '')), ',')))
  on conflict (id) do nothing;
  return new;
end $$;

-- Owner row keeps email + full billing rights
create or replace function public.create_business(p_name text, p_slug text, p_timezone text default 'Asia/Kolkata')
returns uuid language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); bid uuid; dname text; v_email text;
begin
  if uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  perform private.rate_limit('create-business:' || uid, 5, 86400);
  select coalesce(full_name, email), email into dname, v_email from public.profiles where id = uid;
  if not found then raise exception 'Profile missing' using errcode = '23503'; end if;
  if exists (select 1 from public.businesses where slug = lower(trim(p_slug))) then
    raise exception 'SLUG_TAKEN' using errcode = '23505'; end if;
  insert into public.businesses (owner_id, name, slug, timezone, contact_email)
    values (uid, trim(p_name), lower(trim(p_slug)), p_timezone, v_email) returning id into bid;
  insert into public.business_members (business_id, user_id, role, display_name, email, can_view_billing, can_record_payments)
    values (bid, uid, 'owner', dname, v_email, true, true);
  insert into public.subscriptions (business_id) values (bid);
  insert into public.notification_preferences (business_id) values (bid);
  insert into public.business_hours (business_id, day_of_week, open_time, close_time, is_closed)
    select bid, d, case when d = 0 then null else time '09:00' end, case when d = 0 then null else time '18:00' end, d = 0
    from generate_series(0, 6) d;
  return bid;
end $$;

-- ---------- Function privileges ----------
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_member(uuid), private.is_owner(uuid), private.my_member_id(uuid),
  private.is_platform_admin(), private.is_my_customer(uuid), private.can_bill(uuid), private.can_record_payments(uuid)
  to anon, authenticated;

revoke execute on function public.business_usage(uuid), public.change_plan(uuid, public.plan_tier),
  public.invite_staff(uuid, text, text, boolean, boolean), public.accept_my_invitations(), public.revoke_invitation(uuid),
  public.create_staff_appointment(uuid, uuid, uuid, timestamptz, uuid, text, text),
  public.reschedule_appointment(uuid, timestamptz, uuid), public.set_appointment_status(uuid, public.appointment_status, text),
  public.create_manual_invoice(uuid, uuid, jsonb, text, text), public.request_invoice_email(uuid),
  public.business_dashboard(uuid), public.admin_platform_overview(), public.create_business(text, text, text)
  from public, anon;
grant execute on function public.business_usage(uuid), public.change_plan(uuid, public.plan_tier),
  public.invite_staff(uuid, text, text, boolean, boolean), public.accept_my_invitations(), public.revoke_invitation(uuid),
  public.create_staff_appointment(uuid, uuid, uuid, timestamptz, uuid, text, text),
  public.reschedule_appointment(uuid, timestamptz, uuid), public.set_appointment_status(uuid, public.appointment_status, text),
  public.create_manual_invoice(uuid, uuid, jsonb, text, text), public.request_invoice_email(uuid),
  public.business_dashboard(uuid), public.admin_platform_overview(), public.create_business(text, text, text)
  to authenticated;
revoke execute on function public.public_business_staff(uuid) from public;
grant execute on function public.public_business_staff(uuid) to anon, authenticated;
