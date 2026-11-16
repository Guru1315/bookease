import { CalendarDays, Download, FileText, Loader2, Repeat2, XCircle } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Logo } from "@/components/layout/Logo";
import { EmptyState, ErrorState, StatusBadge, TableSkeleton } from "@/components/layout/Page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { q, useQuery } from "@/hooks/use-query";
import { useAuth } from "@/lib/auth";
import { useBusiness } from "@/lib/business";
import { friendlyError } from "@/lib/errors";
import { fmtDateTime, fmtPlainDate, money } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { openInvoicePdf } from "../app/InvoiceDetail";

interface MyAppt { id: string; starts_at: string; status: string; price_minor_snapshot: number; services: { name: string }; businesses: { name: string; slug: string; timezone: string; currency: string; cancellation_window_hours: number } }
interface MyInvoice { id: string; invoice_number: string; status: string; total_minor: number; amount_paid_minor: number; currency: string; due_date: string | null; businesses: { name: string } }

export default function MyBookings() {
  const { session } = useAuth();
  const { memberships } = useBusiness();
  const [action, setAction] = useState<{ appt: MyAppt; kind: "cancel" | "reschedule" } | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  // RLS: customers only ever see rows linked to their own customer records
  const { data, loading, error, reload } = useQuery(async () => {
    const custs = (await q(supabase.from("customers").select("id").eq("user_id", session!.user.id))) as { id: string }[];
    const ids = custs.map((c) => c.id);
    if (!ids.length) return { appts: [] as MyAppt[], invoices: [] as MyInvoice[] };
    const [appts, invoices] = await Promise.all([
      q(supabase.from("appointments").select("id, starts_at, status, price_minor_snapshot, services(name), businesses(name, slug, timezone, currency, cancellation_window_hours)").in("customer_id", ids).order("starts_at", { ascending: false }).limit(100)),
      q(supabase.from("invoices").select("id, invoice_number, status, total_minor, amount_paid_minor, currency, due_date, businesses(name)").in("customer_id", ids).neq("status", "draft").order("created_at", { ascending: false }).limit(100)),
    ]);
    return { appts: appts as unknown as MyAppt[], invoices: invoices as unknown as MyInvoice[] };
  }, [session?.user.id]);

  async function submit() {
    if (!action) return;
    setBusy(true);
    try {
      if (action.kind === "cancel") await q(supabase.rpc("cancel_appointment", { p_appointment_id: action.appt.id, p_reason: text || null }));
      else await q(supabase.rpc("request_reschedule", { p_appointment_id: action.appt.id, p_note: text || null }));
      toast.success(action.kind === "cancel" ? "Appointment cancelled. A confirmation email is on its way." : "Reschedule requested. The business will contact you.");
      setAction(null); setText(""); reload();
    } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(false); }
  }

  const now = Date.now();
  const upcoming = data?.appts.filter((a) => new Date(a.starts_at).getTime() > now && ["pending", "confirmed", "reschedule_requested"].includes(a.status)) ?? [];
  const past = data?.appts.filter((a) => !upcoming.includes(a)) ?? [];

  return (
    <div className="min-h-screen bg-muted/30">
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-5 py-4">
          <Logo />
          {memberships.length > 0 && <Button asChild variant="outline" size="sm"><Link to="/app">Business dashboard</Link></Button>}
        </div>
      </header>
      <main className="mx-auto max-w-4xl space-y-6 px-5 py-8">
        <div><h1 className="text-2xl font-bold">My bookings</h1><p className="text-sm text-muted-foreground">Signed in as {session?.user.email}</p></div>
        {error ? <ErrorState message={error} onRetry={reload} /> : (
          <>
            <Card>
              <CardHeader><CardTitle>Upcoming</CardTitle></CardHeader>
              <CardContent>
                {loading ? <TableSkeleton rows={2} /> : upcoming.length === 0 ? <EmptyState icon={CalendarDays} title="No upcoming bookings" text="Book through a business's LocalBiz link." /> : (
                  <ul className="space-y-3">
                    {upcoming.map((a) => {
                      const canChange = new Date(a.starts_at).getTime() - now > a.businesses.cancellation_window_hours * 3600_000;
                      return (
                        <li key={a.id} className="flex flex-col gap-3 rounded-xl border bg-white p-4 sm:flex-row sm:items-center">
                          <div className="flex-1">
                            <p className="font-semibold">{a.services.name} · <Link to={`/b/${a.businesses.slug}`} className="text-primary hover:underline">{a.businesses.name}</Link></p>
                            <p className="text-sm text-muted-foreground">{fmtDateTime(a.starts_at, a.businesses.timezone)} ({a.businesses.timezone}) · {money(a.price_minor_snapshot, a.businesses.currency)}</p>
                          </div>
                          <StatusBadge kind="appointment" status={a.status} />
                          {canChange ? (
                            <div className="flex gap-2">
                              {a.status !== "reschedule_requested" && <Button size="sm" variant="outline" onClick={() => setAction({ appt: a, kind: "reschedule" })}><Repeat2 /> New time</Button>}
                              <Button size="sm" variant="outline" className="text-red-600" onClick={() => setAction({ appt: a, kind: "cancel" })}><XCircle /> Cancel</Button>
                            </div>
                          ) : <span className="text-xs text-muted-foreground">Within {a.businesses.cancellation_window_hours}h: contact the business to change</span>}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Invoices</CardTitle></CardHeader>
              <CardContent>
                {loading ? <TableSkeleton rows={2} /> : data!.invoices.length === 0 ? <p className="text-sm text-muted-foreground">No invoices yet.</p> : (
                  <ul className="divide-y">
                    {data!.invoices.map((i) => (
                      <li key={i.id} className="flex flex-wrap items-center gap-3 py-3">
                        <FileText className="size-4 text-indigo-600" />
                        <div className="min-w-0 flex-1"><p className="font-medium">{i.invoice_number} · {i.businesses.name}</p>
                          <p className="text-xs text-muted-foreground">Due {fmtPlainDate(i.due_date)} · balance {money(i.total_minor - i.amount_paid_minor, i.currency)}</p></div>
                        <span className="font-semibold">{money(i.total_minor, i.currency)}</span>
                        <StatusBadge kind="invoice" status={i.status} />
                        <Button size="sm" variant="ghost" onClick={() => openInvoicePdf(i.id)}><Download /> PDF</Button>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
            {past.length > 0 && (
              <Card>
                <CardHeader><CardTitle>History</CardTitle></CardHeader>
                <CardContent>
                  <ul className="divide-y text-sm">
                    {past.map((a) => (
                      <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
                        <span>{a.services.name} · {a.businesses.name} · {fmtDateTime(a.starts_at, a.businesses.timezone)}</span>
                        <StatusBadge kind="appointment" status={a.status} />
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}
          </>
        )}
      </main>
      {action && (
        <Dialog open onOpenChange={(o) => !o && setAction(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{action.kind === "cancel" ? "Cancel appointment?" : "Request a new time"}</DialogTitle>
              <DialogDescription>{action.appt.services.name} at {action.appt.businesses.name}, {fmtDateTime(action.appt.starts_at, action.appt.businesses.timezone)}</DialogDescription>
            </DialogHeader>
            <Field label={action.kind === "cancel" ? "Reason (optional)" : "Which times suit you?"}>
              <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} />
            </Field>
            <DialogFooter>
              <Button variant="outline" onClick={() => setAction(null)}>Back</Button>
              <Button variant={action.kind === "cancel" ? "destructive" : "default"} onClick={submit} disabled={busy}>{busy && <Loader2 className="animate-spin" />}{action.kind === "cancel" ? "Cancel appointment" : "Send request"}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
