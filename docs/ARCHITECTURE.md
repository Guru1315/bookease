# Architecture & Unit III mapping

## Unit III: Access to Cloud, where each concept lives

| Concept | In LocalBiz Cloud |
|---|---|
| **Cloud infrastructure** | Supabase (AWS ap-south-1) for DB, auth, storage and functions; Cloudflare's global edge network for the web app |
| **Cloud clients** | Any browser (responsive React SPA, mobile-friendly); email clients receive responsive HTML emails |
| **Security** | Google OAuth 2.0 + PKCE, short-lived JWTs, PostgreSQL RLS on every table, column-level grants, SECURITY DEFINER RPCs with explicit authorization checks, Vault secrets, private storage + signed URLs, Svix webhook signatures, rate limits, CSP/HSTS headers, log scrubbing |
| **Networking** | HTTPS/TLS everywhere, CDN edge delivery, `pg_net` asynchronous HTTP from the database, CORS-controlled function endpoints |
| **Cloud services (XaaS)** | SaaS (the product itself), PaaS (Supabase), FaaS (Edge Functions), DBaaS (PostgreSQL), STaaS (Storage), email API (Resend) |
| **Platforms** | Supabase platform + Cloudflare Pages; Deno runtime at the edge |
| **Web applications** | Single-page React app with client-side routing, code-split per route |
| **Web APIs** | Auto-generated REST (PostgREST), RPC endpoints, Resend REST API, Edge Function HTTP endpoints, webhooks |
| **Browsers** | All modern browsers; `prefers-reduced-motion` respected; accessible Radix components |
| **Cloud storage** | Invoice PDFs at `invoices/{business_id}/{invoice_id}.pdf`, private, served by expiring signed links |
| **Cloud collaboration** | Owners and staff share live data; invitations; per-role permissions; customers self-serve bookings |
| **Standards** | HTTP/1.1+2, TLS 1.3, OAuth 2.0, OIDC, JWT, JSON, SQL, SMTP/MIME (via Resend), Svix/Standard Webhooks, cron syntax |
| **SaaS** | One multi-tenant deployment, tenant isolation by `business_id` + RLS, Free/Pro plans with enforced limits |
| **Application development** | Git, typed code (TypeScript), SQL migrations, automated DB + API security tests |

## Data model (main tables)

`profiles`, `businesses`, `business_members` (role + billing/payment permissions), `staff_invitations`, `business_hours`,
`staff_availability`, `services`, `customers`, `appointments` (exclusion constraint against overlaps),
`appointment_status_history`, `invoices`, `invoice_items` (generated line totals), `payments` (immutable, voidable),
`plan_limits`, `subscriptions`, `notification_preferences`, `automation_logs` (outbox + execution log),
`email_delivery_logs`, `automation_jobs` (cron runs), `processed_events` (webhook de-duplication).

Money is stored as `bigint` minor units (paise/cents). Tax uses basis points. All timestamps are `timestamptz`; each
business has an IANA timezone used for slots, reminders, reports and overdue checks.

## Native automation design

1. **Event capture**: triggers on `appointments` insert/update write an outbox row with a unique `dedupe_key`
   (`appt-confirm:<id>`, `appt-invoice:<id>`, `appt-resched:<id>:<epoch>` ...) in the same transaction.
2. **Dispatch**: `private.call_edge_function` → `net.http_post` with header `x-automation-secret` (from Vault). It runs
   only if the transaction commits.
3. **Authentication**: the function asks the DB (`automation_verify_secret`, service role only) to verify the header.
4. **Lease & re-validation**: `automation_claim_*` atomically increments attempts, sets a 2-min lease, honours backoff,
   and re-reads the current state. It returns `skip` with a reason if the email is no longer appropriate (cancelled,
   rescheduled, paid, preferences off ...).
5. **Side effect**: Resend call with `Idempotency-Key: localbiz:<log_id>`, plus a local check for an already-accepted message.
6. **Result**: `automation_finish(success | failed | permanent_failure)`. 429/5xx/network → retry; 4xx → permanent.
7. **Monitoring**: exhausted retries, cron failures, function crashes and provider bounces become `workflow_error` events,
   which `handle-automation-errors` emails to the platform admin. Alert emails never trigger alerts (no loops).
8. **Delivery truth**: status `accepted` only means Resend queued it; `delivered/bounced/complained` come from
   Svix-verified webhooks.

## Security checklist (implemented)

- Service-role key, Resend key, webhook secret: only in Edge Function env / Vault.
- Browser uses the publishable key; every table has RLS; anon can read only active businesses, active services and hours.
- Billing fields (totals, numbers, currency, tax) are writable only by triggers; status transitions validated.
- Payments: row-locked invoice, no overpayment, unique idempotency key, immutable except void.
- Cross-tenant references prevented by composite foreign keys `(id, business_id)`.
- Rate limits: booking cap, invite/plan/email-resend limits, PDF generation per user.
- Error messages scrubbed of emails and long tokens before storage.
