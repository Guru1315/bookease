import { motion } from "framer-motion";
import { CalendarCheck2, CheckCircle2, Clock, Loader2, MapPin, Phone, Store, User } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Logo } from "@/components/layout/Logo";
import { EmptyState } from "@/components/layout/Page";
import { SlotPicker } from "@/components/SlotPicker";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/misc";
import { useQuery } from "@/hooks/use-query";
import { useAuth } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { DAYS, fmtDateTime, idemKey, money } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { Business, BusinessHour, Service, Slot } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Pending { serviceId: string; staffId: string; slot: Slot; notes: string; key: string }

export default function BookingPage() {
  const { slug } = useParams();
  const { session, signInWithGoogle } = useAuth();
  const { data, loading, error } = useQuery(async () => {
    const { data: b, error: e } = await supabase.from("businesses").select("*").eq("slug", slug!).eq("is_active", true).maybeSingle();
    if (e) throw e;
    if (!b) return null;
    const [svc, hrs, staff] = await Promise.all([
      supabase.from("services").select("*").eq("business_id", b.id).eq("is_active", true).order("name"),
      supabase.from("business_hours").select("*").eq("business_id", b.id).order("day_of_week"),
      supabase.rpc("public_business_staff", { p_business_id: b.id }),
    ]);
    return { business: b as Business, services: (svc.data ?? []) as Service[], hours: (hrs.data ?? []) as BusinessHour[], staff: (staff.data ?? []) as { id: string; display_name: string }[] };
  }, [slug]);

  const stashKey = `lb.pending.${slug}`;
  const [serviceId, setServiceId] = useState("");
  const [staffId, setStaffId] = useState("");
  const [slot, setSlot] = useState<Slot | null>(null);
  const [notes, setNotes] = useState("");
  const [key, setKey] = useState(() => idemKey("book"));
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ when: string; service: string } | null>(null);
  const [restored, setRestored] = useState<Pending | null>(null);

  // After Google sign-in we come back here: restore what the customer had picked
  useEffect(() => {
    if (!session || !data) return;
    try {
      const raw = sessionStorage.getItem(stashKey);
      if (!raw) return;
      const p = JSON.parse(raw) as Pending;
      setServiceId(p.serviceId); setStaffId(p.staffId); setNotes(p.notes); setKey(p.key); setRestored(p);
    } catch { /* ignore */ }
  }, [session, data, stashKey]);

  if (loading) return <div className="mx-auto max-w-4xl space-y-4 p-6"><Skeleton className="h-56" /><Skeleton className="h-96" /></div>;
  if (error || !data) {
    return (
      <div className="grid min-h-screen place-items-center p-6">
        <EmptyState icon={Store} title="Business not found" text="This booking link doesn't exist or the business is not accepting bookings."
          action={<Button asChild variant="outline"><Link to="/">Go home</Link></Button>} />
      </div>
    );
  }
  const { business: b, services, hours, staff } = data;
  const tz = b.timezone;
  const service = services.find((s) => s.id === serviceId);
  const chosen = slot ?? (restored && restored.serviceId === serviceId && restored.staffId === staffId ? restored.slot : null);

  async function book() {
    if (!chosen || !service) return;
    if (!session) {
      sessionStorage.setItem(stashKey, JSON.stringify({ serviceId, staffId, slot: chosen, notes, key } satisfies Pending));
      await signInWithGoogle(`/b/${slug}`);
      return;
    }
    setBusy(true);
    try {
      const { error: e } = await supabase.rpc("book_appointment", {
        p_business_id: b.id, p_service_id: service.id, p_starts_at: chosen.slot_start,
        p_staff_member_id: staffId || null, p_idempotency_key: key, p_notes: notes || null,
      });
      if (e) throw e;
      sessionStorage.removeItem(stashKey);
      setDone({ when: fmtDateTime(chosen.slot_start, tz), service: service.name });
    } catch (e) {
      toast.error(friendlyError(e));
      setSlot(null); setRestored(null); setKey(idemKey("book"));
    } finally { setBusy(false); }
  }

  return (
    <div className="min-h-screen bg-background">
      <section className="bg-warm border-b border-border/70">
        <div className="mx-auto max-w-5xl px-5 pt-6 pb-24">
          <div className="flex items-center justify-between"><Logo />
            {session ? <Button asChild variant="outline"><Link to="/my">My bookings</Link></Button> : null}
          </div>
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="mt-12 flex items-start gap-5">
            <span className="hidden size-20 shrink-0 place-items-center rounded-[1.75rem] bg-[linear-gradient(135deg,#8b5cf6,#d946ef)] font-display text-4xl font-semibold text-cream shadow-[0_12px_32px_-10px_rgb(168_85_247/.7)] sm:grid">
              {b.name.slice(0, 1).toUpperCase()}
            </span>
            <div className="max-w-2xl">
              <h1 className="text-4xl font-semibold text-ink md:text-5xl">{b.name}</h1>
              {b.description && <p className="mt-3 text-lg text-stone-600">{b.description}</p>}
              <div className="mt-5 flex flex-wrap gap-2 text-sm text-stone-700">
                {b.address && <span className="flex items-center gap-1.5 rounded-full border bg-card px-3 py-1"><MapPin className="size-4 text-clay-600" />{b.address}</span>}
                {b.phone && <span className="flex items-center gap-1.5 rounded-full border bg-card px-3 py-1"><Phone className="size-4 text-clay-600" />{b.phone}</span>}
                <span className="flex items-center gap-1.5 rounded-full border bg-card px-3 py-1"><Clock className="size-4 text-clay-600" />{tz}</span>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      <main className="relative z-10 mx-auto -mt-14 grid max-w-5xl gap-6 px-5 pb-16 lg:grid-cols-3">
        {done ? (
          <Card className="p-8 text-center lg:col-span-3">
            <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="mx-auto grid size-16 place-items-center rounded-full bg-emerald-100">
              <CheckCircle2 className="size-9 text-emerald-600" />
            </motion.div>
            <h2 className="mt-5 text-2xl font-bold">Request sent!</h2>
            <p className="mt-2 text-muted-foreground">{done.service} · {done.when}</p>
            <p className="mt-1 text-sm text-muted-foreground">Your booking is waiting for approval. We'll email {session?.user.email} as soon as it's accepted.</p>
            <div className="mt-6 flex justify-center gap-2">
              <Button asChild><Link to="/my">View my bookings</Link></Button>
              <Button variant="outline" onClick={() => { setDone(null); setSlot(null); setKey(idemKey("book")); }}>Book another</Button>
            </div>
          </Card>
        ) : (
          <>
            <Card className="min-w-0 space-y-6 p-5 md:p-6 lg:col-span-2">
              <div>
                <h2 className="mb-3 font-display text-xl font-semibold">1. Choose a service</h2>
                {services.length === 0 ? <p className="text-sm text-muted-foreground">No services available yet.</p> : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {services.map((s) => (
                      <button key={s.id} onClick={() => { setServiceId(s.id); setSlot(null); }}
                        className={cn("cursor-pointer rounded-2xl border bg-card p-4 text-left transition hover:border-primary/50",
                          s.id === serviceId && "border-primary bg-clay-50 ring-2 ring-primary/20")}>
                        <div className="flex items-start justify-between gap-2"><span className="font-medium">{s.name}</span><span className="font-display font-semibold">{money(s.price_minor, b.currency)}</span></div>
                        <p className="mt-1 text-xs text-muted-foreground">{s.duration_minutes} min{s.description ? ` · ${s.description}` : ""}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {staff.length > 1 && (
                <div>
                  <h2 className="mb-3 font-display text-xl font-semibold">2. Who would you like?</h2>
                  <div className="flex flex-wrap gap-2">
                    {[{ id: "", display_name: "Anyone available" }, ...staff].map((m) => (
                      <Button key={m.id} size="sm" variant={staffId === m.id ? "default" : "outline"} onClick={() => { setStaffId(m.id); setSlot(null); }}><User /> {m.display_name}</Button>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <h2 className="mb-3 font-display text-xl font-semibold">{staff.length > 1 ? "3" : "2"}. Pick a time</h2>
                <SlotPicker businessId={b.id} serviceId={serviceId || null} staffId={staffId || null} timezone={tz} value={chosen} onChange={(s) => { setSlot(s); if (s) setRestored(null); }} />
              </div>
              <div>
                <h2 className="mb-2 font-display text-xl font-semibold">Anything we should know? <span className="font-normal text-muted-foreground">(optional)</span></h2>
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} className="min-h-16" />
              </div>
            </Card>
            <div className="min-w-0 space-y-6">
              <Card className="sticky top-4 p-5">
                <h3 className="font-semibold">Your booking</h3>
                <dl className="mt-4 space-y-2 text-sm">
                  <div className="flex justify-between"><dt className="text-muted-foreground">Service</dt><dd className="font-medium">{service?.name ?? "—"}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">When</dt><dd className="text-right font-medium">{chosen ? fmtDateTime(chosen.slot_start, tz) : "—"}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted-foreground">Price</dt><dd className="font-display font-semibold">{service ? money(service.price_minor, b.currency) : "—"}</dd></div>
                </dl>
                <Button className="mt-5 w-full" size="lg" variant="glow" disabled={!chosen || !service || busy} onClick={book}>
                  {busy ? <Loader2 className="animate-spin" /> : <CalendarCheck2 />} {session ? "Request booking" : "Sign in with Google to book"}
                </Button>
                <p className="mt-3 text-xs text-muted-foreground">Free cancellation up to {b.cancellation_window_hours} hours before. Pay at the venue.</p>
              </Card>
              <Card className="p-5">
                <h3 className="mb-3 font-semibold">Opening hours</h3>
                <ul className="space-y-1 text-sm">
                  {hours.map((h) => (
                    <li key={h.id} className="flex justify-between"><span className="text-muted-foreground">{DAYS[h.day_of_week]}</span>
                      <span>{h.is_closed ? "Closed" : `${h.open_time?.slice(0, 5)} – ${h.close_time?.slice(0, 5)}`}</span></li>
                  ))}
                </ul>
              </Card>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
