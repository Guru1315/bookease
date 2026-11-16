import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "./auth";
import { supabase } from "./supabase";
import type { Business, Membership } from "./types";

interface BusinessState {
  memberships: Membership[];
  membership: Membership | null;
  business: Business | null;
  loading: boolean;
  isOwner: boolean;
  canBill: boolean;
  canRecordPayments: boolean;
  select: (businessId: string) => void;
  refresh: () => Promise<void>;
}

const Ctx = createContext<BusinessState | null>(null);
const KEY = "lb.business";

export function BusinessProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    try { return localStorage.getItem(KEY); } catch { return null; }
  });
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!session) { setMemberships([]); setLoading(false); return; }
    setLoading(true);
    const { data, error } = await supabase
      .from("business_members")
      .select("*, businesses(*)")
      .eq("user_id", session.user.id)
      .eq("is_active", true)
      .order("created_at");
    if (!error) setMemberships((data ?? []) as Membership[]);
    setLoading(false);
  }, [session]);

  useEffect(() => { refresh(); }, [refresh]);

  const membership = useMemo(
    () => memberships.find((m) => m.business_id === selectedId) ?? memberships[0] ?? null,
    [memberships, selectedId],
  );

  const value = useMemo<BusinessState>(() => ({
    memberships,
    membership,
    business: membership?.businesses ?? null,
    loading,
    isOwner: membership?.role === "owner",
    canBill: !!membership && (membership.role === "owner" || membership.can_view_billing),
    canRecordPayments: !!membership && (membership.role === "owner" || membership.can_record_payments),
    select(id: string) {
      setSelectedId(id);
      try { localStorage.setItem(KEY, id); } catch { /* storage unavailable */ }
    },
    refresh,
  }), [memberships, membership, loading, refresh]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useBusiness() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useBusiness must be used within BusinessProvider");
  return ctx;
}

/** Same as useBusiness but asserts a business is selected (pages under /app). */
export function useCurrentBusiness() {
  const ctx = useBusiness();
  if (!ctx.business || !ctx.membership) throw new Error("No business selected");
  return { ...ctx, business: ctx.business, membership: ctx.membership };
}
