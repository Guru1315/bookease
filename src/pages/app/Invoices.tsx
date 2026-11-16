import { FileText, Loader2, Plus, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageHeader, StatusBadge, TableSkeleton } from "@/components/layout/Page";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/misc";
import { q, useQuery } from "@/hooks/use-query";
import { useCurrentBusiness } from "@/lib/business";
import { friendlyError } from "@/lib/errors";
import { fmtPlainDate, idemKey, INVOICE_STATUS, money, toMinor } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { Customer, Invoice, Service } from "@/lib/types";

interface Line { serviceId: string; description: string; price: string; quantity: string; discount: string }
const emptyLine = (): Line => ({ serviceId: "", description: "", price: "", quantity: "1", discount: "" });

function NewInvoiceDialog({ onClose }: { onClose: () => void }) {
  const { business } = useCurrentBusiness();
  const navigate = useNavigate();
  const { data } = useQuery(async () => ({
    customers: (await q(supabase.from("customers").select("id, full_name, email").eq("business_id", business.id).order("full_name"))) as Customer[],
    services: (await q(supabase.from("services").select("*").eq("business_id", business.id).order("name"))) as Service[],
  }), [business.id]);
  const [customerId, setCustomerId] = useState("");
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [key] = useState(() => idemKey("manual-inv"));

  const parsed = lines.map((l) => {
    const svc = data?.services.find((s) => s.id === l.serviceId);
    const qty = Math.max(1, Math.min(1000, Number(l.quantity) || 0));
    const unit = svc ? svc.price_minor : toMinor(l.price);
    const disc = l.discount ? toMinor(l.discount) : 0;
    const ok = (svc || (l.description.trim() && unit !== null)) && disc !== null && Number.isInteger(Number(l.quantity)) && Number(l.quantity) >= 1 && (disc ?? 0) <= (unit ?? 0) * qty;
    return { svc, qty, unit: unit ?? 0, disc: disc ?? 0, ok };
  });
  const subtotal = parsed.reduce((s, p) => s + p.unit * p.qty - p.disc, 0);
  const valid = customerId && parsed.every((p) => p.ok);

  async function create() {
    if (!valid) return;
    setBusy(true);
    try {
      const items = lines.map((l, i) => parsed[i].svc
        ? { service_id: l.serviceId, quantity: parsed[i].qty, discount_minor: parsed[i].disc }
        : { description: l.description.trim(), unit_price_minor: parsed[i].unit, quantity: parsed[i].qty, discount_minor: parsed[i].disc });
      const id = await q(supabase.rpc("create_manual_invoice", { p_business_id: business.id, p_customer_id: customerId, p_items: items, p_notes: notes || null, p_idempotency_key: key }));
      toast.success("Draft invoice created");
      navigate(`/app/invoices/${id}`);
    } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(false); }
  }
  const set = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>New invoice</DialogTitle>
          <DialogDescription>Service lines are always priced from your service list on the server. Tax ({business.tax_rate_bps / 100}%) and totals are calculated by the database.</DialogDescription>
        </DialogHeader>
        <Field label="Customer">
          <NativeSelect value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
            <option value="">Select a customer…</option>
            {data?.customers.map((c) => <option key={c.id} value={c.id}>{c.full_name}{c.email ? ` · ${c.email}` : ""}</option>)}
          </NativeSelect>
        </Field>
        <div className="space-y-2">
          {lines.map((l, i) => (
            <div key={i} className="grid grid-cols-12 items-end gap-2 rounded-lg border p-2">
              <Field label="Item" className="col-span-12 sm:col-span-4">
                <NativeSelect value={l.serviceId} onChange={(e) => set(i, { serviceId: e.target.value })}>
                  <option value="">Custom line…</option>
                  {data?.services.map((s) => <option key={s.id} value={s.id}>{s.name} · {money(s.price_minor, business.currency)}</option>)}
                </NativeSelect>
              </Field>
              {!l.serviceId ? (
                <>
                  <Field label="Description" className="col-span-7 sm:col-span-3"><Input value={l.description} onChange={(e) => set(i, { description: e.target.value })} maxLength={300} /></Field>
                  <Field label="Unit price" className="col-span-5 sm:col-span-2"><Input inputMode="decimal" value={l.price} onChange={(e) => set(i, { price: e.target.value })} placeholder="0.00" /></Field>
                </>
              ) : <div className="col-span-12 self-center text-sm text-muted-foreground sm:col-span-5">{money(parsed[i].unit, business.currency)} each (from service)</div>}
              <Field label="Qty" className="col-span-4 sm:col-span-1"><Input type="number" min={1} max={1000} value={l.quantity} onChange={(e) => set(i, { quantity: e.target.value })} /></Field>
              <Field label="Discount" className="col-span-6 sm:col-span-1"><Input inputMode="decimal" value={l.discount} onChange={(e) => set(i, { discount: e.target.value })} placeholder="0" /></Field>
              <Button variant="ghost" size="icon" className="col-span-2 sm:col-span-1" disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((_, k) => k !== i))} aria-label="Remove line"><Trash2 /></Button>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => setLines((ls) => [...ls, emptyLine()])} disabled={lines.length >= 50}><Plus /> Add line</Button>
        </div>
        <Field label="Notes (printed on invoice)"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} className="min-h-14" /></Field>
        <div className="flex justify-between rounded-lg bg-muted p-3 text-sm"><span>Estimated subtotal before tax</span><b>{money(subtotal, business.currency)}</b></div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={create} disabled={!valid || busy}>{busy && <Loader2 className="animate-spin" />} Create draft</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function Invoices() {
  const { business } = useCurrentBusiness();
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const { data, loading, error, reload } = useQuery(async () => {
    let query = supabase.from("invoices").select("*, customers(id, full_name, email)").eq("business_id", business.id).order("created_at", { ascending: false }).limit(500);
    if (status !== "all") query = query.eq("status", status);
    return (await q(query)) as Invoice[];
  }, [business.id, status]);
  const rows = useMemo(() => {
    const s = search.toLowerCase().trim();
    return (data ?? []).filter((i) => !s || i.invoice_number.toLowerCase().includes(s) || i.customers?.full_name.toLowerCase().includes(s));
  }, [data, search]);
  const totals = useMemo(() => rows.reduce((t, i) => {
    if (i.status !== "cancelled" && i.status !== "draft") { t.invoiced += i.total_minor; t.collected += i.amount_paid_minor; t.outstanding += i.total_minor - i.amount_paid_minor; }
    return t;
  }, { invoiced: 0, collected: 0, outstanding: 0 }), [rows]);

  return (
    <div>
      <PageHeader title="Invoices" description="Invoices for completed appointments are created and emailed automatically."
        actions={<Button onClick={() => setCreating(true)}><Plus /> New invoice</Button>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {[["Invoiced (shown)", totals.invoiced, "text-foreground"], ["Collected", totals.collected, "text-emerald-600"], ["Outstanding", totals.outstanding, "text-amber-600"]].map(([l, v, c]) => (
          <Card key={l as string} className="p-4"><p className="text-xs text-muted-foreground">{l as string}</p><p className={`font-display text-xl font-bold ${c}`}>{money(v as number, business.currency)}</p></Card>
        ))}
      </div>
      <Card>
        <div className="flex flex-col gap-2 border-b p-3 sm:flex-row">
          <div className="relative max-w-sm flex-1">
            <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
            <Input className="pl-9" placeholder="Invoice number or customer" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search invoices" />
          </div>
          <NativeSelect value={status} onChange={(e) => setStatus(e.target.value)} className="sm:w-48" aria-label="Filter by status">
            <option value="all">All statuses</option>
            {Object.entries(INVOICE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </NativeSelect>
        </div>
        {loading ? <TableSkeleton /> : error ? <div className="p-4"><ErrorState message={error} onRetry={reload} /></div>
          : rows.length === 0 ? <div className="p-4"><EmptyState icon={FileText} title="No invoices" text="Mark an appointment as completed, or create an invoice manually." /></div>
          : (
            <Table>
              <THead><TR><TH>Number</TH><TH>Customer</TH><TH>Issued</TH><TH>Due</TH><TH className="text-right">Total</TH><TH className="text-right">Balance</TH><TH>Status</TH></TR></THead>
              <TBody>
                {rows.map((i) => (
                  <TR key={i.id}>
                    <TD><Link to={`/app/invoices/${i.id}`} className="font-medium text-primary hover:underline">{i.invoice_number}</Link></TD>
                    <TD>{i.customers?.full_name}</TD>
                    <TD className="text-muted-foreground">{fmtPlainDate(i.issue_date)}</TD>
                    <TD className="text-muted-foreground">{fmtPlainDate(i.due_date)}</TD>
                    <TD className="text-right font-medium">{money(i.total_minor, i.currency)}</TD>
                    <TD className="text-right">{money(i.total_minor - i.amount_paid_minor, i.currency)}</TD>
                    <TD><StatusBadge kind="invoice" status={i.status} /></TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
      </Card>
      {creating && <NewInvoiceDialog onClose={() => setCreating(false)} />}
    </div>
  );
}
