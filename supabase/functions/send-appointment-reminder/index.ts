// Workflow 2: 24-hour and 1-hour reminders. pg_cron (every 15 min) queues due reminders,
// keyed by appointment + hours-before + start time, so a rescheduled appointment gets fresh ones.
import { config } from "../_shared/core.ts";
import { serveWorker } from "../_shared/runner.ts";
import { sendEmail } from "../_shared/resend.ts";
import { type ApptSnapshot, appointmentReminder } from "../_shared/templates.ts";

serveWorker({
  functionName: "send-appointment-reminder",
  workflows: ["appointment_reminder"],
  claimRpc: "automation_claim_reminder",
  async handle(claim) {
    const a = claim.appointment as ApptSnapshot;
    const appUrl = (await config("app_url", "APP_URL", "http://localhost:5173"))!.replace(/\/$/, "");
    const email = appointmentReminder(a, Number(claim.hours_before), appUrl);
    const sent = await sendEmail({
      businessId: claim.business_id as string, logId: claim.log_id, attempt: claim.attempt,
      template: `appointment_reminder_${claim.hours_before}h`, to: [a.customer.email], subject: email.subject,
      html: email.html, text: email.text, replyTo: a.business.email, idempotencyKey: `localbiz:${claim.log_id}`,
    });
    return { message_id: sent.messageId, duplicate: sent.alreadySent ?? false };
  },
});
