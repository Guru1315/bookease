// Shared runtime for LocalBiz Cloud Edge Functions (Deno).
// Privileged keys are read from the function environment only — never shipped to the browser.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";

export const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
export const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

let _admin: SupabaseClient | null = null;
export function admin(): SupabaseClient {
  if (!_admin) {
    _admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return _admin;
}

/** Client that acts AS the calling user, so PostgreSQL RLS decides what they can read. */
export function userClient(authHeader: string): SupabaseClient {
  return createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// ---------- Configuration: env var first, Supabase Vault fallback ----------
const configCache = new Map<string, string | null>();
export async function config(name: string, envName: string, fallback?: string): Promise<string | undefined> {
  const env = Deno.env.get(envName);
  if (env) return env;
  if (!configCache.has(name)) {
    const { data } = await admin().rpc("automation_get_config", { p_name: name });
    configCache.set(name, (data as string | null) ?? null);
  }
  return configCache.get(name) ?? fallback;
}

// ---------- Service-to-service authentication (pg_net / pg_cron -> function) ----------
export async function verifyAutomationRequest(req: Request): Promise<boolean> {
  const secret = req.headers.get("x-automation-secret");
  if (!secret || secret.length !== 64) return false;
  const { data, error } = await admin().rpc("automation_verify_secret", { p_secret: secret });
  return !error && data === true;
}

// ---------- Errors ----------
/** Will not succeed on retry (bad address, unverified domain, invalid payload). */
export class PermanentError extends Error {}
/** Might succeed later (rate limit, provider 5xx, network). */
export class TransientError extends Error {}

/** Strip anything that looks like an email address or a long token before it is stored. */
export function scrub(message: unknown): string {
  return String(message instanceof Error ? message.message : message ?? "")
    .replace(/[^\s@]+@[^\s@]+/g, "[email]")
    .replace(/[A-Za-z0-9_\-.]{32,}/g, "[redacted]")
    .slice(0, 300);
}

export async function reportFunctionError(fn: string, executionId: string, err: unknown, context: Record<string, unknown> = {}) {
  try {
    await admin().rpc("automation_log_error", {
      p_function: fn, p_execution_id: executionId, p_message: scrub(err), p_context: context,
    });
  } catch (_) { /* never throw from the error path */ }
}

// ---------- Formatting ----------
export function money(minor: number | string | null | undefined, currency = "INR"): string {
  const n = Number(minor ?? 0) / 100;
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(n);
  } catch {
    return `${currency} ${n.toFixed(2)}`;
  }
}
/** ASCII-safe money for PDF standard fonts (no currency symbols outside WinAnsi). */
export function moneyAscii(minor: number | string | null | undefined, currency = "INR"): string {
  const n = Number(minor ?? 0) / 100;
  return `${currency} ${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
export function fmtDateTime(iso: string, tz: string): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone: tz, dateStyle: "full", timeStyle: "short" }).format(new Date(iso));
}
export function fmtDate(iso: string, tz: string): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone: tz, weekday: "long", day: "numeric", month: "long", year: "numeric" })
    .format(new Date(iso));
}
export function fmtTime(iso: string, tz: string): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}
/** Calendar date (YYYY-MM-DD, no timezone shift) */
export function fmtPlainDate(d: string | null | undefined): string {
  if (!d) return "—";
  const [y, m, day] = d.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(y, m - 1, day)));
}
