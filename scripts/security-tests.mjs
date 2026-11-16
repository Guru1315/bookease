// LocalBiz Cloud - black-box security checks against the LIVE public API.
// Uses only the public (publishable) key, exactly like an attacker with the browser bundle would.
// Run: npm run test:security      (reads VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY from .env.local)
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
);
const URL_ = env.VITE_SUPABASE_URL;
const KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY;
const H = { apikey: KEY, "Content-Type": "application/json" };
let pass = 0, fail = 0;
const check = (name, ok, detail = "") => { ok ? pass++ : fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`); };

async function rest(path, init = {}) {
  const r = await fetch(`${URL_}/rest/v1/${path}`, { ...init, headers: { ...H, ...(init.headers ?? {}) } });
  let body = null; try { body = await r.json(); } catch { /* empty */ }
  return { status: r.status, body };
}

// 1. Anonymous users cannot read private tables
for (const t of ["customers", "appointments", "invoices", "invoice_items", "payments", "profiles", "automation_logs",
  "email_delivery_logs", "business_members", "staff_invitations", "subscriptions", "processed_events", "automation_jobs"]) {
  const r = await rest(`${t}?select=*&limit=5`);
  const leaked = Array.isArray(r.body) && r.body.length > 0;
  check(`anon cannot read ${t}`, !leaked, `HTTP ${r.status}, rows ${Array.isArray(r.body) ? r.body.length : "-"}`);
}

// 2. Public data IS readable (booking page works) but only active businesses
const biz = await rest("businesses?select=id,slug,is_active&limit=50");
check("anon can read active businesses (booking page)", biz.status === 200 && Array.isArray(biz.body));
check("anon sees no suspended businesses", Array.isArray(biz.body) && biz.body.every((b) => b.is_active));

// 3. Anonymous writes are rejected
const w1 = await rest("services", { method: "POST", body: JSON.stringify({ business_id: biz.body?.[0]?.id, name: "x", duration_minutes: 30, price_minor: 1 }) });
check("anon cannot insert services", w1.status >= 400, `HTTP ${w1.status}`);
const w2 = await rest(`businesses?id=eq.${biz.body?.[0]?.id ?? "00000000-0000-0000-0000-000000000000"}`, { method: "PATCH", body: JSON.stringify({ name: "hacked" }), headers: { Prefer: "return=representation" } });
check("anon cannot update businesses", w2.status >= 400 || (Array.isArray(w2.body) && w2.body.length === 0), `HTTP ${w2.status}`);

// 4. Privileged RPCs are not callable without auth
for (const [fn, args] of [
  ["automation_claim_invoice", { p_log_id: "00000000-0000-0000-0000-000000000000" }],
  ["automation_get_config", { p_name: "resend_api_key" }],
  ["automation_verify_secret", { p_secret: "x".repeat(64) }],
  ["admin_platform_overview", {}],
  ["create_business", { p_name: "x", p_slug: "xxx", p_timezone: "UTC" }],
  ["book_appointment", { p_business_id: "00000000-0000-0000-0000-000000000000", p_service_id: "00000000-0000-0000-0000-000000000000", p_starts_at: new Date().toISOString() }],
]) {
  const r = await rest(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) });
  check(`anon cannot call ${fn}`, r.status >= 400, `HTTP ${r.status}`);
}

// 5. Private storage bucket is not publicly listable/readable
const s = await fetch(`${URL_}/storage/v1/object/list/invoices`, { method: "POST", headers: { ...H, Authorization: `Bearer ${KEY}` }, body: JSON.stringify({ prefix: "", limit: 10 }) });
const sb = await s.json().catch(() => null);
check("anon cannot list invoice PDFs", !(Array.isArray(sb) && sb.length > 0), `HTTP ${s.status}`);

// 6. Edge Functions reject unauthenticated automation calls
for (const fn of ["send-appointment-confirmation", "generate-and-send-invoice", "handle-automation-errors"]) {
  const r = await fetch(`${URL_}/functions/v1/${fn}`, { method: "POST", headers: H, body: JSON.stringify({ sweep: true }) });
  check(`${fn} rejects calls without the service secret`, r.status === 401, `HTTP ${r.status}`);
}
const pdf = await fetch(`${URL_}/functions/v1/invoice-pdf`, { method: "POST", headers: H, body: JSON.stringify({ invoice_id: "00000000-0000-0000-0000-000000000000" }) });
check("invoice-pdf requires a signed-in user", pdf.status === 401, `HTTP ${pdf.status}`);
const wh = await fetch(`${URL_}/functions/v1/resend-webhook`, { method: "POST", headers: { "Content-Type": "application/json", "svix-id": "x", "svix-timestamp": String(Math.floor(Date.now() / 1000)), "svix-signature": "v1,AAAA" }, body: "{}" });
check("resend-webhook rejects unsigned/forged events", wh.status === 401 || wh.status === 503, `HTTP ${wh.status}`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
