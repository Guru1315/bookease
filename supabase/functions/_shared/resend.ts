// Resend Email API client with delivery logging, idempotency and error classification.
// An "accepted" response only means Resend queued the message. Delivery is confirmed
// later by the signed `resend-webhook` events (delivered / bounced / complained ...).
import { admin, config, PermanentError, scrub, TransientError } from "./core.ts";

export interface Attachment { filename: string; content: string /* base64 */ }

export interface SendEmailInput {
  businessId: string | null;
  logId: string | null;
  attempt: number;
  template: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string | null;
  attachments?: Attachment[];
  /** Stable per logical email (NOT per attempt) so a retry after a timeout cannot send twice. */
  idempotencyKey: string;
}

export interface SendEmailResult { messageId: string; emailLogId: string; alreadySent?: boolean }

const RESEND_URL = "https://api.resend.com/emails";

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const db = admin();

  // Our own duplicate guard: an earlier attempt for this automation event was already accepted.
  if (input.logId) {
    const { data: prior } = await db.from("email_delivery_logs")
      .select("id, provider_message_id")
      .eq("automation_log_id", input.logId)
      .eq("template", input.template)
      .not("provider_message_id", "is", null)
      .limit(1).maybeSingle();
    if (prior?.provider_message_id) {
      return { messageId: prior.provider_message_id, emailLogId: prior.id, alreadySent: true };
    }
  }

  const apiKey = await config("resend_api_key", "RESEND_API_KEY");
  const from = await config("email_from", "EMAIL_FROM", "LocalBiz Cloud <onboarding@resend.dev>");
  const recipients = input.to.map((t) => t.trim()).filter(Boolean);
  if (recipients.length === 0) throw new PermanentError("No recipient email address");

  const { data: emailLogId, error: logErr } = await db.rpc("email_log_attempt", {
    p_business_id: input.businessId, p_log_id: input.logId, p_template: input.template,
    p_recipient: recipients.join(","), p_subject: input.subject,
    p_idempotency_key: input.idempotencyKey, p_attempt: input.attempt,
  });
  if (logErr) throw new TransientError(`Could not record email attempt: ${logErr.message}`);

  if (!apiKey) {
    await db.rpc("email_log_result", { p_email_id: emailLogId, p_message_id: null, p_status: "failed",
      p_error: "RESEND_API_KEY is not configured" });
    // Configuration problem: retrying later is useful once the key is added
    throw new TransientError("RESEND_API_KEY is not configured");
  }

  let res: Response;
  try {
    res = await fetch(RESEND_URL, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": input.idempotencyKey.slice(0, 256),
      },
      body: JSON.stringify({
        from,
        to: recipients,
        subject: input.subject,
        html: input.html,
        text: input.text,
        reply_to: input.replyTo || undefined,
        attachments: input.attachments,
        tags: [{ name: "template", value: input.template.replace(/[^A-Za-z0-9_-]/g, "_") }],
      }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    await db.rpc("email_log_result", { p_email_id: emailLogId, p_message_id: null, p_status: "failed",
      p_error: `Network error: ${scrub(e)}` });
    throw new TransientError(`Network error calling Resend: ${scrub(e)}`);
  }

  const body = await res.json().catch(() => ({} as Record<string, unknown>));
  if (res.ok && typeof body.id === "string") {
    await db.rpc("email_log_result", { p_email_id: emailLogId, p_message_id: body.id, p_status: "accepted" });
    return { messageId: body.id, emailLogId };
  }

  const message = `Resend ${res.status}: ${scrub((body as { message?: string }).message ?? res.statusText)}`;
  await db.rpc("email_log_result", { p_email_id: emailLogId, p_message_id: null, p_status: "failed", p_error: message });
  // 429 and 5xx are worth retrying; 4xx (validation, unverified domain, bad recipient) are not.
  if (res.status === 429 || res.status >= 500) throw new TransientError(message);
  throw new PermanentError(message);
}

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
