-- =====================================================================
-- LocalBiz Cloud · end-to-end database test (runs against the real project)
-- Everything happens inside ONE transaction that is rolled back at the end by
-- RAISE EXCEPTION, whose message is the test report. Nothing is persisted.
-- Usage: paste into the Supabase SQL editor (or run via the MCP execute_sql tool).
-- =====================================================================
do $$
declare
  r text := E'\n';
  pass int := 0; fail int := 0;
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid(); ud uuid := gen_random_uuid();
  biz_a uuid; biz_b uuid; svc uuid; svc_b uuid; staff_a uuid; cust uuid; appt uuid; appt2 uuid; appt_c uuid; appt_c2 uuid;
  inv uuid; inv2 uuid; log_id uuid; claim jsonb; n int; v_slot timestamptz; ok boolean; msg text; i int; dash jsonb;
begin
  -- helpers ------------------------------------------------------------
  create temp table _t(name text, ok boolean, detail text) on commit drop;
  grant all on _t to authenticated;

  insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, aud, role) values
    (ua, 'owner.a+' || ua || '@test.local', now(), '{"full_name":"Owner A"}', 'authenticated', 'authenticated'),
    (ub, 'owner.b+' || ub || '@test.local', now(), '{"full_name":"Owner B"}', 'authenticated', 'authenticated'),
    (uc, 'cust.c+'  || uc || '@test.local', now(), '{"full_name":"Customer C"}', 'authenticated', 'authenticated'),
    (ud, 'staff.d+' || ud || '@test.local', now(), '{"full_name":"Staff D"}', 'authenticated', 'authenticated');

  -- ===== Owner A onboards ==============================================
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  biz_a := public.create_business('Test Biz A', 'test-biz-a-' || left(ua::text, 8), 'Asia/Kolkata');
  update public.businesses set tax_rate_bps = 1800 where id = biz_a;
  insert into public.services (business_id, name, duration_minutes, price_minor) values (biz_a, 'Haircut', 30, 50000) returning id into svc;
  select id into staff_a from public.business_members where business_id = biz_a;
  insert into public.customers (business_id, full_name, email) values (biz_a, 'Walk In', 'walkin@test.local') returning id into cust;
  appt := public.create_staff_appointment(biz_a, cust, svc, now() - interval '1 hour', staff_a, null, 'k1');
  insert into _t values ('owner creates business/service/appointment', appt is not null, null);
  insert into _t values ('idempotent staff booking returns same id',
    public.create_staff_appointment(biz_a, cust, svc, now() - interval '1 hour', staff_a, null, 'k1') = appt, null);
  -- server sets price & end time, ignoring client values
  insert into _t select 'price snapshot + ends_at computed by server', price_minor_snapshot = 50000 and ends_at = starts_at + interval '30 minutes', null
    from public.appointments where id = appt;

  -- double booking blocked by exclusion constraint
  begin
    perform public.create_staff_appointment(biz_a, cust, svc, now() - interval '50 minutes', staff_a, null, 'k2');
    insert into _t values ('overlapping booking rejected', false, 'was accepted');
  exception when others then insert into _t values ('overlapping booking rejected', sqlerrm like '%SLOT_UNAVAILABLE%', sqlerrm); end;

  -- ===== Owner B (other tenant) tries to read / write A's data ========
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  biz_b := public.create_business('Test Biz B', 'test-biz-b-' || left(ub::text, 8), 'Europe/London');
  select count(*) into n from public.customers where business_id = biz_a;
  insert into _t values ('tenant B cannot read A customers', n = 0, n::text);
  select count(*) into n from public.appointments where business_id = biz_a;
  insert into _t values ('tenant B cannot read A appointments', n = 0, n::text);
  update public.businesses set name = 'hacked' where id = biz_a; get diagnostics n = row_count;
  insert into _t values ('tenant B cannot update A business', n = 0, n::text);
  begin
    insert into public.services (business_id, name, duration_minutes, price_minor) values (biz_a, 'evil', 30, 1);
    insert into _t values ('tenant B cannot insert into A services', false, 'inserted');
  exception when others then insert into _t values ('tenant B cannot insert into A services', true, sqlstate); end;
  begin
    perform public.set_appointment_status(appt, 'cancelled', 'x');
    insert into _t values ('tenant B cannot cancel A appointment', false, 'changed');
  exception when others then insert into _t values ('tenant B cannot cancel A appointment', sqlerrm like '%NOT_FOUND%', sqlerrm); end;
  begin
    perform public.business_dashboard(biz_a);
    insert into _t values ('tenant B cannot read A dashboard', false, 'returned');
  exception when others then insert into _t values ('tenant B cannot read A dashboard', true, sqlerrm); end;
  begin
    perform public.automation_claim_invoice(gen_random_uuid());
    insert into _t values ('users cannot call service-only automation RPCs', false, 'allowed');
  exception when others then insert into _t values ('users cannot call service-only automation RPCs', sqlstate = '42501', sqlstate); end;
  select count(*) into n from public.email_delivery_logs where business_id = biz_a;
  insert into _t values ('tenant B sees no A email logs', n = 0, n::text);

  -- ===== Customer C books online at A ================================
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role', 'authenticated')::text, true);
  select s.slot_start into v_slot from public.get_available_slots(biz_a, svc, ((now() at time zone 'Asia/Kolkata')::date + 2), null) s limit 1;
  if v_slot is null then
    select s.slot_start into v_slot from public.get_available_slots(biz_a, svc, ((now() at time zone 'Asia/Kolkata')::date + 3), null) s limit 1;
  end if;
  insert into _t values ('available slots computed', v_slot is not null, coalesce(v_slot::text, 'none'));
  appt_c := public.book_appointment(biz_a, svc, v_slot, null, 'cust-key-1', 'first visit');
  insert into _t values ('customer booking succeeds', appt_c is not null, null);
  insert into _t values ('customer booking is idempotent', public.book_appointment(biz_a, svc, v_slot, null, 'cust-key-1', null) = appt_c, null);
  begin
    perform public.book_appointment(biz_a, svc, v_slot, null, 'cust-key-2', null);
    insert into _t values ('same slot cannot be booked twice', false, 'accepted');
  exception when others then insert into _t values ('same slot cannot be booked twice', sqlerrm like '%SLOT_UNAVAILABLE%', sqlerrm); end;
  select count(*) into n from public.customers;        -- RLS: only own record
  insert into _t values ('customer sees only own customer record', n = 1, n::text);
  select count(*) into n from public.appointments;
  insert into _t values ('customer sees only own appointments', n = 1, n::text);

  -- ===== Automation outbox ===========================================
  perform set_config('role', 'postgres', true);
  select count(*) into n from public.automation_logs where dedupe_key in ('appt-confirm:' || appt, 'appt-confirm:' || appt_c) and status = 'pending';
  insert into _t values ('confirmation events queued in same transaction', n = 2, n::text);
  select id into log_id from public.automation_logs where dedupe_key = 'appt-confirm:' || appt_c;
  claim := public.automation_claim_appointment_email(log_id);
  insert into _t values ('confirmation claim returns authoritative data', (claim->>'skip')::boolean = false and claim->'appointment'->>'service' = 'Haircut', left(claim::text, 120));
  insert into _t values ('second claim while leased returns null (no duplicate send)', public.automation_claim_appointment_email(log_id) is null, null);
  perform public.automation_finish(log_id, 'failed', 'Resend 503: temporarily unavailable', 'exec-1');
  insert into _t select 'transient failure -> retrying with backoff', status = 'retrying' and next_attempt_at > now(), status::text from public.automation_logs where id = log_id;
  insert into _t values ('not re-claimable before backoff elapses', public.automation_claim_appointment_email(log_id) is null, null);
  update public.automation_logs set next_attempt_at = now() - interval '1 second' where id = log_id;
  claim := public.automation_claim_appointment_email(log_id);
  perform public.automation_finish(log_id, 'success', null, 'exec-2');
  insert into _t select 'retry succeeds and is recorded', status = 'success' and attempts = 2, status || '/' || attempts from public.automation_logs where id = log_id;

  -- ===== Complete -> invoice exactly once ============================
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  perform public.set_appointment_status(appt, 'completed', null);
  begin
    perform public.set_appointment_status(appt, 'confirmed', null);
    insert into _t values ('completed is terminal', false, 'changed');
  exception when others then insert into _t values ('completed is terminal', true, null); end;
  perform set_config('role', 'postgres', true);
  select id into log_id from public.automation_logs where dedupe_key = 'appt-invoice:' || appt;
  claim := public.automation_claim_invoice(log_id);
  inv := (claim->>'invoice_id')::uuid;
  insert into _t select 'invoice created + issued with server totals (500 + 18% tax = 590)',
    status = 'issued' and subtotal_minor = 50000 and tax_minor = 9000 and total_minor = 59000 and due_date = issue_date + 14,
    status || ' ' || total_minor from public.invoices where id = inv;
  insert into _t values ('create_invoice_for_appointment is idempotent', public.create_invoice_for_appointment(appt) = inv, null);
  select count(*) into n from public.invoices where appointment_id = appt;
  insert into _t values ('exactly one invoice per appointment', n = 1, n::text);
  perform public.automation_finish(log_id, 'success', null, 'exec-3');

  -- ===== Payments =====================================================
  perform set_config('role', 'authenticated', true);
  begin
    update public.invoices set total_minor = 1 where id = inv;
    insert into _t values ('client cannot tamper invoice totals', false, 'updated');
  exception when others then insert into _t values ('client cannot tamper invoice totals', true, sqlerrm); end;
  insert into public.payments (business_id, invoice_id, amount_minor, method, idempotency_key) values (biz_a, inv, 20000, 'upi', 'pay-1');
  insert into _t select 'partial payment -> partially_paid', status = 'partially_paid' and amount_paid_minor = 20000, status::text from public.invoices where id = inv;
  begin
    insert into public.payments (business_id, invoice_id, amount_minor, method, idempotency_key) values (biz_a, inv, 20000, 'upi', 'pay-1');
    insert into _t values ('duplicate payment (same idempotency key) rejected', false, 'inserted');
  exception when unique_violation then insert into _t values ('duplicate payment (same idempotency key) rejected', true, null); end;
  begin
    insert into public.payments (business_id, invoice_id, amount_minor, method) values (biz_a, inv, 999999, 'cash');
    insert into _t values ('overpayment rejected', false, 'inserted');
  exception when others then insert into _t values ('overpayment rejected', sqlerrm like '%exceeds%', sqlerrm); end;
  insert into public.payments (business_id, invoice_id, amount_minor, method) values (biz_a, inv, 39000, 'cash');
  insert into _t select 'full payment -> paid', status = 'paid', status::text from public.invoices where id = inv;

  -- manual invoice: service price comes from DB even if client sends another
  inv2 := public.create_manual_invoice(biz_a, cust, jsonb_build_array(jsonb_build_object('service_id', svc, 'quantity', 2, 'unit_price_minor', 1)), 'n', 'mi-1');
  insert into _t select 'manual invoice ignores client price for service lines', subtotal_minor = 100000, subtotal_minor::text from public.invoices where id = inv2;
  insert into _t values ('manual invoice idempotent', public.create_manual_invoice(biz_a, cust, '[{"description":"x","unit_price_minor":5}]', null, 'mi-1') = inv2, null);

  -- ===== Plan limits ==================================================
  for i in 1..4 loop insert into public.services (business_id, name, duration_minutes, price_minor) values (biz_a, 'S' || i, 30, 100); end loop;
  begin
    insert into public.services (business_id, name, duration_minutes, price_minor) values (biz_a, 'S6', 30, 100);
    insert into _t values ('free plan service limit enforced', false, 'inserted 6th');
  exception when others then insert into _t values ('free plan service limit enforced', sqlerrm like 'PLAN_LIMIT%', sqlerrm); end;

  -- ===== Staff invitation + permissions ==============================
  perform public.invite_staff(biz_a, 'staff.d+' || ud || '@test.local', 'Dee', false, false);
  select count(*) into n from public.business_members where business_id = biz_a and user_id = ud;
  insert into _t values ('invited existing user is added as staff', n = 1, n::text);
  perform set_config('request.jwt.claims', json_build_object('sub', ud, 'role', 'authenticated')::text, true);
  select count(*) into n from public.invoices where business_id = biz_a;
  insert into _t values ('staff without billing permission sees no invoices', n = 0, n::text);
  select count(*) into n from public.appointments where business_id = biz_a;
  insert into _t values ('staff sees only own assigned appointments', n = 0, n::text);
  begin
    insert into public.payments (business_id, invoice_id, amount_minor, method) values (biz_a, inv2, 100, 'cash');
    insert into _t values ('staff without permission cannot record payments', false, 'inserted');
  exception when others then insert into _t values ('staff without permission cannot record payments', true, sqlstate); end;

  -- ===== Customer sees own issued invoice only =======================
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role', 'authenticated')::text, true);
  select count(*) into n from public.invoices;
  insert into _t values ('customer sees no invoices of other customers', n = 0, n::text);

  -- ===== Dashboard + cron jobs ========================================
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  dash := public.business_dashboard(biz_a);
  insert into _t values ('dashboard separates collected vs invoiced', (dash->'money'->>'collected_all')::bigint = 59000, dash->'money'::text);
  perform set_config('role', 'postgres', true);
  perform private.run_job('appointment-reminders');
  perform private.run_job('overdue-invoices');
  perform private.run_job('daily-reports');
  perform private.run_job('failure-monitor');
  perform private.run_job('outbox-sweeper');
  perform private.run_job('automation-cleanup');
  select count(*) into n from public.automation_jobs where status = 'success' and started_at >= now();
  insert into _t values ('all 6 cron job wrappers run successfully', n = 6, n::text);
  select count(*) into n from cron.job where jobname like 'localbiz-%' and active;
  insert into _t values ('pg_cron schedules registered', n = 7, n::text);

  -- ===== Report =======================================================
  for msg, ok in select name || coalesce(' [' || left(detail, 90) || ']', ''), t.ok from _t t loop
    r := r || case when ok then '  PASS  ' else '  FAIL  ' end || msg || E'\n';
    if ok then pass := pass + 1; else fail := fail + 1; end if;
  end loop;
  raise exception 'TEST REPORT (rolled back): % passed, % failed%', pass, fail, r;
end $$;
