// Workflow 5: business-local daily report to every active owner.
import { config } from "../_shared/core.ts";
import { serveWorker } from "../_shared/runner.ts";
import { sendEmail } from "../_shared/resend.ts";
import { type DailyMetrics, dailyReport } from "../_shared/templates.ts";

serveWorker({
  functionName: "send-daily-business-report",
  workflows: ["daily_report"],
  claimRpc: "automation_claim_daily_report",
  async handle(claim) {
    const appUrl = (await config("app_url", "APP_URL", "http://localhost:5173"))!.replace(/\/$/, "");
    const b = claim.business as { name: string; timezone: string; currency: string; slug: string };
    const email = dailyReport(b, claim.report_date as string, claim.metrics as DailyMetrics, appUrl);
    const sent = await sendEmail({
      businessId: claim.business_id as string, logId: claim.log_id, attempt: claim.attempt,
      template: "daily_report", to: claim.to_emails as string[], subject: email.subject, html: email.html, text: email.text,
      idempotencyKey: `localbiz:${claim.log_id}`,
    });
    return { message_id: sent.messageId };
  },
});
