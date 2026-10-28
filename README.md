# BookEase – Multi-tenant Appointment & Billing SaaS

Cloud Computing course project (Unit III – Access to Cloud).
Small businesses sign up, get their own booking page and dashboard; customers book slots online.

## Quick start

1. **Database** – create a free Supabase project, open the SQL editor, paste and run `schema.sql`.
2. **Config** – `cp .env.example .env`, then fill in `DATABASE_URL` (Supabase → Project Settings → Database → Connection string) and a long random `JWT_SECRET`.
3. **Run**
   ```bash
   npm install
   npm start
   ```
4. Open http://localhost:3000
   - Register a business (e.g. subdomain `glamsalon`), add a service.
   - Customers book at http://localhost:3000/b/glamsalon
   - In production, point a wildcard DNS record (`*.yourdomain.com`) at the app so each tenant gets `glamsalon.yourdomain.com`.

## Deploy to Render (free)

1. Push this folder to a GitHub repository (`.env` is git-ignored, so your secrets stay out).
2. On render.com: **New → Blueprint**, pick the repo. Render reads `render.yaml`.
3. Fill in the secret values when asked: `DATABASE_URL`, `SUPABASE_SERVICE_KEY`, `N8N_SECRET`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`. `JWT_SECRET` is generated for you.
4. **Use the Supabase *Session pooler* connection string for `DATABASE_URL`** (Supabase → Connect → Session pooler). Render's free tier cannot reach Supabase's direct address (IPv6 only).
5. After deploy, your app is at `https://bookease.onrender.com` (or similar). Customers book at `/b/<subdomain>`.

Notes: the free plan sleeps after ~15 minutes idle (first request takes ~30 s to wake), so open the site a minute before a demo. Wildcard subdomains (`shop.yourdomain.com`) need a custom domain on a paid plan; the path-style `/b/<subdomain>` URLs work on the free plan.

## Deploy to Vercel (alternative to Render)

`api/index.js` exports the Express app as a serverless function and `vercel.json` routes every non-static request to it (files in `public/` are served directly).

1. Vercel dashboard: **Add New -> Project**, import the `bookease` GitHub repo. Leave the framework preset on **Other** and the build settings empty.
2. Under **Environment Variables** add: `DATABASE_URL`, `JWT_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `N8N_WEBHOOK_BASE`, `N8N_SECRET`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` (same meaning as in `.env.example`).
3. **`DATABASE_URL` must be Supabase's *Transaction pooler* string** (Supabase -> Connect -> Transaction pooler, port 6543). Serverless functions open many short connections, and the direct address is IPv6 only.
4. Deploy. Customers book at `https://<your-app>.vercel.app/b/<subdomain>`.

Serverless notes: each function instance keeps at most 2 database connections (`DB_POOL_MAX` overrides this); the first request after idle has a short cold start; and PDF invoices rely on `vercel.json` including pdfkit's font files, so test **Invoice PDF** once after deploying.

## Project layout

```
schema.sql            PostgreSQL schema (tenant_id on every table)
src/server.js         REST API (auth, services, slots, booking, dashboard)
src/auth.js           JWT creation/verification, role checks
src/billing.js        Razorpay order creation + signature verification + plan upgrade
src/invoices.js       PDF invoice generation + Supabase Storage upload/signed URLs
src/plans.js          Free / Pro / Business plan limits
api/index.js          Vercel serverless entry (exports the Express app)
vercel.json           Vercel routing and bundled files
render.yaml           Render blueprint
src/notify.js         Webhook calls to n8n
public/index.html     Owner signup, login, dashboard
public/book.html      Public customer booking page
```

## Invoices (cloud object storage)

Mark an appointment **Done** on the dashboard, then click **Invoice PDF**. The backend builds the PDF (pdfkit), uploads it to the private `invoices` bucket in Supabase Storage under `<tenant_id>/<invoice_id>.pdf`, and returns a signed URL that expires after 10 minutes. Set `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` in `.env` (the service_role key is secret: server-side only).

## Plan upgrades (Razorpay, test mode)

Owner clicks **Upgrade** -> `POST /api/billing/checkout` creates a Razorpay order (price comes from the server's `plans.js`, never the browser) and records it in `payments` -> Razorpay Checkout opens in the browser -> after payment the browser calls `POST /api/billing/verify` with the order id, payment id and signature -> the server recomputes the HMAC-SHA256 of `order_id|payment_id` with the key secret, and only if it matches does it mark the payment paid and switch the tenant's plan. Then it sends a `plan-upgraded` event to n8n.

Set `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` (test keys, start with `rzp_test_`) in `.env`. Test card: Razorpay lists test cards in its docs (use any future expiry and any CVV). No real money is charged in test mode.

## Key design points (for the report / viva)

- **Multi-tenancy**: shared database, shared schema, `tenant_id` on every row. The API takes `tenant_id` only from the verified JWT (owners) or the subdomain (public pages).
- **Double-booking prevention**: per-tenant advisory lock + overlap check inside one transaction, plus a unique index on (tenant_id, starts_at) as a backstop.
- **Plan limits**: Free = 20 bookings/month, enforced at booking time (HTTP 402 when exceeded).
- **Security**: bcrypt password hashes, signed JWTs, role checks, parameterized SQL, HTML escaping in the UI.
- **n8n integration**: the API POSTs events (`tenant-created`, `booking-created`, `appointment-completed`) to `N8N_WEBHOOK_BASE/<event>` with an `x-webhook-secret` header. Failures never block a booking.

## n8n webhook events

| Event | Payload highlights | Suggested workflow |
|---|---|---|
| `booking-created` | customerEmail, service, startsAt, business | Send confirmation email |
| `appointment-completed` | appointmentId, tenantId | Generate and email invoice |
| `tenant-created` | tenant, ownerEmail | Welcome email, notify admin |

## Roadmap

- [x] Phase 1: tenant signup, login, services, public booking, double-booking prevention, dashboard
- [x] Phase 2a: PDF invoices stored in a private Supabase Storage bucket (signed download links)
- [x] Phase 2b: test-mode Razorpay payment to upgrade a plan (signature-verified)
- [x] Phase 3a: n8n workflows: booking confirmation, hourly reminders
- [ ] Phase 3b: n8n payment webhook and daily owner summary
- [ ] Phase 4: revenue chart, branding, deployment, report
