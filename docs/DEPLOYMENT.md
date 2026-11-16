# Deployment & maintenance

Project: Supabase **Bookease** (`ubxrlpyuscwolgtrijfl`, region ap-south-1). Everything below is already applied to it
except the steps marked **(you)**.

## 1. Supabase

| Item | Status |
|---|---|
| All 26 migrations in `supabase/migrations/` (filenames = applied versions) | applied |
| 01-17: core schema, RLS, booking RPCs, billing (exported from history, personal data redacted) | applied earlier |
| 18-23: native automation, workflows, features, cron, alert guard, alert recipient | applied |
| Extensions `pg_cron`, `pg_net`, `btree_gist`, `pgcrypto`, `supabase_vault` | enabled |
| Vault secret `automation_secret` (64 hex chars, generated in-database) | created |
| Private bucket `invoices` (PDF only, 5 MB) + RLS policy | configured |
| 8 Edge Functions | deployed |
| 7 cron jobs (`select jobname, schedule from cron.job;`) | scheduled |

> Migrations 10, 12 and 16 originally contained an n8n webhook URL and an email address; the exported files show
> `<redacted-...>` placeholders instead. n8n is no longer used (migration 18 deletes those settings).
> For a fresh project, run the files in order (`npx supabase db push`), then set `admin_alert_email` and the Vault secrets.

### Redeploying Edge Functions (CLI)

```bash
npx supabase login
```

```bash
npx supabase functions deploy --use-api --project-ref ubxrlpyuscwolgtrijfl --no-verify-jwt
```

All automation functions authenticate callers themselves (shared Vault secret, Svix signature, or user JWT + RLS), so
JWT verification at the gateway is turned off for them.

### Cron schedule

| Job | Schedule | What it does |
|---|---|---|
| `localbiz-appointment-reminders` | every 15 min | queue due 24h/1h reminders, dispatch |
| `localbiz-overdue-invoices` | hourly (:05) | mark overdue; each invoice handled at most once per **business-local day**, 09:00-15:00 local |
| `localbiz-daily-reports` | every 15 min | send each business's report within 3h after its configured local time |
| `localbiz-failure-monitor` | every 10 min | alert admin about exhausted retries / bounced emails |
| `localbiz-outbox-sweeper` | every 5 min | re-dispatch missed or backed-off events |
| `localbiz-automation-cleanup` | daily 03:30 UTC | retention: success 90d, failed 180d, jobs 30d |
| `localbiz-cron-history-prune` | daily 04:00 UTC | prune `cron.job_run_details` > 7 days |

Every run is recorded in `public.automation_jobs` (visible in **/admin**, where a job can also be run manually).

## 2. Google OAuth (already enabled on the project)

1. Google Cloud Console → APIs & Services → Credentials → OAuth client (Web).
2. Authorised redirect URI: `https://ubxrlpyuscwolgtrijfl.supabase.co/auth/v1/callback`.
3. Supabase Dashboard → Authentication → Providers → Google: paste client ID/secret.
4. **(you)** Supabase → Authentication → URL Configuration:
   - Site URL: your Pages URL, e.g. `https://localbiz-cloud.pages.dev`
   - Redirect URLs: `http://localhost:5173/**` and `https://localbiz-cloud.pages.dev/**`

## 3. Resend (real email)

1. Create an API key at resend.com → API Keys (Sending access).
2. Store it **server-side only**, either way:
   - Edge Function secret: Dashboard → Edge Functions → Secrets → `RESEND_API_KEY`, or
     `npx supabase secrets set RESEND_API_KEY=re_... --project-ref ubxrlpyuscwolgtrijfl`
   - or Vault (SQL editor): `select vault.create_secret('re_...', 'resend_api_key');`
3. Sender: by default `LocalBiz Cloud <onboarding@resend.dev>`, which Resend only delivers to **your own account
   email**. To email real customers, verify a domain (Resend → Domains → add DNS records SPF/DKIM/DMARC), then set
   `EMAIL_FROM="LocalBiz Cloud <notifications@yourdomain.com>"` (secret or Vault `email_from`).
4. Delivery webhooks: Resend → Webhooks → endpoint
   `https://ubxrlpyuscwolgtrijfl.supabase.co/functions/v1/resend-webhook`, events `email.*`.
   Copy the signing secret (`whsec_...`) to `RESEND_WEBHOOK_SECRET` (or Vault `resend_webhook_secret`).
5. Emails that failed while no key was configured are already queued and are sent automatically by the retry/sweeper.

## 4. Cloudflare Pages **(you)**

```bash
npx wrangler login
```

```bash
npm run build
```

```bash
npx wrangler pages deploy dist --project-name localbiz-cloud
```

Then set build-time variables in Pages → Settings → Environment variables (only needed for Git-connected builds):
`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`. Build command `npm run build`, output `dist`.
`public/_redirects` enables SPA routing; `public/_headers` sets CSP, HSTS, X-Frame-Options and more.

Finally point emails at the live site (SQL editor):

```sql
update private.settings set value = 'https://localbiz-cloud.pages.dev' where key = 'app_url';
```

## 5. GitHub **(you)**

```bash
git remote add origin https://github.com/<you>/localbiz-cloud.git
```

```bash
git push -u origin main
```

`.env.local`, `node_modules`, `dist` and generated function bundles are git-ignored. No secrets are committed.
Optionally connect the repo in Cloudflare Pages for automatic deploys on push.

## 6. Becoming platform administrator

The address in `private.settings.platform_admin_emails` becomes admin on first Google sign-in (already set to the
project owner's alert address). To add another admin: `update public.profiles set is_platform_admin = true where email = '...';`

## Costs & quotas

| Service | Free tier | Watch out for |
|---|---|---|
| Supabase | 500 MB DB, 1 GB storage, 5 GB egress, 500k function invocations | project pauses after 7 days idle; cron jobs use ~15k invocations/month only when work exists |
| Resend | 3,000 emails/month, 100/day | unverified domain → only your own inbox |
| Cloudflare Pages | unlimited requests, 500 builds/month | none for this app |
| Google OAuth | free | consent screen must be published for non-test users |

## Maintenance checklist

- Weekly: check **/admin** for failed jobs, failed automations and bounced emails.
- After changing SQL: add a new migration file and run the advisors (Dashboard → Advisors).
- Rotate the automation secret: `select vault.update_secret((select id from vault.secrets where name='automation_secret'), encode(extensions.gen_random_bytes(32),'hex'));` (no redeploy needed: functions read it from Vault).
- Payments gateway (future): add a webhook function that records payments with an idempotency key; never mark paid on redirect.
