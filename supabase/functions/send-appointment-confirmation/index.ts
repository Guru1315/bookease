// Workflow 1 (+ cancellation & rescheduling emails).
// Triggered by PostgreSQL triggers on public.appointments through pg_net; swept by pg_cron.
import { config } from "../_shared/core.ts";
import { serveWorker } from "../_shared/runner.ts";
import { sendEmail } from "../_shared/resend.ts";
import { type ApptSnapshot, appointmentCancellation, appointmentConfirmation, appointmentRescheduled } from "../_shared/templates.ts";

serveWorker({
  functionName: "send-appointment-confirmation",
  workflows: ["appointment_confirmation", "appointment_cancellation", "appointment_rescheduled"],
  claimRpc: "automation_claim_appointment_email",
  async handle(claim) {
    const a = claim.appointment as ApptSnapshot;
    const appUrl = (await config("app_url", "APP_URL", "http://localhost:5173"))!.replace(/\/$/, "");
    const wf = claim.workflow as string;
    const email = wf === "appointment_cancellation" ? appointmentCancellation(a, appUrl)
      : wf === "appointment_rescheduled" ? appointmentRescheduled(a, (claim.old_starts_at as string) ?? null, appUrl)
      : appointmentConfirmation(a, appUrl);
    const sent = await sendEmail({
      businessId: claim.business_id as string, logId: claim.log_id, attempt: claim.attempt,
      template: wf, to: [a.customer.email], subject: email.subject, html: email.html, text: email.text,
      replyTo: a.business.email, idempotencyKey: `localbiz:${claim.log_id}`,
    });
    return { message_id: sent.messageId, duplicate: sent.alreadySent ?? false };
  },
});
