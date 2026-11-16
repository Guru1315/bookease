import { AlertTriangle, CheckCircle2, Crown, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ErrorState, PageHeader } from "@/components/layout/Page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/misc";
import { q, useQuery } from "@/hooks/use-query";
import { useCurrentBusiness } from "@/lib/business";
import { friendlyError } from "@/lib/errors";
import { fmtDate, money } from "@/lib/format";
import { supabase } from "@/lib/supabase";

interface Usage {
  plan: string; status: string; effective_plan: string; period_end: string | null;
  limits: { staff: number; services: number; appointments: number };
  usage: { staff: number; services: number; appointments: number };
}
interface Plan { plan: string; display_name: string; max_staff: number; max_services: number; max_appointments_per_month: number; price_minor: number; features: Record<string, boolean> }

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
  return (
    <div>
      <div className="flex justify-between text-sm"><span>{label}</span><span className="font-medium">{used} / {limit.toLocaleString("en-IN")}</span></div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
        <div className={`h-full rounded-full ${pct >= 90 ? "bg-red-500" : pct >= 70 ? "bg-amber-500" : "bg-gradient-to-r from-indigo-500 to-cyan-500"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default function Subscription() {
  const { business } = useCurrentBusiness();
  const [busy, setBusy] = useState<string | null>(null);
  const { data, loading, error, reload } = useQuery(async () => ({
    usage: (await q(supabase.rpc("business_usage", { p_business_id: business.id }))) as Usage,
    plans: (await q(supabase.from("plan_limits").select("*").order("price_minor"))) as Plan[],
  }), [business.id]);

  async function change(plan: string) {
    setBusy(plan);
    try { await q(supabase.rpc("change_plan", { p_business_id: business.id, p_plan: plan })); toast.success(plan === "pro" ? "Pro trial started" : "Switched to Free"); reload(); }
    catch (e) { toast.error(friendlyError(e)); } finally { setBusy(null); }
  }

  if (error) return <ErrorState message={error} onRetry={reload} />;
  const u = data?.usage;
  return (
    <div className="space-y-6">
      <PageHeader title="Subscription" description="Plan limits are enforced by the database for staff, services and monthly appointments." />
      <Card className="flex gap-3 border-amber-200 bg-amber-50/70 p-4 text-sm">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
        <p>Online subscription billing is <b>not live</b>. Upgrading starts a 14-day Pro trial without charging anything. Paid subscriptions require a payment gateway (e.g. Razorpay or Stripe) to be integrated and tested first.</p>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">Current plan {u && <Badge variant={u.plan === "pro" ? "violet" : "muted"}>{u.plan.toUpperCase()}</Badge>} {u && <Badge variant="info">{u.status}</Badge>}</CardTitle>
          {u?.period_end && <CardDescription>Trial ends {fmtDate(u.period_end, business.timezone)}</CardDescription>}
        </CardHeader>
        <CardContent className="grid gap-5 md:grid-cols-3">
          {loading || !u ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />) : (
            <>
              <Meter label="Team members" used={u.usage.staff} limit={u.limits.staff} />
              <Meter label="Active services" used={u.usage.services} limit={u.limits.services} />
              <Meter label="Appointments this month" used={u.usage.appointments} limit={u.limits.appointments} />
            </>
          )}
        </CardContent>
      </Card>
      <div className="grid gap-6 md:grid-cols-2">
        {data?.plans.map((p) => {
          const current = u?.plan === p.plan;
          return (
            <Card key={p.plan} className={p.plan === "pro" ? "border-indigo-300 shadow-lg shadow-indigo-500/10" : ""}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">{p.plan === "pro" && <Crown className="size-4 text-violet-600" />}{p.display_name}{current && <Badge variant="success">Current</Badge>}</CardTitle>
                <CardDescription><span className="font-display text-3xl font-bold text-foreground">{money(p.price_minor, "INR")}</span> / month</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {[`${p.max_staff} team members`, `${p.max_services} services`, `${p.max_appointments_per_month.toLocaleString("en-IN")} appointments / month`,
                  `Overdue follow-ups: ${p.features.overdue_followups ? "yes" : "no"}`, `Daily report email: ${p.features.daily_report ? "yes" : "no"}`].map((f) => (
                  <p key={f} className="flex items-center gap-2"><CheckCircle2 className="size-4 text-emerald-500" />{f}</p>
                ))}
                <Button className="mt-4 w-full" variant={p.plan === "pro" ? "glow" : "outline"} disabled={current || !!busy} onClick={() => change(p.plan)}>
                  {busy === p.plan && <Loader2 className="animate-spin" />}
                  {current ? "Current plan" : p.plan === "pro" ? "Start 14-day Pro trial" : "Downgrade to Free"}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
