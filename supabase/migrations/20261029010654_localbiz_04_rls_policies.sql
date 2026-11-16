-- Exported from the Supabase migration history of project Bookease (applied version 20261029010654).
-- Personal data and secret-looking values are redacted; the live database is unaffected.

-- Enable RLS everywhere
alter table public.profiles enable row level security;
alter table public.businesses enable row level security;
alter table public.business_members enable row level security;
alter table public.business_hours enable row level security;
alter table public.services enable row level security;
alter table public.staff_availability enable row level security;
alter table public.customers enable row level security;
alter table public.appointments enable row level security;
alter table public.appointment_status_history enable row level security;
alter table public.plan_limits enable row level security;
alter table public.subscriptions enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.payments enable row level security;
alter table public.automation_logs enable row level security;

-- Least-privilege table grants (RLS is the second layer)
revoke all on all tables in schema public from anon, authenticated;

grant select on public.businesses, public.services, public.business_hours, public.plan_limits to anon;
grant select on all tables in schema public to authenticated;

grant update (full_name, phone, avatar_url) on public.profiles to authenticated;
grant update (name, slug, description, contact_email, phone, address, timezone, currency, tax_rate_bps,
              min_notice_hours, cancellation_window_hours, invoice_prefix) on public.businesses to authenticated;
grant insert (business_id, user_id, role, display_name) on public.business_members to authenticated;
grant update (display_name, is_active) on public.business_members to authenticated;
grant delete on public.business_members to authenticated;
grant insert, update, delete on public.business_hours, public.services, public.staff_availability to authenticated;
grant insert (business_id, full_name, email, phone, notes), update (full_name, email, phone, notes), delete on public.customers to authenticated;
grant insert (business_id, customer_id, service_id, staff_member_id, starts_at, ends_at, status, price_minor_snapshot, notes, idempotency_key, created_by)
  on public.appointments to authenticated;
grant update (customer_id, service_id, staff_member_id, starts_at, status, notes, cancel_reason) on public.appointments to authenticated;
grant delete on public.appointments to authenticated;
grant update on public.notification_preferences to authenticated;
grant insert (business_id, customer_id, appointment_id, notes, due_date), update (status, issue_date, due_date, notes, is_disputed)
  on public.invoices to authenticated;
grant insert (business_id, invoice_id, service_id, description, quantity, unit_price_minor, discount_minor), update (description, quantity, unit_price_minor, discount_minor), delete
  on public.invoice_items to authenticated;
grant insert (business_id, invoice_id, amount_minor, method, reference, paid_at, idempotency_key), update (is_void) on public.payments to authenticated;

-- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.is_platform_admin());
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- businesses (public read of active businesses powers the booking page)
create policy businesses_select on public.businesses for select to anon, authenticated
  using (is_active or private.is_member(id) or private.is_platform_admin());
create policy businesses_update on public.businesses for update to authenticated
  using (private.is_owner(id)) with check (private.is_owner(id));

-- business_members
create policy members_select on public.business_members for select to authenticated
  using (private.is_member(business_id) or user_id = (select auth.uid()) or private.is_platform_admin());
create policy members_insert on public.business_members for insert to authenticated
  with check (private.is_owner(business_id) and role = 'staff');
create policy members_update on public.business_members for update to authenticated
  using (private.is_owner(business_id) and role = 'staff') with check (private.is_owner(business_id) and role = 'staff');
create policy members_delete on public.business_members for delete to authenticated
  using (private.is_owner(business_id) and role = 'staff');

-- business_hours
create policy hours_select on public.business_hours for select to anon, authenticated
  using (exists (select 1 from public.businesses b where b.id = business_id and b.is_active) or private.is_member(business_id));
create policy hours_write on public.business_hours for all to authenticated
  using (private.is_owner(business_id)) with check (private.is_owner(business_id));

-- services
create policy services_select on public.services for select to anon, authenticated
  using ((is_active and exists (select 1 from public.businesses b where b.id = business_id and b.is_active))
         or private.is_member(business_id));
create policy services_write on public.services for all to authenticated
  using (private.is_owner(business_id)) with check (private.is_owner(business_id));

-- staff_availability
create policy avail_select on public.staff_availability for select to authenticated
  using (private.is_member(business_id));
create policy avail_write on public.staff_availability for all to authenticated
  using (private.is_owner(business_id)) with check (private.is_owner(business_id));

-- customers (members of the business, or the customer's own linked record)
create policy customers_select on public.customers for select to authenticated
  using (private.is_member(business_id) or user_id = (select auth.uid()));
create policy customers_insert on public.customers for insert to authenticated
  with check (private.is_member(business_id));
create policy customers_update on public.customers for update to authenticated
  using (private.is_member(business_id)) with check (private.is_member(business_id));
create policy customers_delete on public.customers for delete to authenticated
  using (private.is_owner(business_id));

-- appointments (owner: all; staff: own; customer: own bookings)
create policy appts_select on public.appointments for select to authenticated
  using (private.is_owner(business_id)
         or staff_member_id = private.my_member_id(business_id)
         or private.is_my_customer(customer_id));
create policy appts_insert on public.appointments for insert to authenticated
  with check (private.is_owner(business_id) or staff_member_id = private.my_member_id(business_id));
create policy appts_update on public.appointments for update to authenticated
  using (private.is_owner(business_id) or staff_member_id = private.my_member_id(business_id))
  with check (private.is_owner(business_id) or staff_member_id = private.my_member_id(business_id));
create policy appts_delete on public.appointments for delete to authenticated
  using (private.is_owner(business_id));

-- appointment_status_history (visible wherever the appointment is visible)
create policy hist_select on public.appointment_status_history for select to authenticated
  using (exists (select 1 from public.appointments a where a.id = appointment_id));

-- plan_limits
create policy plans_select on public.plan_limits for select to anon, authenticated using (true);

-- subscriptions
create policy subs_select on public.subscriptions for select to authenticated
  using (private.is_member(business_id) or private.is_platform_admin());

-- notification_preferences
create policy notif_select on public.notification_preferences for select to authenticated
  using (private.is_member(business_id));
create policy notif_update on public.notification_preferences for update to authenticated
  using (private.is_owner(business_id)) with check (private.is_owner(business_id));

-- invoices (members read; owner writes; customer reads own non-draft)
create policy invoices_select on public.invoices for select to authenticated
  using (private.is_member(business_id) or (private.is_my_customer(customer_id) and status <> 'draft'));
create policy invoices_insert on public.invoices for insert to authenticated
  with check (private.is_owner(business_id));
create policy invoices_update on public.invoices for update to authenticated
  using (private.is_owner(business_id)) with check (private.is_owner(business_id));

-- invoice_items (inherit invoice visibility)
create policy items_select on public.invoice_items for select to authenticated
  using (exists (select 1 from public.invoices i where i.id = invoice_id));
create policy items_insert on public.invoice_items for insert to authenticated
  with check (private.is_owner(business_id));
create policy items_update on public.invoice_items for update to authenticated
  using (private.is_owner(business_id)) with check (private.is_owner(business_id));
create policy items_delete on public.invoice_items for delete to authenticated
  using (private.is_owner(business_id));

-- payments
create policy payments_select on public.payments for select to authenticated
  using (exists (select 1 from public.invoices i where i.id = invoice_id));
create policy payments_insert on public.payments for insert to authenticated
  with check (private.is_owner(business_id));
create policy payments_update on public.payments for update to authenticated
  using (private.is_owner(business_id)) with check (private.is_owner(business_id));

-- automation_logs (read-only for owners/admin; writes only via service_role)
create policy autolog_select on public.automation_logs for select to authenticated
  using ((business_id is not null and private.is_owner(business_id)) or private.is_platform_admin());

