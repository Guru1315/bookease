import { Loader2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Skeleton } from "@/components/ui/misc";
import { addDays, fmtDayKey, fmtTime, todayKey } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { Slot } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Shows the next N days (in the BUSINESS timezone) and the server-computed available slots.
 * Availability comes from public.get_available_slots, which honours business hours, staff availability,
 * minimum notice and existing bookings. The final booking is re-validated on the server.
 */
export function SlotPicker({ businessId, serviceId, staffId, timezone, value, onChange, days = 14 }: {
  businessId: string; serviceId: string | null; staffId: string | null; timezone: string;
  value: Slot | null; onChange: (s: Slot | null) => void; days?: number;
}) {
  const dayKeys = useMemo(() => Array.from({ length: days }, (_, i) => addDays(todayKey(timezone), i)), [timezone, days]);
  const [day, setDay] = useState(dayKeys[0]);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!serviceId) { setSlots(null); return; }
    let active = true;
    setLoading(true); setErr(null); onChange(null);
    supabase.rpc("get_available_slots", { p_business_id: businessId, p_service_id: serviceId, p_date: day, p_staff_member_id: staffId })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) { setErr("Could not load availability."); setSlots([]); }
        else {
          // Without a specific staff member, show each start time once (the server picks a free person)
          const seen = new Set<string>();
          setSlots(((data ?? []) as Slot[]).filter((s) => (staffId ? true : !seen.has(s.slot_start) && seen.add(s.slot_start))));
        }
        setLoading(false);
      });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId, serviceId, staffId, day]);

  const groups = useMemo(() => {
    const g: Record<string, Slot[]> = { Morning: [], Afternoon: [], Evening: [] };
    for (const s of slots ?? []) {
      const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: timezone }).format(new Date(s.slot_start)));
      (h < 12 ? g.Morning : h < 17 ? g.Afternoon : g.Evening).push(s);
    }
    return g;
  }, [slots, timezone]);

  return (
    <div className="space-y-4">
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2" role="listbox" aria-label="Choose a day">
        {dayKeys.map((k) => (
          <button key={k} type="button" role="option" aria-selected={k === day} onClick={() => setDay(k)}
            className={cn("flex min-w-16 shrink-0 cursor-pointer flex-col items-center rounded-xl border px-3 py-2 text-xs transition",
              k === day ? "border-primary bg-primary text-primary-foreground shadow-md shadow-primary/30" : "bg-background hover:border-primary/40 hover:bg-accent")}>
            <span className="font-medium uppercase opacity-80">{fmtDayKey(k, { weekday: "short" })}</span>
            <span className="font-display text-lg font-bold">{fmtDayKey(k, { day: "numeric" })}</span>
            <span className="opacity-70">{fmtDayKey(k, { month: "short" })}</span>
          </button>
        ))}
      </div>
      {!serviceId ? <p className="text-sm text-muted-foreground">Choose a service to see available times.</p>
        : loading ? <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-9" />)}</div>
        : err ? <p className="text-sm text-red-600">{err}</p>
        : (slots ?? []).length === 0 ? (
          <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No free times on this day. Try another date.</div>
        ) : (
          <div className="space-y-3">
            {Object.entries(groups).filter(([, v]) => v.length).map(([label, list]) => (
              <div key={label}>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
                  {list.map((s) => {
                    const active = value?.slot_start === s.slot_start && value?.o_staff_id === s.o_staff_id;
                    return (
                      <button key={s.slot_start + s.o_staff_id} type="button" onClick={() => onChange(s)}
                        className={cn("h-9 cursor-pointer rounded-lg border text-sm font-medium transition",
                          active ? "border-primary bg-primary text-primary-foreground" : "hover:border-primary/50 hover:bg-accent")}>
                        {fmtTime(s.slot_start, timezone)}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      {loading && <span className="sr-only"><Loader2 /> loading</span>}
      <p className="text-xs text-muted-foreground">Times are in {timezone}.</p>
    </div>
  );
}
