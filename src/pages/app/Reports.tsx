import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ErrorState, PageHeader, StatCard } from "@/components/layout/Page";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/misc";
import { useCurrentBusiness } from "@/lib/business";
import { money } from "@/lib/format";
import { CircleDollarSign, FileWarning, Percent, Receipt } from "lucide-react";
import { RevenueChart, useDashboard } from "./Dashboard";

const COLORS = ["#a78bfa", "#22d3ee", "#22d3ee", "#d97706", "#fb7185", "#874368", "#a16207"];

export default function Reports() {
  const { business } = useCurrentBusiness();
  const { data, loading, error, reload } = useDashboard(business.id);
  const cur = business.currency;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const m = data?.money;
  const yearInvoiced = data?.monthly?.reduce((s, x) => s + x.invoiced, 0) ?? 0;
  const yearCollected = data?.monthly?.reduce((s, x) => s + x.collected, 0) ?? 0;
  const rate = yearInvoiced ? Math.round((yearCollected / yearInvoiced) * 100) : 0;
  const a = data?.appointments;
  const outcome = a ? [
    { name: "Completed", value: a.completed_30d }, { name: "Cancelled", value: a.cancelled_30d }, { name: "No-show", value: a.no_show_30d },
  ].filter((x) => x.value > 0) : [];

  return (
    <div className="space-y-6">
      <PageHeader title="Reports & analytics" description="Invoiced revenue is what you billed. Collected revenue is money actually recorded as received." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Invoiced (12 months)" value={money(yearInvoiced, cur)} icon={Receipt} loading={loading} />
        <StatCard label="Collected (12 months)" value={money(yearCollected, cur)} icon={CircleDollarSign} tone="emerald" loading={loading} />
        <StatCard label="Collection rate" value={`${rate}%`} icon={Percent} tone="sky" loading={loading} hint="Collected ÷ invoiced" />
        <StatCard label="Overdue now" value={money(m?.overdue ?? 0, cur)} icon={FileWarning} tone="rose" loading={loading} hint={`${m?.overdue_count ?? 0} invoice(s)`} />
      </div>
      <Card>
        <CardHeader><CardTitle>Monthly revenue trend</CardTitle><CardDescription>Invoiced vs. collected</CardDescription></CardHeader>
        <CardContent>{loading || !data?.monthly ? <Skeleton className="h-64" /> : <RevenueChart data={data.monthly} currency={cur} />}</CardContent>
      </Card>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Service performance</CardTitle><CardDescription>Bookings and outcomes, last 90 days</CardDescription></CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-64" /> : (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={data!.services.map((s) => ({ name: s.service, Completed: s.completed, Cancelled: s.cancelled, Other: Math.max(0, s.bookings - s.completed - s.cancelled) }))}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#23232f" />
                  <XAxis dataKey="name" fontSize={12} tickLine={false} axisLine={false} interval={0} tickFormatter={(v: string) => (v.length > 12 ? `${v.slice(0, 11)}…` : v)} />
                  <YAxis allowDecimals={false} fontSize={12} tickLine={false} axisLine={false} width={30} />
                  <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #2a2a38", background: "#12121b", color: "#ededf2" }} itemStyle={{ color: "#ededf2" }} cursor={{ fill: "rgb(139 92 246 / .08)" }} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="Completed" stackId="a" fill="#22d3ee" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="Other" name="Upcoming / other" stackId="a" fill="#a78bfa" />
                  <Bar dataKey="Cancelled" stackId="a" fill="#fb7185" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Outcomes (30 days)</CardTitle></CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-64" /> : outcome.length === 0 ? <p className="py-20 text-center text-sm text-muted-foreground">No finished appointments yet.</p> : (
              <ResponsiveContainer width="100%" height={260}>
                <PieChart>
                  <Pie data={outcome} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={3}>
                    {outcome.map((_, i) => <Cell key={i} fill={[COLORS[2], COLORS[4], "#a8a29e"][i]} />)}
                  </Pie>
                  <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #2a2a38", background: "#12121b", color: "#ededf2" }} itemStyle={{ color: "#ededf2" }} cursor={{ fill: "rgb(139 92 246 / .08)" }} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>
      {data?.services && data.services.some((s) => s.revenue_minor) && (
        <Card>
          <CardHeader><CardTitle>Revenue by service (completed, 90 days)</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {data.services.filter((s) => s.revenue_minor).map((s) => (
              <div key={s.service} className="flex justify-between border-b py-1.5 text-sm last:border-0"><span>{s.service}</span><b>{money(s.revenue_minor, cur)}</b></div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
