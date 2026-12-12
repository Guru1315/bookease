# LocalBiz Cloud

**Multi-tenant SaaS for appointment-based local businesses**: salons, barbershops, tutors, repair shops and consultants.
Online booking, staff calendars, customers, PDF invoices, payments, analytics and **fully native cloud automation**
(no n8n / Zapier / Make): PostgreSQL triggers + **Supabase Cron** → **Supabase Edge Functions** → **Resend** for real email.

> Cloud Computing course project. It demonstrates *Unit III: Access to Cloud* (see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)).

| Layer | Technology |
|---|---|
| Frontend | React 18 · TypeScript · Tailwind CSS v4 · shadcn/ui (Radix) · Framer Motion · Recharts |
| Hosting | Cloudflare Pages (global CDN, security headers in `public/_headers`) |
| Auth | Supabase Auth, Google OAuth 2.0 with PKCE |
| Database | Supabase PostgreSQL 17 with Row Level Security on every table |
| Backend logic | Supabase Edge Functions (Deno) + PostgreSQL functions/triggers |
| Scheduling | Supabase Cron (`pg_cron`) + `pg_net` |
| Storage | Supabase Storage, private `invoices` bucket with signed URLs |
| Email | Resend API (idempotent sends, Svix-verified delivery webhooks) |
| Secrets | Supabase Vault + Edge Function secrets (never in the browser) |

## Architecture

```mermaid
flowchart LR
  B[Browser · React SPA<br/>Cloudflare Pages] -- HTTPS + JWT --> API[Supabase REST / RPC<br/>PostgREST]
  B -- OAuth PKCE --> AUTH[Supabase Auth · Google]
  B -- JWT --> PDF[Edge Fn: invoice-pdf]
  API --> DB[(PostgreSQL + RLS)]
  DB -- trigger: outbox row --> NET[pg_net]
  CRON[Supabase Cron · pg_cron] --> DB
  CRON --> NET
  NET -- x-automation-secret (Vault) --> EF[Edge Functions<br/>6 automation workers]
  EF -- claim / finish RPC --> DB
  EF -- PDF --> ST[(Storage · private bucket)]
  EF -- Idempotency-Key --> RS[Resend API]
  RS -- Svix-signed webhook --> WH[Edge Fn: resend-webhook] --> DB
```

**Exactly-once automation (transactional outbox):** every business event writes an `automation_logs` row *in the same
transaction* (unique `dedupe_key`). `pg_net` pings the Edge Function after commit. The function *leases* the event
(`automation_claim_*`), re-reads authoritative data, does the side effect with a stable **Resend Idempotency-Key**, and
records the result (`automation_finish`). Transient failures retry with exponential backoff (2, 4, 8, 16 min, 5 attempts);
then the administrator is alerted. A 5-minute sweeper re-dispatches anything a webhook missed.

## Features

- **Roles**: SaaS administrator, business owner, staff (with billing / payment permissions), customer, all enforced by RLS.
- **Booking**: public page `/b/:slug`, live slots from `get_available_slots`, race-safe double-booking prevention
  (PostgreSQL `EXCLUDE USING gist` constraint), idempotent bookings, per-business timezone.
- **Appointments**: week calendar + list, confirm / complete / no-show / cancel / reschedule, full status history.
- **Billing**: invoices numbered per business, server-computed subtotal / discount / tax / total in integer minor units,
  draft → issued → partially paid → paid / overdue / cancelled, tamper-proof billing fields, idempotent payments,
  overpayment prevention, PDF generation, invoices are **never** marked paid by sending email.
- **Automation** (6 Edge Functions): confirmation (+ cancellation / reschedule), 24h & 1h reminders,
  invoice generation & delivery, overdue follow-ups, daily business report, error monitoring.
- **Analytics**: today, upcoming, completed / cancelled, collected vs. invoiced, outstanding / overdue,
  service performance, 12-month trend, email delivery & automation health.
- **SaaS plans**: Free / Pro limits enforced by DB triggers; Pro trial (no live payment gateway yet).
- **Admin console**: all businesses, suspend / activate, cron job status with manual run, failures.

## Project structure

```
src/                       React app (pages/, components/, lib/)
supabase/migrations/       SQL migrations 18-22 (native automation, workflows, features, cron)
supabase/functions/        Edge Function sources (TypeScript, shared modules in _shared/)
supabase/tests/            End-to-end SQL test (runs in a rolled-back transaction)
scripts/security-tests.mjs Black-box API security checks against the live project
public/_headers, _redirects  Cloudflare Pages security headers + SPA routing
docs/                      Architecture, deployment and testing guides
```

## Quick start (local)

```bash
npm install
```

```bash
cp .env.example .env.local
```

Fill `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (public values), then:

```bash
npm run dev
```

Open http://localhost:5173. Full setup (Google OAuth, Resend, Cloudflare, GitHub): **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**.

## Tests

| Test | How | Result |
|---|---|---|
| Database end-to-end (tenant isolation, double booking, idempotency, billing, plan limits, staff permissions, retries, cron) | `supabase/tests/integration_test.sql` in the SQL editor | 44 / 44 pass |
| Public API security (anon key only) | `npm run test:security` | 29 / 29 pass |
| Live pipeline: trigger → pg_net → Edge Function → claim → PDF → Storage → Resend | see [docs/TESTING.md](docs/TESTING.md) | verified |

## This Project Is Still In Progress Soon May Complete.....

## Free-tier notes

Supabase Free: 500 MB DB, 1 GB storage, 500k Edge Function invocations / month, projects pause after 7 days of
inactivity. Resend Free: 3,000 emails / month, 100 / day, and only to your own address until a domain is verified.
Cloudflare Pages Free: unlimited static requests, 500 builds / month. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#costs--quotas).
