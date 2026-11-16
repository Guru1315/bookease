// Workflow 4: daily (business-local) overdue follow-ups with configurable interval and maximum.
// The claim re-checks the LATEST invoice & payment state right before sending.
import { signedInvoiceUrl, storeInvoicePdf } from "../_shared/pdf.ts";
import { serveWorker } from "../_shared/runner.ts";
import { sendEmail } from "../_shared/resend.ts";
import { type InvoiceDoc, overdueReminder } from "../_shared/templates.ts";

serveWorker({
  functionName: "send-overdue-payment-reminder",
  workflows: ["overdue_followup"],
  claimRpc: "automation_claim_overdue",
  async handle(claim) {
    const doc = claim.document as InvoiceDoc;
    const { path } = await storeInvoicePdf(doc); // refresh so the PDF shows the current balance
    const url = await signedInvoiceUrl(path, 60 * 60 * 24 * 7);
    const email = overdueReminder(doc, Number(claim.days_overdue), Number(claim.reminder_number), url);
    const sent = await sendEmail({
      businessId: claim.business_id as string, logId: claim.log_id, attempt: claim.attempt,
      template: "overdue_reminder", to: [doc.customer.email!], subject: email.subject, html: email.html, text: email.text,
      replyTo: doc.business.email, idempotencyKey: `localbiz:${claim.log_id}`,
    });
    // automation_finish(success) increments overdue_reminders_sent. It never marks the invoice paid.
    return { invoice_id: doc.id, reminder: claim.reminder_number, message_id: sent.messageId };
  },
});
