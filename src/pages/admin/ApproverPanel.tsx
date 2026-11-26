import { CalendarClock, CheckCircle2, Clock, Loader2, Plus, Store } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState, StatusBadge, TableSkeleton } from "@/components/layout/Page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { q, useQuery } from "@/hooks/use-query";
import { friendlyError } from "@/lib/errors";
import { fmtDateTime, money, timeAgo, toMinor } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { Service } from "@/lib/types";

interface PendingAppt {
  id: string; business_id: string; business_name: string; business_slug: string; timezone: string; currency: string;
  customer_name: string; customer_email: string | null; service_name: string; staff_name: string | null;
  starts_at: string; ends_at: string; status: string; notes: string | null; price_minor: number; created_at: string;
}

/** Appointments waiting for the approver, across every business. */
export function ApprovalQueue({ onChanged }: { onChanged?: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const { data, loading, error, reload } = useQuery(
    () => q(supabase.rpc("approver_pending_appointments")) as Promise<PendingAppt[]>, [],
  );

  async function accept(a: PendingAppt) {
    setBusy(a.id);
    try {
      await q(supabase.rpc("set_appointment_status", { p_appointment_id: a.id, p_status: "confirmed", p_reason: null }));
      toast.success(`Accepted ${a.customer_name}'s booking at ${a.business_name}. Confirmation email queued.`);
      reload(); onChanged?.();
    } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(null); }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><CalendarClock className="size-5 text-clay-600" /> Waiting for your approval
          {data && data.length > 0 && <Badge variant="warning">{data.length}</Badge>}</CardTitle>
        <CardDescription>New bookings from every business. Customers get their confirmation email when you accept.</CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? <TableSkeleton rows={3} /> : error ? <ErrorState message={error} onRetry={reload} />
          : data!.length === 0 ? <EmptyState icon={CheckCircle2} title="All caught up" text="No bookings are waiting for approval." />
          : (
            <ul className="divide-y rounded-2xl border">
              {data!.map((a) => (
                <li key={a.id} className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      {a.customer_name} <span className="font-normal text-muted-foreground">· {a.service_name}</span>
                      <StatusBadge kind="appointment" status={a.status} />
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                      <span className="flex items-center gap-1.5"><Store className="size-4 text-clay-600" />{a.business_name}</span>
                      <span className="flex items-center gap-1.5"><Clock className="size-4" />{fmtDateTime(a.starts_at, a.timezone)}</span>
                      <span>{money(a.price_minor, a.currency)}</span>
                      {a.staff_name && <span>with {a.staff_name}</span>}
                      <span>requested {timeAgo(a.created_at)}</span>
                    </p>
                    {a.notes && <p className="mt-1 line-clamp-2 text-sm text-stone-600">“{a.notes}”</p>}
                  </div>
                  <Button variant="glow" disabled={!!busy} onClick={() => accept(a)}>
                    {busy === a.id ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} Accept
                  </Button>
                </li>
              ))}
            </ul>
          )}
      </CardContent>
    </Card>
  );
}

/** Add a new service to any business (approver only; enforced by RLS). */
export function AddServiceCard() {
  const businesses = useQuery(
    () => q(supabase.from("businesses").select("id, name, slug, currency").order("name")) as Promise<{ id: string; name: string; slug: string; currency: string }[]>, [],
  );
  const [businessId, setBusinessId] = useState("");
  const biz = businesses.data?.find((b) => b.id === businessId);
  const services = useQuery(
    async () => businessId ? q(supabase.from("services").select("*").eq("business_id", businessId).order("name")) as Promise<Service[]> : [],
    [businessId],
  );
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [duration, setDuration] = useState("30");
  const [price, setPrice] = useState("");
  const [busy, setBusy] = useState(false);
  const priceMinor = toMinor(price);
  const dur = Number(duration);
  const valid = !!businessId && name.trim().length > 0 && priceMinor !== null && Number.isInteger(dur) && dur >= 5 && dur <= 720;

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    try {
      await q(supabase.from("services").insert({
        business_id: businessId, name: name.trim(), description: desc.trim() || null, duration_minutes: dur, price_minor: priceMinor!,
      }));
      toast.success(`${name.trim()} added to ${biz?.name}`);
      setName(""); setDesc(""); setPrice(""); services.reload();
    } catch (err) { toast.error(friendlyError(err)); } finally { setBusy(false); }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Plus className="size-5 text-clay-600" /> Add a service</CardTitle>
        <CardDescription>Only you can add new services. Business owners can still edit or switch off the ones you add.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={add} className="grid gap-4">
          <Field label="Business">
            <NativeSelect value={businessId} onChange={(e) => setBusinessId(e.target.value)} required>
              <option value="">Choose a business…</option>
              {businesses.data?.map((b) => <option key={b.id} value={b.id}>{b.name} (/{b.slug})</option>)}
            </NativeSelect>
          </Field>
          <Field label="Service name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Haircut & styling" maxLength={100} /></Field>
          <Field label="Description (optional)"><Textarea value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={500} className="min-h-16" /></Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Duration (minutes)"><Input type="number" min={5} max={720} step={5} value={duration} onChange={(e) => setDuration(e.target.value)} /></Field>
            <Field label={`Price${biz ? ` (${biz.currency})` : ""}`} hint={price && priceMinor === null ? "Enter a valid amount, e.g. 499.00" : undefined}>
              <Input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="499.00" aria-invalid={!!price && priceMinor === null} />
            </Field>
          </div>
          <Button type="submit" variant="glow" disabled={!valid || busy}>{busy ? <Loader2 className="animate-spin" /> : <Plus />} Add service</Button>
        </form>
        {businessId && (
          <div className="mt-6 border-t pt-4">
            <p className="mb-2 text-sm font-medium">Current services at {biz?.name}</p>
            {services.loading ? <TableSkeleton rows={2} cols={2} /> : services.data!.length === 0
              ? <p className="text-sm text-muted-foreground">None yet.</p>
              : (
                <ul className="space-y-1.5 text-sm">
                  {services.data!.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-2">
                      <span>{s.name} {!s.is_active && <Badge variant="muted">Disabled</Badge>}</span>
                      <span className="text-muted-foreground">{s.duration_minutes} min · {money(s.price_minor, biz!.currency)}</span>
                    </li>
                  ))}
                </ul>
              )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
