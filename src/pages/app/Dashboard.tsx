import {
  AlertTriangle, ArrowRight, CalendarCheck2, CalendarClock, CheckCircle2, CircleDollarSign, Clock, FileWarning, MailCheck,
  Receipt, Repeat2, XCircle,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ErrorState, PageHeader, StatCard, StatusBadge } from "@/components/layout/Page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/misc";
import { useQuery } from "@/hooks/use-query";
import { useCurrentBusiness } from "@/lib/business";
import { APPOINTMENT_STATUS, fmtTime, money, moneyCompact, timeAgo, WORKFLOW_LABEL } from "@/lib/format";
import { supabase } from "@/lib/supabase";

export interface DashboardData {
  timezone: string; currency: string; today: string; can_bill: boolean; is_owner: boolean;
  appointments: { today: number; upcoming_7d: number; completed_30d: number; cancelled_30d: number; no_show_30d: number; reschedule_requests: number };
  today_list: { id: string; starts_at: string; ends_at: string; status: string; customer: string; service: string; staff: string }[];
  recent_activity: { at: string; from: string | null; to: string; customer: string; service: string }[];
  services: { service: string; bookings: number; completed: number; cancelled: number; revenue_minor: number | null }[];
  money?: { collected_30d: number; collected_all: number; invoiced_30d: number; outstanding: number; outstanding_count: number; overdue: number; overdue_count: number };
  monthly?: { month: string; invoiced: number; collected: number }[];
  emails_30d?: Record<string, number>;
  automation_7d?: Record<string, number>;
  recent_failures?: { id: string; workflow: string; error: string; at: string; attempts: number }[];
}

export function useDashboard(businessId: string) {
  return useQuery(async () => {
    const { data, error } = await supabase.rpc("business_dashboard", { p_business_id: businessId });
    if (error) throw error;
    return data as DashboardData;
  }, [businessId]);
}

export function RevenueChart({ data, currency }: { data: { month: string; invoiced: number; collected: number }[]; currency: string }) {
  const rows = data.map((d) => ({
    label: new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "UTC" }).format(new Date(`${d.month}-01T00:00:00Z`)),
    Invoiced: d.invoiced / 100, Collected: d.collected / 100,
  }));
  return (
    <ResponsiveContainer width="100%" height={260}>
      <AreaChart data={rows} margin={{ left: 0, right: 8, top: 8 }}>
        <defs>
          <linearGradient id="gInv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#a78bfa" stopOpacity={0.35} /><stop offset="1" stopColor="#a78bfa" stopOpacity={0} /></linearGradient>
          <linearGradient id="gCol" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#22d3ee" stopOpacity={0.4} /><stop offset="1" stopColor="#22d3ee" stopOpacity={0} /></linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#23232f" vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} stroke="#7c7c8f" />
        <YAxis tickLine={false} axisLine={false} fontSize={12} stroke="#7c7c8f" width={56} tickFormatter={(v) => moneyCompact(v * 100, currency)} />
        <Tooltip formatter={(v: number) => money(v * 100, currency)} contentStyle={{ borderRadius: 12, border: "1px solid #2a2a38", background: "#12121b", color: "#ededf2" }} itemStyle={{ color: "#ededf2" }} cursor={{ fill: "rgb(139 92 246 / .08)" }} />
        <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        <Area type="monotone" dataKey="Invoiced" stroke="#a78bfa" strokeWidth={2} fill="url(#gInv)" />
        <Area type="monotone" dataKey="Collected" stroke="#22d3ee" strokeWidth={2} fill="url(#gCol)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export default function Dashboard() {
  const { business } = useCurrentBusiness();
  const { data, loading, error, reload } = useDashboard(business.id);
  const tz = business.timezone;
  const cur = business.currency;
  const greeting = (() => {
    const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(new Date()));
    return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  })();

  if (error) return <ErrorState message={error} onRetry={reload} />;
  const a = data?.appointments;
  const m = data?.money;

  return (
    <div className="space-y-6">
      <PageHeader title={`${greeting} 👋`}
        description={`Here's what's happening at ${business.name} today.`}
        actions={<Button asChild variant="glow"><Link to="/app/appointments?new=1"><CalendarCheck2 /> New appointment</Link></Button>} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Today's appointments" value={a?.today ?? 0} icon={CalendarClock} loading={loading} hint={`${a?.upcoming_7d ?? 0} upcoming in 7 days`} />
        <StatCard label="Completed (30 days)" value={a?.completed_30d ?? 0} icon={CheckCircle2} tone="emerald" loading={loading} hint={`${a?.no_show_30d ?? 0} no-shows`} />
        <StatCard label="Cancelled (30 days)" value={a?.cancelled_30d ?? 0} icon={XCircle} tone="rose" loading={loading}
          hint={a?.reschedule_requests ? `${a.reschedule_requests} reschedule request(s) waiting` : "No pending reschedule requests"} />
        {data?.can_bill && m ? (
          <StatCard label="Collected (30 days)" value={money(m.collected_30d, cur)} icon={CircleDollarSign} tone="sky" loading={loading}
            hint={`Invoiced ${money(m.invoiced_30d, cur)} · not the same as collected`} />
        ) : (
          <StatCard label="Reschedule requests" value={a?.reschedule_requests ?? 0} icon={Repeat2} tone="violet" loading={loading} />
        )}
      </div>

      {data?.can_bill && m && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <StatCard label="Outstanding" value={money(m.outstanding, cur)} icon={Receipt} tone="amber" hint={`${m.outstanding_count} unpaid invoice(s)`} />
          <StatCard label="Overdue" value={money(m.overdue, cur)} icon={FileWarning} tone="rose" hint={`${m.overdue_count} overdue invoice(s)`} />
          <StatCard label="Collected all-time" value={money(m.collected_all, cur)} icon={CircleDollarSign} tone="emerald" hint="Payments actually recorded" />
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-center justify-between">
            <div><CardTitle>Today's schedule</CardTitle><CardDescription>Times shown in {tz}</CardDescription></div>
            <Button asChild variant="ghost" size="sm"><Link to="/app/appointments">Calendar <ArrowRight /></Link></Button>
          </CardHeader>
          <CardContent>
            {loading ? <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}</div>
              : data!.today_list.length === 0 ? (
                <div className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">
                  No appointments today. Share your booking link: <span className="font-medium text-foreground">/b/{business.slug}</span>
                </div>
              ) : (
                <ul className="space-y-2">
                  {data!.today_list.map((t) => (
                    <li key={t.id} className="flex items-center gap-4 rounded-xl border p-3 transition hover:bg-muted/40">
                      <div className="w-20 shrink-0 text-center">
                        <div className="font-display text-base font-bold">{fmtTime(t.starts_at, tz)}</div>
                        <div className="text-xs text-muted-foreground">{fmtTime(t.ends_at, tz)}</div>
                      </div>
                      <span className={`h-10 w-1 rounded-full ${APPOINTMENT_STATUS[t.status]?.dot ?? "bg-stone-300"}`} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{t.customer}</div>
                        <div className="truncate text-sm text-muted-foreground">{t.service} · with {t.staff}</div>
                      </div>
                      <StatusBadge kind="appointment" status={t.status} />
                    </li>
                  ))}
                </ul>
              )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Recent activity</CardTitle><CardDescription>Latest appointment changes</CardDescription></CardHeader>
          <CardContent>
            {loading ? <div className="space-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
              : data!.recent_activity.length === 0 ? <p className="text-sm text-muted-foreground">No activity yet.</p> : (
                <ol className="relative space-y-4 border-l pl-5">
                  {data!.recent_activity.map((r, i) => (
                    <li key={i} className="relative">
                      <span className={`absolute top-1.5 -left-[25px] size-2.5 rounded-full ring-4 ring-background ${APPOINTMENT_STATUS[r.to]?.dot ?? "bg-stone-300"}`} />
                      <p className="text-sm"><span className="font-medium">{r.customer}</span> · {r.service}</p>
                      <p className="text-xs text-muted-foreground">{r.from ? `${APPOINTMENT_STATUS[r.from]?.label} → ` : "Booked as "}{APPOINTMENT_STATUS[r.to]?.label} · {timeAgo(r.at)}</p>
                    </li>
                  ))}
                </ol>
              )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        {data?.monthly && (
          <Card className="xl:col-span-2">
            <CardHeader><CardTitle>Monthly revenue</CardTitle><CardDescription>Invoiced value vs. money actually collected (last 12 months)</CardDescription></CardHeader>
            <CardContent><RevenueChart data={data.monthly} currency={cur} /></CardContent>
          </Card>
        )}
        <Card className={data?.monthly ? "" : "xl:col-span-3"}>
          <CardHeader><CardTitle>Service performance</CardTitle><CardDescription>Last 90 days</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            {loading ? <Skeleton className="h-32" /> : data!.services.length === 0 ? (
              <p className="text-sm text-muted-foreground">Add services to see performance. <Link className="text-primary underline" to="/app/services">Add a service</Link></p>
            ) : data!.services.slice(0, 6).map((s) => {
              const max = Math.max(1, ...data!.services.map((x) => x.bookings));
              return (
                <div key={s.service}>
                  <div className="flex justify-between text-sm"><span className="truncate font-medium">{s.service}</span>
                    <span className="text-muted-foreground">{s.bookings} booked{s.revenue_minor != null && ` · ${money(s.revenue_minor, cur)}`}</span></div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-gradient-to-r from-clay-500 to-clay-400" style={{ width: `${(s.bookings / max) * 100}%` }} />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      {data?.is_owner && (
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div><CardTitle>Automation health</CardTitle><CardDescription>Emails (30 days) and background jobs (7 days)</CardDescription></div>
            <Button asChild variant="ghost" size="sm"><Link to="/app/automation">Details <ArrowRight /></Link></Button>
          </CardHeader>
          <CardContent className="grid gap-6 md:grid-cols-3">
            <div>
              <p className="mb-2 flex items-center gap-2 text-sm font-medium"><MailCheck className="size-4 text-clay-500" /> Email delivery</p>
              <div className="flex flex-wrap gap-2">
                {Object.keys(data.emails_30d ?? {}).length === 0 ? <span className="text-sm text-muted-foreground">No emails yet</span>
                  : Object.entries(data.emails_30d!).map(([k, v]) => <span key={k} className="flex items-center gap-1.5"><StatusBadge kind="email" status={k} /><span className="text-sm font-semibold">{v}</span></span>)}
              </div>
            </div>
            <div>
              <p className="mb-2 flex items-center gap-2 text-sm font-medium"><Clock className="size-4 text-clay-500" /> Automation runs</p>
              <div className="flex flex-wrap gap-2">
                {Object.keys(data.automation_7d ?? {}).length === 0 ? <span className="text-sm text-muted-foreground">No runs yet</span>
                  : Object.entries(data.automation_7d!).map(([k, v]) => <span key={k} className="flex items-center gap-1.5"><StatusBadge kind="automation" status={k} /><span className="text-sm font-semibold">{v}</span></span>)}
              </div>
            </div>
            <div>
              <p className="mb-2 flex items-center gap-2 text-sm font-medium"><AlertTriangle className="size-4 text-amber-500" /> Recent failures</p>
              {(data.recent_failures ?? []).length === 0 ? <Badge variant="success">All clear</Badge> : (
                <ul className="space-y-1.5 text-sm">
                  {data.recent_failures!.map((f) => (
                    <li key={f.id} className="truncate"><span className="font-medium">{WORKFLOW_LABEL[f.workflow] ?? f.workflow}</span>
                      <span className="text-muted-foreground"> · {f.error ?? "error"} · try {f.attempts}/5</span></li>
                  ))}
                </ul>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
