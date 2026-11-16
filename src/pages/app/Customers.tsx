import { Contact, Loader2, Mail, Pencil, Phone, Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageHeader, StatusBadge, TableSkeleton } from "@/components/layout/Page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/misc";
import { q, useQuery } from "@/hooks/use-query";
import { useCurrentBusiness } from "@/lib/business";
import { friendlyError } from "@/lib/errors";
import { fmtDateTime, money } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { Appointment, Customer, Invoice } from "@/lib/types";

export function CustomerDialog({ open, onOpenChange, customer, onSaved }: {
  open: boolean; onOpenChange: (o: boolean) => void; customer: Customer | null; onSaved: (c: Customer) => void;
}) {
  const { business } = useCurrentBusiness();
  const [name, setName] = useState(customer?.full_name ?? "");
  const [email, setEmail] = useState(customer?.email ?? "");
  const [phone, setPhone] = useState(customer?.phone ?? "");
  const [notes, setNotes] = useState(customer?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const emailOk = !email || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !emailOk) return;
    setBusy(true);
    try {
      const row = { full_name: name.trim(), email: email.trim().toLowerCase() || null, phone: phone.trim() || null, notes: notes.trim() || null };
      const saved = customer
        ? await q(supabase.from("customers").update(row).eq("id", customer.id).select().single())
        : await q(supabase.from("customers").insert({ ...row, business_id: business.id }).select().single());
      toast.success(customer ? "Customer updated" : "Customer added");
      onSaved(saved as unknown as Customer); onOpenChange(false);
    } catch (err) { toast.error(friendlyError(err)); } finally { setBusy(false); }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={save} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{customer ? "Edit customer" : "New customer"}</DialogTitle>
            <DialogDescription>Email is used for confirmations, reminders and invoices.</DialogDescription>
          </DialogHeader>
          <Field label="Full name"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email" hint={!emailOk ? "Invalid email" : undefined}><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!emailOk} /></Field>
            <Field label="Phone"><Input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} /></Field>
          </div>
          <Field label="Private notes"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} placeholder="Preferences, allergies…" /></Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={busy || !name.trim() || !emailOk}>{busy && <Loader2 className="animate-spin" />} Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CustomerHistory({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const { business, canBill } = useCurrentBusiness();
  const { data, loading } = useQuery(async () => {
    const [appts, invoices] = await Promise.all([
      q(supabase.from("appointments").select("*, services(name)").eq("customer_id", customer.id).order("starts_at", { ascending: false }).limit(50)),
      canBill ? q(supabase.from("invoices").select("*").eq("customer_id", customer.id).order("created_at", { ascending: false }).limit(50)) : Promise.resolve([]),
    ]);
    return { appts: appts as Appointment[], invoices: invoices as Invoice[] };
  }, [customer.id]);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{customer.full_name}</DialogTitle>
          <DialogDescription className="flex flex-wrap gap-4">
            {customer.email && <span className="flex items-center gap-1"><Mail className="size-3.5" />{customer.email}</span>}
            {customer.phone && <span className="flex items-center gap-1"><Phone className="size-3.5" />{customer.phone}</span>}
          </DialogDescription>
        </DialogHeader>
        {customer.notes && <p className="rounded-lg bg-muted p-3 text-sm">{customer.notes}</p>}
        <div>
          <h4 className="mb-2 text-sm font-semibold">Appointment history</h4>
          {loading ? <TableSkeleton rows={3} /> : data!.appts.length === 0 ? <p className="text-sm text-muted-foreground">No appointments yet.</p> : (
            <ul className="max-h-64 divide-y overflow-y-auto rounded-lg border">
              {data!.appts.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span>{fmtDateTime(a.starts_at, business.timezone)} · {(a.services as { name: string } | undefined)?.name}</span>
                  <StatusBadge kind="appointment" status={a.status} />
                </li>
              ))}
            </ul>
          )}
        </div>
        {canBill && !loading && (
          <div>
            <h4 className="mb-2 text-sm font-semibold">Invoices</h4>
            {data!.invoices.length === 0 ? <p className="text-sm text-muted-foreground">No invoices.</p> : (
              <ul className="max-h-48 divide-y overflow-y-auto rounded-lg border">
                {data!.invoices.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <a href={`/app/invoices/${i.id}`} className="font-medium text-primary hover:underline">{i.invoice_number}</a>
                    <span>{money(i.total_minor, i.currency)}</span>
                    <StatusBadge kind="invoice" status={i.status} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function Customers() {
  const { business } = useCurrentBusiness();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Customer | null>(null);
  const [open, setOpen] = useState(false);
  const [viewing, setViewing] = useState<Customer | null>(null);
  const { data, loading, error, reload } = useQuery(
    () => q(supabase.from("customers").select("*").eq("business_id", business.id).order("created_at", { ascending: false }).limit(1000)) as Promise<Customer[]>,
    [business.id],
  );
  const filtered = useMemo(() => {
    const s = search.toLowerCase().trim();
    return (data ?? []).filter((c) => !s || c.full_name.toLowerCase().includes(s) || c.email?.includes(s) || c.phone?.includes(s));
  }, [data, search]);

  return (
    <div>
      <PageHeader title="Customers" description="Everyone who has booked with you or been added by your team."
        actions={<Button onClick={() => { setEditing(null); setOpen(true); }}><Plus /> Add customer</Button>} />
      <Card>
        <div className="border-b p-3">
          <div className="relative max-w-sm">
            <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
            <Input className="pl-9" placeholder="Search name, email or phone" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search customers" />
          </div>
        </div>
        {loading ? <TableSkeleton /> : error ? <div className="p-4"><ErrorState message={error} onRetry={reload} /></div>
          : filtered.length === 0 ? <div className="p-4"><EmptyState icon={Contact} title={search ? "No matches" : "No customers yet"} text="Customers are created automatically when they book online." /></div>
          : (
            <Table>
              <THead><TR><TH>Name</TH><TH>Email</TH><TH>Phone</TH><TH>Source</TH><TH className="text-right">Actions</TH></TR></THead>
              <TBody>
                {filtered.map((c) => (
                  <TR key={c.id} className="cursor-pointer" onClick={() => setViewing(c)}>
                    <TD className="font-medium">{c.full_name}</TD>
                    <TD className="text-muted-foreground">{c.email ?? "—"}</TD>
                    <TD className="text-muted-foreground">{c.phone ?? "—"}</TD>
                    <TD>{c.user_id ? <Badge variant="info">Online account</Badge> : <Badge variant="muted">Added by team</Badge>}</TD>
                    <TD className="text-right">
                      <Button variant="ghost" size="icon" aria-label="Edit customer" onClick={(e) => { e.stopPropagation(); setEditing(c); setOpen(true); }}><Pencil /></Button>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
      </Card>
      {open && <CustomerDialog key={editing?.id ?? "new"} open={open} onOpenChange={setOpen} customer={editing} onSaved={() => reload()} />}
      {viewing && <CustomerHistory customer={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}
