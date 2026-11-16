// Workflow 6: notify the platform administrator about failed functions, cron jobs,
// exhausted retries and provider-reported delivery failures. Messages are scrubbed in SQL.
import { config } from "../_shared/core.ts";
import { serveWorker } from "../_shared/runner.ts";
import { sendEmail } from "../_shared/resend.ts";
import { adminAlert, type AlertClaim } from "../_shared/templates.ts";

serveWorker({
  functionName: "handle-automation-errors",
  workflows: ["workflow_error"],
  claimRpc: "automation_claim_alert",
  async handle(claim) {
    const appUrl = (await config("app_url", "APP_URL", "http://localhost:5173"))!.replace(/\/$/, "");
    const email = adminAlert(claim as unknown as AlertClaim, appUrl);
    const sent = await sendEmail({
      businessId: null, logId: claim.log_id, attempt: claim.attempt, template: "admin_alert",
      to: claim.to_emails as string[], subject: email.subject, html: email.html, text: email.text,
      idempotencyKey: `localbiz:${claim.log_id}`,
    });
    return { message_id: sent.messageId };
  },
});
