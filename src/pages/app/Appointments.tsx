import {
  CalendarCheck2, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, FileText, History, List, Loader2, Plus, Repeat2, UserX, XCircle,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageHeader, StatusBadge, TableSkeleton } from "@/components/layout/Page";
import { SlotPicker } from "@/components/SlotPicker";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Table, TBody, TD, TH, THead, TR, Tabs, TabsList, TabsTrigger } from "@/components/ui/misc";
import { q, useQuery } from "@/hooks/use-query";
import { useAuth } from "@/lib/auth";
import { useCurrentBusiness } from "@/lib/business";
import { friendlyError } from "@/lib/errors";
import {
  addDays, APPOINTMENT_STATUS, dateKey, fmtDate, fmtDateTime, fmtDayKey, fmtTime, idemKey, minutesOfDay, money, timeAgo, todayKey, weekdayOf,
} from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { Appointment, Customer, Service, Slot } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CustomerDialog } from "./Customers";

interface Member { id: string; display_name: string | null; role: string; is_active: boolean }

function useLookups(businessId: string) {
  return useQuery(async () => {
    const [services, members, customers] = await Promise.all([
      q(supabase.from("services").select("*").eq("business_id", businessId).eq("is_active", true).order("name")),
      q(supabase.from("business_members").select("id, display_name, role, is_active").eq("business_id", businessId).eq("is_active", true).order("role")),
      q(supabase.from("customers").select("id, full_name, email, phone").eq("business_id", businessId).order("full_name").limit(1000)),
    ]);
    return { services: services as Service[], members: members as Member[], customers: customers as Customer[] };
  }, [businessId]);
}

// ---------------------------------------------------------------- New appointment
function NewAppointmentDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { business, membership, isOwner } = useCurrentBusiness();
  const { data, reload } = useLookups(business.id);
  const [customerId, setCustomerId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [staffId, setStaffId] = useState<string>(isOwner ? "" : membership.id);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [newCustomer, setNewCustomer] = useState(false);
  const [key] = useState(() => idemKey("staff-appt"));

  async function create() {
    if (!slot || !customerId || !serviceId) return;
    setBusy(true);
    try {
      await q(supabase.rpc("create_staff_appointment", {
        p_business_id: business.id, p_customer_id: customerId, p_service_id: serviceId, p_starts_at: slot.slot_start,
        p_staff_member_id: staffId || slot.o_staff_id, p_notes: notes || null, p_idempotency_key: key,
      }));
      toast.success("Appointment created. It is waiting for approval; the customer is emailed once it is accepted.");
      onCreated(); onClose();
    } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(false); }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>New appointment</DialogTitle>
          <DialogDescription>Only genuinely free times are shown. The database blocks double bookings even if two people click at once.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Customer" className="sm:col-span-1">
            <div className="flex gap-1">
              <NativeSelect value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                <option value="">Select…</option>
                {data?.customers.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
              </NativeSelect>
              <Button type="button" variant="outline" size="icon" onClick={() => setNewCustomer(true)} aria-label="New customer"><Plus /></Button>
            </div>
          </Field>
          <Field label="Service">
            <NativeSelect value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
              <option value="">Select…</option>
              {data?.services.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.duration_minutes}m · {money(s.price_minor, business.currency)}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Staff">
            <NativeSelect value={staffId} onChange={(e) => setStaffId(e.target.value)} disabled={!isOwner}>
              {isOwner && <option value="">Any available</option>}
              {data?.members.filter((m) => isOwner || m.id === membership.id).map((m) => <option key={m.id} value={m.id}>{m.display_name ?? "Team member"}</option>)}
            </NativeSelect>
          </Field>
        </div>
        <SlotPicker businessId={business.id} serviceId={serviceId || null} staffId={staffId || null} timezone={business.timezone} value={slot} onChange={setSlot} />
        <Field label="Notes (optional)"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} className="min-h-14" /></Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={create} disabled={!slot || !customerId || !serviceId || busy}>
            {busy ? <Loader2 className="animate-spin" /> : <CalendarCheck2 />}
            {slot ? `Book ${fmtDate(slot.slot_start, business.timezone, { day: "numeric", month: "short" })} at ${fmtTime(slot.slot_start, business.timezone)}` : "Book"}
          </Button>
        </DialogFooter>
        {newCustomer && <CustomerDialog open onOpenChange={setNewCustomer} customer={null} onSaved={(c) => { reload(); setCustomerId(c.id); }} />}
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- Appointment detail
function AppointmentDetail({ appt, onClose, onChanged }: { appt: Appointment; onClose: () => void; onChanged: () => void }) {
  const { business, isOwner, canBill } = useCurrentBusiness();
  const { profile } = useAuth();
  const isApprover = !!profile?.is_approver;
  const tz = business.timezone;
  const [mode, setMode] = useState<"view" | "cancel" | "reschedule">("view");
  const [reason, setReason] = useState("");
  const [slot, setSlot] = useState<Slot | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const { data: extra } = useQuery(async () => {
    const [history, invoice] = await Promise.all([
      q(supabase.from("appointment_status_history").select("*").eq("appointment_id", appt.id).order("changed_at")),
      canBill ? q(supabase.from("invoices").select("id, invoice_number, status").eq("appointment_id", appt.id).neq("status", "cancelled").maybeSingle()) : Promise.resolve(null),
    ]);
    return { history: history as { id: string; from_status: string | null; to_status: string; changed_at: string; reason: string | null }[], invoice: invoice as { id: string; invoice_number: string; status: string } | null };
  }, [appt.id]);

  const active = ["pending", "confirmed", "reschedule_requested"].includes(appt.status);
  const started = new Date(appt.starts_at).getTime() <= Date.now() + 12 * 3600_000;

  async function setStatus(status: string) {
    setBusy(status);
    try {
      await q(supabase.rpc("set_appointment_status", { p_appointment_id: appt.id, p_status: status, p_reason: reason || null }));
      toast.success(status === "completed" ? "Marked completed. The invoice will be generated and emailed automatically." : `Appointment ${APPOINTMENT_STATUS[status].label.toLowerCase()}`);
      onChanged(); onClose();
    } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(null); }
  }
  async function reschedule() {
    if (!slot) return;
    setBusy("reschedule");
    try {
      await q(supabase.rpc("reschedule_appointment", { p_appointment_id: appt.id, p_new_starts_at: slot.slot_start, p_staff_member_id: isOwner ? slot.o_staff_id : null }));
      toast.success("Rescheduled. The customer will be emailed the new time.");
      onChanged(); onClose();
    } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(null); }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-2"><DialogTitle>{appt.customers?.full_name}</DialogTitle><StatusBadge kind="appointment" status={appt.status} /></div>
          <DialogDescription>{appt.services?.name} · {fmtDateTime(appt.starts_at, tz)}–{fmtTime(appt.ends_at, tz)} · with {appt.business_members?.display_name ?? "team"}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3 rounded-xl bg-muted/50 p-4 text-sm">
          <div><p className="text-muted-foreground">Price (locked at booking)</p><p className="font-semibold">{money(appt.price_minor_snapshot, business.currency)}</p></div>
          <div><p className="text-muted-foreground">Contact</p><p className="truncate font-semibold">{appt.customers?.email ?? appt.customers?.phone ?? "—"}</p></div>
          {appt.notes && <div className="col-span-2"><p className="text-muted-foreground">Notes</p><p className="whitespace-pre-wrap">{appt.notes}</p></div>}
          {appt.cancel_reason && <div className="col-span-2"><p className="text-muted-foreground">Reason</p><p>{appt.cancel_reason}</p></div>}
        </div>

        {mode === "view" && (
          <>
            {active && (
              <div className="flex flex-wrap gap-2">
                {appt.status !== "confirmed" && (isApprover
                  ? <Button size="sm" variant="glow" disabled={!!busy} onClick={() => setStatus("confirmed")}><CheckCircle2 /> Accept</Button>
                  : <span className="flex items-center rounded-full bg-amber-50 px-3 text-xs font-medium text-amber-800">Waiting for the platform approver to accept</span>)}
                <Button size="sm" disabled={!!busy || !started} title={started ? "" : "Available once the appointment starts"} onClick={() => setStatus("completed")}>
                  {busy === "completed" ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} Mark completed
                </Button>
                <Button size="sm" variant="outline" disabled={!!busy || !started} onClick={() => setStatus("no_show")}><UserX /> No-show</Button>
                <Button size="sm" variant="outline" onClick={() => setMode("reschedule")}><Repeat2 /> Reschedule</Button>
                <Button size="sm" variant="outline" className="text-red-600 hover:text-red-700" onClick={() => setMode("cancel")}><XCircle /> Cancel</Button>
              </div>
            )}
            {extra?.invoice && (
              <Link to={`/app/invoices/${extra.invoice.id}`} className="flex items-center gap-2 rounded-lg border p-3 text-sm hover:bg-muted/50">
                <FileText className="size-4 text-clay-600" /> Invoice {extra.invoice.invoice_number} <StatusBadge kind="invoice" status={extra.invoice.status} />
              </Link>
            )}
            <div>
              <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><History className="size-4" /> Status history</p>
              <ol className="space-y-1.5 text-sm">
                {extra?.history.map((h) => (
                  <li key={h.id} className="flex justify-between gap-3">
                    <span>{h.from_status ? `${APPOINTMENT_STATUS[h.from_status]?.label} → ` : ""}<b>{APPOINTMENT_STATUS[h.to_status]?.label}</b>{h.reason ? ` · ${h.reason}` : ""}</span>
                    <span className="shrink-0 text-muted-foreground">{timeAgo(h.changed_at)}</span>
                  </li>
                ))}
              </ol>
            </div>
          </>
        )}
        {mode === "cancel" && (
          <div className="grid gap-3">
            <Field label="Reason (shown to the customer)"><Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. Stylist unwell" /></Field>
            <DialogFooter>
              <Button variant="outline" onClick={() => setMode("view")}>Back</Button>
              <Button variant="destructive" disabled={!!busy} onClick={() => setStatus("cancelled")}>{busy && <Loader2 className="animate-spin" />} Cancel appointment</Button>
            </DialogFooter>
          </div>
        )}
        {mode === "reschedule" && (
          <div className="grid gap-3">
            <SlotPicker businessId={business.id} serviceId={appt.service_id} staffId={isOwner ? null : appt.staff_member_id} timezone={tz} value={slot} onChange={setSlot} />
            <DialogFooter>
              <Button variant="outline" onClick={() => setMode("view")}>Back</Button>
              <Button disabled={!slot || !!busy} onClick={reschedule}>{busy && <Loader2 className="animate-spin" />} Move to {slot ? fmtDateTime(slot.slot_start, tz) : "…"}</Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- Week calendar
const START_H = 7, END_H = 22, PX_PER_MIN = 0.9;

function WeekCalendar({ appts, weekStart, tz, onOpen }: { appts: Appointment[]; weekStart: string; tz: string; onOpen: (a: Appointment) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const today = todayKey(tz);
  const byDay = useMemo(() => {
    const m: Record<string, Appointment[]> = {};
    for (const a of appts) (m[dateKey(new Date(a.starts_at), tz)] ??= []).push(a);
    return m;
  }, [appts, tz]);
  const height = (END_H - START_H) * 60 * PX_PER_MIN;
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[860px] grid-cols-[56px_repeat(7,1fr)]">
        <div />
        {days.map((d) => (
          <div key={d} className={cn("border-b px-2 py-2 text-center text-xs", d === today && "text-primary")}>
            <div className="font-medium uppercase">{fmtDayKey(d, { weekday: "short" })}</div>
            <div className={cn("mx-auto mt-0.5 grid size-8 place-items-center rounded-full font-display text-base font-bold", d === today && "bg-primary text-primary-foreground")}>{fmtDayKey(d, { day: "numeric" })}</div>
          </div>
        ))}
        <div className="relative" style={{ height }}>
          {Array.from({ length: END_H - START_H }, (_, i) => (
            <div key={i} className="absolute right-2 -translate-y-1/2 text-[11px] text-muted-foreground" style={{ top: i * 60 * PX_PER_MIN }}>{`${(START_H + i) % 12 || 12}${START_H + i < 12 ? "am" : "pm"}`}</div>
          ))}
        </div>
        {days.map((d) => (
          <div key={d} className={cn("relative border-l", d === today && "bg-clay-50/40")} style={{ height }}>
            {Array.from({ length: END_H - START_H }, (_, i) => <div key={i} className="absolute inset-x-0 border-t border-dashed border-stone-200" style={{ top: i * 60 * PX_PER_MIN }} />)}
            {(byDay[d] ?? []).map((a) => {
              const top = Math.max(0, (minutesOfDay(a.starts_at, tz) - START_H * 60) * PX_PER_MIN);
              const h = Math.max(22, ((new Date(a.ends_at).getTime() - new Date(a.starts_at).getTime()) / 60000) * PX_PER_MIN);
              const cancelled = a.status === "cancelled" || a.status === "no_show";
              return (
                <button key={a.id} onClick={() => onOpen(a)}
                  className={cn("absolute inset-x-1 cursor-pointer overflow-hidden rounded-lg border-l-4 px-2 py-1 text-left text-xs shadow-sm transition hover:z-10 hover:shadow-md",
                    cancelled ? "border-stone-300 bg-stone-100 text-stone-400 line-through" : a.status === "completed" ? "border-emerald-500 bg-emerald-50 text-emerald-900"
                      : a.status === "reschedule_requested" ? "border-plum-500 bg-plum-50 text-plum-900" : a.status === "pending" ? "border-amber-500 bg-amber-50 text-amber-900" : "border-clay-500 bg-clay-50 text-clay-900")}
                  style={{ top, height: h }}>
                  <div className="truncate font-semibold">{fmtTime(a.starts_at, tz)} {a.customers?.full_name}</div>
                  <div className="truncate opacity-80">{a.services?.name}</div>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Appointments() {
  const { business, isOwner, membership } = useCurrentBusiness();
  const tz = business.timezone;
  const [params, setParams] = useSearchParams();
  const today = todayKey(tz);
  const [weekStart, setWeekStart] = useState(() => addDays(today, -((weekdayOf(today) + 6) % 7)));
  const [view, setView] = useState<"week" | "list">("week");
  const [status, setStatus] = useState("all");
  const [staff, setStaff] = useState("all");
  const [selected, setSelected] = useState<Appointment | null>(null);
  const showNew = params.get("new") === "1";
  const { data: lookups } = useLookups(business.id);

  const range = view === "week"
    ? { from: `${addDays(weekStart, -1)}T00:00:00Z`, to: `${addDays(weekStart, 8)}T00:00:00Z` }
    : { from: `${addDays(today, -60)}T00:00:00Z`, to: `${addDays(today, 120)}T00:00:00Z` };

  const { data, loading, error, reload } = useQuery(async () => {
    let query = supabase.from("appointments")
      .select("*, customers(id, full_name, email, phone), services(id, name, duration_minutes), business_members(id, display_name)")
      .eq("business_id", business.id).gte("starts_at", range.from).lt("starts_at", range.to).order("starts_at");
    if (status !== "all") query = query.eq("status", status);
    if (staff !== "all") query = query.eq("staff_member_id", staff);
    return (await q(query.limit(1000))) as Appointment[];
  }, [business.id, range.from, range.to, status, staff]);

  return (
    <div>
      <PageHeader title="Appointments" description={`Calendar in ${tz}. ${isOwner ? "You see every booking." : "You see bookings assigned to you."}`}
        actions={<Button variant="glow" onClick={() => setParams({ new: "1" })}><Plus /> New appointment</Button>} />
      <Card>
        <div className="flex flex-col gap-3 border-b p-3 lg:flex-row lg:items-center">
          <Tabs value={view} onValueChange={(v) => setView(v as "week" | "list")}>
            <TabsList>
              <TabsTrigger value="week"><CalendarDays className="size-4" /> Week</TabsTrigger>
              <TabsTrigger value="list"><List className="size-4" /> List</TabsTrigger>
            </TabsList>
          </Tabs>
          {view === "week" && (
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon" onClick={() => setWeekStart(addDays(weekStart, -7))} aria-label="Previous week"><ChevronLeft /></Button>
              <Button variant="outline" size="sm" onClick={() => setWeekStart(addDays(today, -((weekdayOf(today) + 6) % 7)))}>Today</Button>
              <Button variant="outline" size="icon" onClick={() => setWeekStart(addDays(weekStart, 7))} aria-label="Next week"><ChevronRight /></Button>
              <span className="ml-2 text-sm font-medium">{fmtDayKey(weekStart, { day: "numeric", month: "short" })} – {fmtDayKey(addDays(weekStart, 6), { day: "numeric", month: "short", year: "numeric" })}</span>
            </div>
          )}
          <div className="flex gap-2 lg:ml-auto">
            <NativeSelect value={status} onChange={(e) => setStatus(e.target.value)} className="w-44" aria-label="Filter by status">
              <option value="all">All statuses</option>
              {Object.entries(APPOINTMENT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </NativeSelect>
            {isOwner && (
              <NativeSelect value={staff} onChange={(e) => setStaff(e.target.value)} className="w-40" aria-label="Filter by staff">
                <option value="all">All staff</option>
                {lookups?.members.map((m) => <option key={m.id} value={m.id}>{m.display_name ?? "Member"}{m.id === membership.id ? " (you)" : ""}</option>)}
              </NativeSelect>
            )}
          </div>
        </div>
        {loading ? <TableSkeleton rows={8} cols={7} /> : error ? <div className="p-4"><ErrorState message={error} onRetry={reload} /></div>
          : view === "week" ? <WeekCalendar appts={data!} weekStart={weekStart} tz={tz} onOpen={setSelected} />
          : data!.length === 0 ? <div className="p-4"><EmptyState icon={CalendarDays} title="No appointments" text="Nothing matches these filters." /></div>
          : (
            <Table>
              <THead><TR><TH>When</TH><TH>Customer</TH><TH>Service</TH><TH>Staff</TH><TH>Price</TH><TH>Status</TH></TR></THead>
              <TBody>
                {data!.map((a) => (
                  <TR key={a.id} className="cursor-pointer" onClick={() => setSelected(a)}>
                    <TD className="whitespace-nowrap font-medium">{fmtDateTime(a.starts_at, tz)}</TD>
                    <TD>{a.customers?.full_name}</TD>
                    <TD className="text-muted-foreground">{a.services?.name}</TD>
                    <TD className="text-muted-foreground">{a.business_members?.display_name}</TD>
                    <TD>{money(a.price_minor_snapshot, business.currency)}</TD>
                    <TD><StatusBadge kind="appointment" status={a.status} /></TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
      </Card>
      {showNew && <NewAppointmentDialog onClose={() => setParams({})} onCreated={reload} />}
      {selected && <AppointmentDetail appt={selected} onClose={() => setSelected(null)} onChanged={reload} />}
    </div>
  );
}
