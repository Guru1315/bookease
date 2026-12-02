import { Activity, ArrowLeft, Building2, CircleDollarSign, Mail, Play, RefreshCw, ShieldCheck, Users } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ErrorState, StatCard, StatusBadge, TableSkeleton } from "@/components/layout/Page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch, Table, TBody, TD, TH, THead, TR } from "@/components/ui/misc";
import { q, useQuery } from "@/hooks/use-query";
import { useAuth } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { money, timeAgo, WORKFLOW_LABEL } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { AutomationLog, EmailLog } from "@/lib/types";
import { AddServiceCard, ApprovalQueue } from "./ApproverPanel";

interface Overview {
  businesses: number; active_businesses: number; users: number; appointments_30d: number; collected_30d: number;
  plans: Record<string, number>; emails_30d: Record<string, number>; automation_7d: Record<string, number>;
  business_list: { id: string; name: string; slug: string; is_active: boolean; created_at: string; owner_email: string; plan: string; plan_status: string; timezone: string; appointments: number; members: number; email_failures: number }[];
  cron_jobs: { job: string; status: string; at: string; duration_ms: number | null; result: Record<string, unknown>; error: string | null }[];
}

const JOBS = ["appointment-reminders", "overdue-invoices", "daily-reports", "failure-monitor", "outbox-sweeper", "automation-cleanup"];

export default function Admin() {
  const { profile } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const { data, loading, error, reload } = useQuery(async () => ({
    overview: (await q(supabase.rpc("admin_platform_overview"))) as Overview,
    failures: (await q(supabase.from("automation_logs").select("*").in("status", ["failed", "retrying"]).order("updated_at", { ascending: false }).limit(30))) as AutomationLog[],
    emailFailures: (await q(supabase.from("email_delivery_logs").select("*").in("status", ["failed", "bounced", "complained"]).order("created_at", { ascending: false }).limit(30))) as EmailLog[],
  }), []);

  async function toggleBusiness(id: string, active: boolean) {
    try { await q(supabase.rpc("admin_set_business_status", { p_business_id: id, p_active: active })); toast.success(active ? "Business activated" : "Business suspended"); reload(); }
    catch (e) { toast.error(friendlyError(e)); }
  }
  async function runJob(job: string) {
    setBusy(job);
    try { await q(supabase.rpc("admin_run_job", { p_job: job })); toast.success(`Ran ${job}`); reload(); }
    catch (e) { toast.error(friendlyError(e)); } finally { setBusy(null); }
  }

  if (error) return <div className="p-8"><ErrorState message={error} onRetry={reload} /></div>;
  const o = data?.overview;
  return (
    <div className="min-h-screen bg-background">
      <header className="bg-[linear-gradient(135deg,#1e1438,#0b0b14)] px-4 py-5 text-cream md:px-8">
        <div className="mx-auto flex max-w-7xl items-center gap-3">
          <Link to="/app" className="rounded-full p-1.5 hover:bg-white/10" aria-label="Back to app"><ArrowLeft className="size-5" /></Link>
          <ShieldCheck className="size-6 text-clay-300" />
          <div><h1 className="text-xl font-semibold">Platform administration</h1><p className="text-xs text-cream/70">SaaS-wide view · every action here is checked by the database</p></div>
          <Button variant="ghost" className="ml-auto text-white hover:bg-white/10 hover:text-white" onClick={reload}><RefreshCw /> Refresh</Button>
        </div>
      </header>
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 md:px-8">
        {profile?.is_approver && (
          <div id="approvals" className="grid scroll-mt-6 gap-6 xl:grid-cols-[1.6fr_1fr]">
            <ApprovalQueue onChanged={reload} />
            <AddServiceCard />
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Businesses" value={`${o?.active_businesses ?? 0} / ${o?.businesses ?? 0}`} hint="active / total" icon={Building2} loading={loading} />
          <StatCard label="Users" value={o?.users ?? 0} icon={Users} tone="sky" loading={loading} hint={o ? Object.entries(o.plans).map(([k, v]) => `${v} ${k}`).join(" · ") : ""} />
          <StatCard label="Appointments (30d)" value={o?.appointments_30d ?? 0} icon={Activity} tone="violet" loading={loading} />
          <StatCard label="Collected (30d)" value={money(o?.collected_30d ?? 0, "INR")} icon={CircleDollarSign} tone="emerald" loading={loading} hint="All businesses (mixed currencies shown as INR)" />
        </div>

        <div className="grid gap-6 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardHeader><CardTitle>Scheduled jobs (Supabase Cron)</CardTitle><CardDescription>Latest run of each pg_cron job. You can trigger one manually for testing.</CardDescription></CardHeader>
            <CardContent>
              <Table>
                <THead><TR><TH>Job</TH><TH>Last run</TH><TH>Status</TH><TH>Result</TH><TH /></TR></THead>
                <TBody>
                  {JOBS.map((j) => {
                    const r = o?.cron_jobs.find((c) => c.job === j);
                    return (
                      <TR key={j}>
                        <TD className="font-mono text-xs">{j}</TD>
                        <TD className="text-muted-foreground">{r ? timeAgo(r.at) : "never"}</TD>
                        <TD>{r ? <Badge variant={r.status === "success" ? "success" : r.status === "failed" ? "danger" : "warning"}>{r.status}</Badge> : "—"}</TD>
                        <TD className="max-w-xs truncate font-mono text-xs text-muted-foreground" title={r?.error ?? JSON.stringify(r?.result)}>{r?.error ?? (r ? JSON.stringify(r.result) : "")}</TD>
                        <TD className="text-right"><Button size="sm" variant="outline" disabled={!!busy} onClick={() => runJob(j)}><Play /> Run</Button></TD>
                      </TR>
                    );
                  })}
                </TBody>
              </Table>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><Mail className="size-4" /> Email (30 days)</CardTitle></CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {o && Object.keys(o.emails_30d).length === 0 && <p className="text-sm text-muted-foreground">No emails yet.</p>}
              {o && Object.entries(o.emails_30d).map(([k, v]) => <span key={k} className="flex items-center gap-1"><StatusBadge kind="email" status={k} /><b className="text-sm">{v}</b></span>)}
              <div className="mt-3 w-full border-t pt-3">
                <p className="mb-2 text-sm font-medium">Automation (7 days)</p>
                <div className="flex flex-wrap gap-2">{o && Object.entries(o.automation_7d).map(([k, v]) => <span key={k} className="flex items-center gap-1"><StatusBadge kind="automation" status={k} /><b className="text-sm">{v}</b></span>)}</div>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader><CardTitle>Business accounts</CardTitle><CardDescription>Suspending a business hides its booking page and blocks new bookings.</CardDescription></CardHeader>
          {loading ? <TableSkeleton /> : (
            <Table>
              <THead><TR><TH>Business</TH><TH>Owner</TH><TH>Plan</TH><TH>Members</TH><TH>Appointments</TH><TH>Email failures</TH><TH>Created</TH><TH>Active</TH></TR></THead>
              <TBody>
                {o!.business_list.map((b) => (
                  <TR key={b.id}>
                    <TD><p className="font-medium">{b.name}</p><p className="text-xs text-muted-foreground">/{b.slug} · {b.timezone}</p></TD>
                    <TD className="text-muted-foreground">{b.owner_email}</TD>
                    <TD><Badge variant={b.plan === "pro" ? "violet" : "muted"}>{b.plan} · {b.plan_status}</Badge></TD>
                    <TD>{b.members}</TD><TD>{b.appointments}</TD>
                    <TD>{b.email_failures ? <Badge variant="danger">{b.email_failures}</Badge> : "0"}</TD>
                    <TD className="text-muted-foreground">{timeAgo(b.created_at)}</TD>
                    <TD><Switch checked={b.is_active} onCheckedChange={(v) => toggleBusiness(b.id, v)} aria-label="Business active" /></TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </Card>

        <div className="grid gap-6 xl:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Failed & retrying automations</CardTitle></CardHeader>
            <CardContent>
              {data?.failures.length === 0 ? <Badge variant="success">Nothing failing</Badge> : (
                <ul className="space-y-2 text-sm">
                  {data?.failures.map((f) => (
                    <li key={f.id} className="rounded-lg border p-2.5">
                      <div className="flex items-center justify-between gap-2"><b>{WORKFLOW_LABEL[f.workflow] ?? f.workflow}</b><StatusBadge kind="automation" status={f.status} /></div>
                      <p className="mt-1 text-xs text-muted-foreground">{f.error_message ?? "—"} · attempt {f.attempts}/5 · {timeAgo(f.updated_at)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Email delivery failures</CardTitle></CardHeader>
            <CardContent>
              {data?.emailFailures.length === 0 ? <Badge variant="success">No delivery failures</Badge> : (
                <ul className="space-y-2 text-sm">
                  {data?.emailFailures.map((e) => (
                    <li key={e.id} className="rounded-lg border p-2.5">
                      <div className="flex items-center justify-between gap-2"><b>{e.template.replace(/_/g, " ")}</b><StatusBadge kind="email" status={e.status} /></div>
                      <p className="mt-1 text-xs text-muted-foreground">{e.error_message ?? "—"} · {timeAgo(e.created_at)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
