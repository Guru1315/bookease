# Testing

## 1. Database end-to-end test: 44 / 44 pass

`supabase/tests/integration_test.sql` creates four throw-away users (two owners, a customer, a staff member), acts as each
of them by setting JWT claims, and checks: tenant isolation (read/write/RPC), double-booking rejection, idempotent
bookings & invoices & payments, server-side pricing, tamper-proof totals, overpayment, plan limits, staff permissions,
customer visibility, outbox creation, lease/backoff/retry, invoice-exactly-once, dashboard money separation and all 6
cron wrappers. It ends with `RAISE EXCEPTION`, so **everything is rolled back** and the report is the error message.

## 2. Public API security test: 29 / 29 pass

```bash
npm run test:security
```

On networks that intercept TLS or prefer IPv6, run it as
`NODE_OPTIONS="--use-system-ca --dns-result-order=ipv4first" node scripts/security-tests.mjs`.

## 3. Live automation pipeline (verified 16 Nov 2026)

| Step | Evidence |
|---|---|
| Booking committed → outbox row | `automation_logs` `appointment_confirmation` pending |
| pg_net → Edge Function, Vault-secret auth | `net._http_response` HTTP 200 from `send-appointment-confirmation` |
| Claim + authoritative data + email attempt | `email_delivery_logs` row created |
| Missing key handled as transient | status `retrying`, `next_attempt_at` +2 min |
| Completion → invoice once → PDF → private Storage | `INV-2026-00001`, issued, ₹942.82 (₹799 + 18%), PDF 2.3 KB stored in < 1 s |

## 4. Manual test script (UI)

1. Sign in with Google → create a business → add services (or use templates).
2. Open `/b/<slug>` in a private window → pick a slot → sign in → confirm. Check the confirmation email.
3. In **Appointments**, open the booking → **Reschedule** (customer gets the new-time email) → **Mark completed**
   (invoice + PDF email arrive automatically).
4. **Invoices** → open the invoice → **Record payment** twice (partial then full); status goes partially paid → paid.
5. Try booking the same slot from two browsers at once: one succeeds, the other gets "That time was just taken".
6. Second Google account: create another business and confirm none of the first business's data is visible, even by
   pasting its invoice URL (`/app/invoices/<id>` shows "Not found").
7. **/admin** → run `appointment-reminders` / `failure-monitor` manually and watch `automation_jobs`.
8. Duplicate events: run `select private.dispatch_automation('<log id>')` twice for a sent email; the second run returns
   `not_claimed` and no second email is sent.
