// User-facing: generate the current PDF for an invoice and return a short-lived signed URL.
// Authorization is decided by PostgreSQL RLS: the invoice must be visible to the CALLER
// (owner / billing staff of that business, or the invoiced customer for non-draft invoices).
import { admin, corsHeaders, json, reportFunctionError, userClient } from "../_shared/core.ts";
import { signedInvoiceUrl, storeInvoicePdf } from "../_shared/pdf.ts";
import type { InvoiceDoc } from "../_shared/templates.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const recent = new Map<string, number[]>(); // per-instance rate limit: 20 PDFs / user / minute

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

  const execId = crypto.randomUUID();
  try {
    const body = await req.json().catch(() => ({}));
    const invoiceId = String(body.invoice_id ?? "");
    if (!UUID.test(invoiceId)) return json({ error: "Invalid invoice_id" }, 400);

    const client = userClient(auth);
    const { data: u } = await client.auth.getUser();
    if (!u?.user) return json({ error: "Unauthorized" }, 401);

    const now = Date.now();
    const hits = (recent.get(u.user.id) ?? []).filter((t) => now - t < 60_000);
    if (hits.length >= 20) return json({ error: "Too many requests" }, 429);
    recent.set(u.user.id, [...hits, now]);

    // RLS check as the caller — another tenant's id simply returns no row
    const { data: visible } = await client.from("invoices").select("id").eq("id", invoiceId).maybeSingle();
    if (!visible) return json({ error: "Not found" }, 404);

    const { data: doc, error } = await admin().rpc("automation_invoice_document", { p_invoice_id: invoiceId });
    if (error || !doc) throw new Error(error?.message ?? "Invoice document unavailable");
    const { path } = await storeInvoicePdf(doc as InvoiceDoc);
    const url = await signedInvoiceUrl(path, 300);
    return json({ url, number: (doc as InvoiceDoc).number });
  } catch (e) {
    console.error("invoice-pdf", e);
    await reportFunctionError("invoice-pdf", execId, e);
    return json({ error: "Could not generate PDF", execution_id: execId }, 500);
  }
});
