// Workflow 3: appointment completed (or "Email invoice" clicked) -> invoice created exactly once in
// PostgreSQL with server-side totals -> PDF -> private Storage -> signed link + attachment -> Resend.
import { signedInvoiceUrl, storeInvoicePdf } from "../_shared/pdf.ts";
import { serveWorker } from "../_shared/runner.ts";
import { sendEmail, toBase64 } from "../_shared/resend.ts";
import { type InvoiceDoc, invoiceDelivery } from "../_shared/templates.ts";

serveWorker({
  functionName: "generate-and-send-invoice",
  workflows: ["invoice_delivery"],
  claimRpc: "automation_claim_invoice",
  async handle(claim) {
    const doc = claim.document as InvoiceDoc;
    const { path, bytes } = await storeInvoicePdf(doc);
    if (!claim.send_email) {
      return { invoice_id: doc.id, pdf_path: path, email: "not_sent", reason: claim.no_email_reason };
    }
    const url = await signedInvoiceUrl(path, 60 * 60 * 24 * 7); // 7-day signed link to the private object
    const email = invoiceDelivery(doc, url);
    const sent = await sendEmail({
      businessId: claim.business_id as string, logId: claim.log_id, attempt: claim.attempt,
      template: "invoice_delivery", to: [doc.customer.email!], subject: email.subject, html: email.html, text: email.text,
      replyTo: doc.business.email, idempotencyKey: `localbiz:${claim.log_id}`,
      attachments: [{ filename: `${doc.number}.pdf`, content: toBase64(bytes) }],
    });
    // Sending an invoice never changes its paid status; only recorded payments do.
    return { invoice_id: doc.id, pdf_path: path, message_id: sent.messageId, duplicate: sent.alreadySent ?? false };
  },
});
