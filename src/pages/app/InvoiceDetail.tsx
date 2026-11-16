import { ArrowLeft, Ban, Download, Flag, Loader2, Mail, Plus, Send, Trash2, Wallet } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { ErrorState, PageHeader, StatusBadge, TableSkeleton } from "@/components/layout/Page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/misc";
import { q, useQuery } from "@/hooks/use-query";
import { useCurrentBusiness } from "@/lib/business";
import { friendlyError } from "@/lib/errors";
import { fmtDateTime, fmtPlainDate, fromMinor, idemKey, money, timeAgo, toMinor, WORKFLOW_LABEL } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { AutomationLog, Invoice, InvoiceItem, Payment, PaymentMethod, Service } from "@/lib/types";

export async function openInvoicePdf(invoiceId: string) {
  const win = window.open("", "_blank");
  try {
    const { data, error } = await supabase.functions.invoke("invoice-pdf", { body: { invoice_id: invoiceId } });
    if (error) throw error;
    if (!data?.url) throw new Error("No PDF link returned");
    if (win) win.location.href = data.url; else window.location.href = data.url;
  } catch (e) {
    win?.close();
    toast.error(friendlyError(e));
  }
}

function PaymentDialog({ invoice, onClose, onSaved }: { invoice: Invoice; onClose: () => void; onSaved: () => void }) {
  const balance = invoice.total_minor - invoice.amount_paid_minor;
  const [amount, setAmount] = useState(fromMinor(balance));
  const [method, setMethod] = useState<PaymentMethod>("upi");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [key] = useState(() => idemKey("pay"));
  const minor = toMinor(amount);
  const valid = minor !== null && minor > 0 && minor <= balance;
  async function save() {
    if (!valid) return;
    setBusy(true);
    try {
      // Idempotency key: a double click or network retry cannot record the same payment twice.
      const { error } = await supabase.from("payments").insert({
        business_id: invoice.business_id, invoice_id: invoice.id, amount_minor: minor, method, reference: reference.trim() || null, idempotency_key: key,
      });
      if (error && error.code !== "23505") throw error;
      toast.success("Payment recorded");
      onSaved(); onClose();
    } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(false); }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record payment</DialogTitle>
          <DialogDescription>Outstanding balance: {money(balance, invoice.currency)}. The invoice status updates automatically from recorded payments.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={`Amount (${invoice.currency})`} hint={minor !== null && minor > balance ? "More than the balance" : undefined}>
            <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!valid} />
          </Field>
          <Field label="Method">
            <NativeSelect value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
              <option value="upi">UPI</option><option value="cash">Cash</option><option value="card">Card</option><option value="bank_transfer">Bank transfer</option><option value="other">Other</option>
            </NativeSelect>
          </Field>
        </div>
        <Field label="Reference (optional)"><Input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={100} placeholder="UPI txn id, receipt no…" /></Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={!valid || busy}>{busy && <Loader2 className="animate-spin" />} Record {minor ? money(minor, invoice.currency) : ""}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function InvoiceDetail() {
  const { id } = useParams();
  const { business, isOwner, canRecordPayments } = useCurrentBusiness();
  const [paying, setPaying] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [addService, setAddService] = useState("");
  const { data, loading, error, reload } = useQuery(async () => {
    const invoice = (await q(supabase.from("invoices").select("*, customers(id, full_name, email)").eq("id", id!).maybeSingle())) as Invoice | null;
    if (!invoice) throw new Error("NOT_FOUND");
    const [items, payments, services, logs] = await Promise.all([
      q(supabase.from("invoice_items").select("*").eq("invoice_id", invoice.id).order("id")),
      q(supabase.from("payments").select("*").eq("invoice_id", invoice.id).order("paid_at", { ascending: false })),
      q(supabase.from("services").select("*").eq("business_id", business.id).eq("is_active", true).order("name")),
      isOwner ? q(supabase.from("automation_logs").select("*").eq("workflow", "invoice_delivery").contains("metadata", { invoice_id: invoice.id }).order("created_at", { ascending: false }).limit(10)) : Promise.resolve([]),
    ]);
    return { invoice, items: items as InvoiceItem[], payments: payments as Payment[], services: services as Service[], logs: logs as AutomationLog[] };
  }, [id, business.id]);

  if (loading) return <Card><TableSkeleton rows={6} /></Card>;
  if (error || !data) return <ErrorState message={error ?? "Not found"} onRetry={reload} />;
  const { invoice: inv, items, payments } = data;
  const cur = inv.currency;
  const balance = inv.total_minor - inv.amount_paid_minor;
  const draft = inv.status === "draft";

  async function run(label: string, fn: () => PromiseLike<{ error: unknown }>, ok: string) {
    setBusy(label);
    try { const { error } = await fn(); if (error) throw error; toast.success(ok); reload(); }
    catch (e) { toast.error(friendlyError(e)); } finally { setBusy(null); }
  }
  const svc = data.services.find((s) => s.id === addService);

  return (
    <div>
      <Link to="/app/invoices" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> All invoices</Link>
      <PageHeader title={inv.invoice_number}
        description={<span className="flex flex-wrap items-center gap-2"><StatusBadge kind="invoice" status={inv.status} />{inv.is_disputed && <Badge variant="danger">Disputed</Badge>} {inv.customers?.full_name} · created {timeAgo(inv.created_at)}</span>}
        actions={
          <>
            {draft && isOwner && <Button disabled={!!busy || inv.total_minor <= 0} onClick={() => run("issue", () => supabase.from("invoices").update({ status: "issued" }).eq("id", inv.id), "Invoice issued")}><Send /> Issue invoice</Button>}
            {!draft && inv.status !== "cancelled" && <Button variant="outline" disabled={!!busy} onClick={() => run("email", () => supabase.rpc("request_invoice_email", { p_invoice_id: inv.id }), "Invoice email queued. Check its delivery status below.")}>{busy === "email" ? <Loader2 className="animate-spin" /> : <Mail />} Email to customer</Button>}
            <Button variant="outline" onClick={() => openInvoicePdf(inv.id)}><Download /> PDF</Button>
            {canRecordPayments && ["issued", "partially_paid", "overdue"].includes(inv.status) && <Button variant="glow" onClick={() => setPaying(true)}><Wallet /> Record payment</Button>}
          </>
        } />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Line items</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <THead><TR><TH>Description</TH><TH className="text-right">Qty</TH><TH className="text-right">Unit</TH><TH className="text-right">Discount</TH><TH className="text-right">Amount</TH>{draft && isOwner && <TH />}</TR></THead>
              <TBody>
                {items.map((it) => (
                  <TR key={it.id}>
                    <TD>{it.description}</TD><TD className="text-right">{it.quantity}</TD>
                    <TD className="text-right">{money(it.unit_price_minor, cur)}</TD>
                    <TD className="text-right">{it.discount_minor ? `−${money(it.discount_minor, cur)}` : "—"}</TD>
                    <TD className="text-right font-medium">{money(it.line_total_minor, cur)}</TD>
                    {draft && isOwner && <TD className="text-right"><Button variant="ghost" size="icon" aria-label="Remove line" onClick={() => run("del", () => supabase.from("invoice_items").delete().eq("id", it.id), "Line removed")}><Trash2 /></Button></TD>}
                  </TR>
                ))}
              </TBody>
            </Table>
            {draft && isOwner && (
              <div className="mt-3 flex gap-2">
                <NativeSelect value={addService} onChange={(e) => setAddService(e.target.value)} className="max-w-xs" aria-label="Service to add">
                  <option value="">Add a service line…</option>
                  {data.services.map((s) => <option key={s.id} value={s.id}>{s.name} · {money(s.price_minor, cur)}</option>)}
                </NativeSelect>
                <Button variant="outline" disabled={!svc} onClick={() => svc && run("add", () => supabase.from("invoice_items").insert({ business_id: inv.business_id, invoice_id: inv.id, service_id: svc.id, description: svc.name, quantity: 1, unit_price_minor: svc.price_minor }), "Line added")}><Plus /> Add</Button>
              </div>
            )}
            <div className="mt-6 ml-auto max-w-xs space-y-1.5 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span>{money(inv.subtotal_minor, cur)}</span></div>
              {inv.discount_minor > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Discounts</span><span>−{money(inv.discount_minor, cur)}</span></div>}
              <div className="flex justify-between"><span className="text-muted-foreground">Tax ({inv.tax_rate_bps / 100}%)</span><span>{money(inv.tax_minor, cur)}</span></div>
              <div className="flex justify-between border-t pt-1.5 text-base font-bold"><span>Total</span><span>{money(inv.total_minor, cur)}</span></div>
              <div className="flex justify-between text-emerald-600"><span>Paid</span><span>{money(inv.amount_paid_minor, cur)}</span></div>
              <div className="flex justify-between rounded-lg bg-indigo-50 px-2 py-1.5 font-semibold text-indigo-900"><span>Balance due</span><span>{money(balance, cur)}</span></div>
            </div>
            <p className="mt-4 text-xs text-muted-foreground">All totals are calculated by PostgreSQL triggers. Billing fields cannot be edited directly.</p>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Details</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">Customer</span><span className="font-medium">{inv.customers?.full_name}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Email</span><span className="truncate">{inv.customers?.email ?? "—"}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Issued</span><span>{fmtPlainDate(inv.issue_date)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Due</span><span>{fmtPlainDate(inv.due_date)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Overdue reminders</span><span>{inv.overdue_reminders_sent}</span></div>
              {inv.notes && <p className="rounded-lg bg-muted p-2">{inv.notes}</p>}
              {isOwner && (
                <div className="flex flex-wrap gap-2 pt-2">
                  {["issued", "partially_paid", "overdue"].includes(inv.status) && (
                    <Button size="sm" variant="outline" disabled={!!busy} onClick={() => run("dispute", () => supabase.from("invoices").update({ is_disputed: !inv.is_disputed }).eq("id", inv.id), inv.is_disputed ? "Dispute cleared" : "Marked disputed: overdue reminders paused")}>
                      <Flag /> {inv.is_disputed ? "Clear dispute" : "Mark disputed"}
                    </Button>
                  )}
                  {["draft", "issued", "overdue"].includes(inv.status) && inv.amount_paid_minor === 0 && (
                    <Button size="sm" variant="outline" className="text-red-600" disabled={!!busy} onClick={() => confirm("Cancel this invoice?") && run("cancel", () => supabase.from("invoices").update({ status: "cancelled" }).eq("id", inv.id), "Invoice cancelled")}>
                      <Ban /> Cancel invoice
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Payments</CardTitle></CardHeader>
            <CardContent>
              {payments.length === 0 ? <p className="text-sm text-muted-foreground">No payments recorded. Sending an invoice never marks it paid.</p> : (
                <ul className="space-y-2">
                  {payments.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2 rounded-lg border p-2.5 text-sm">
                      <div className={p.is_void ? "text-muted-foreground line-through" : ""}>
                        <div className="font-semibold">{money(p.amount_minor, cur)} · {p.method.replace("_", " ")}</div>
                        <div className="text-xs text-muted-foreground">{fmtDateTime(p.paid_at, business.timezone)}{p.reference ? ` · ${p.reference}` : ""}</div>
                      </div>
                      {isOwner && !p.is_void && <Button size="sm" variant="ghost" onClick={() => confirm("Void this payment? This cannot be undone.") && run("void", () => supabase.from("payments").update({ is_void: true }).eq("id", p.id), "Payment voided")}>Void</Button>}
                      {p.is_void && <Badge variant="muted">Void</Badge>}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {isOwner && data.logs.length > 0 && (
            <Card>
              <CardHeader><CardTitle>Email & PDF automation</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                {data.logs.map((l) => (
                  <div key={l.id} className="flex items-center justify-between gap-2">
                    <span className="truncate">{WORKFLOW_LABEL[l.workflow]} · {timeAgo(l.created_at)}</span>
                    <StatusBadge kind="automation" status={l.status} />
                  </div>
                ))}
                <Link to="/app/automation" className="text-xs text-primary hover:underline">View delivery history →</Link>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
      {paying && <PaymentDialog invoice={inv} onClose={() => setPaying(false)} onSaved={reload} />}
    </div>
  );
}
