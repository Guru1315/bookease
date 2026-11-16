// Resend delivery webhooks (Svix-signed). Updates email_delivery_logs with the provider-reported
// lifecycle (delivered, bounced, complained, ...). Duplicate deliveries are ignored via processed_events.
import { admin, config, json, scrub } from "../_shared/core.ts";

const TOLERANCE_SECONDS = 5 * 60;

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function verifySvix(secret: string, id: string, timestamp: string, body: string, signatureHeader: string): Promise<boolean> {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > TOLERANCE_SECONDS) return false;
  const key = await crypto.subtle.importKey("raw", b64ToBytes(secret.replace(/^whsec_/, "")),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${body}`));
  const expected = btoa(String.fromCharCode(...new Uint8Array(mac)));
  return signatureHeader.split(" ").some((part) => {
    const [version, sig] = part.split(",");
    return version === "v1" && !!sig && timingSafeEqual(sig, expected);
  });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const secret = await config("resend_webhook_secret", "RESEND_WEBHOOK_SECRET");
  if (!secret) return json({ error: "Webhook secret not configured" }, 503);

  const id = req.headers.get("svix-id") ?? "";
  const timestamp = req.headers.get("svix-timestamp") ?? "";
  const signature = req.headers.get("svix-signature") ?? "";
  const raw = await req.text();
  if (!id || !timestamp || !signature || raw.length > 256_000) return json({ error: "Bad request" }, 400);
  if (!(await verifySvix(secret, id, timestamp, raw, signature))) return json({ error: "Invalid signature" }, 401);

  let evt: { type?: string; created_at?: string; data?: { email_id?: string; bounce?: { message?: string }; failed?: { reason?: string } } };
  try { evt = JSON.parse(raw); } catch { return json({ error: "Invalid JSON" }, 400); }
  if (!evt.type || !evt.data?.email_id) return json({ ignored: true });

  const { data, error } = await admin().rpc("email_apply_webhook", {
    p_event_id: id, p_event_type: evt.type, p_message_id: evt.data.email_id,
    p_occurred_at: evt.created_at ?? new Date().toISOString(),
    p_error: evt.data.bounce?.message ?? evt.data.failed?.reason ?? null,
  });
  if (error) {
    console.error("resend-webhook", scrub(error.message));
    return json({ error: "Processing failed" }, 500); // Resend/Svix retries non-2xx responses
  }
  return json({ ok: true, result: data });
});
