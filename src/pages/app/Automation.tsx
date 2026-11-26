import { Activity, Info, Mail, RefreshCw } from "lucide-react";
import { useState } from "react";
import { EmptyState, ErrorState, PageHeader, StatusBadge, TableSkeleton } from "@/components/layout/Page";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR, Tabs, TabsContent, TabsList, TabsTrigger, Tooltip } from "@/components/ui/misc";
import { q, useQuery } from "@/hooks/use-query";
import { useCurrentBusiness } from "@/lib/business";
import { EMAIL_STATUS, fmtDateTime, timeAgo, WORKFLOW_LABEL } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { AutomationLog, EmailLog } from "@/lib/types";

export default function Automation() {
  const { business } = useCurrentBusiness();
  const [wf, setWf] = useState("all");
  const logs = useQuery(async () => {
    let query = supabase.from("automation_logs").select("*").eq("business_id", business.id).order("created_at", { ascending: false }).limit(200);
    if (wf !== "all") query = query.eq("workflow", wf);
    return (await q(query)) as AutomationLog[];
  }, [business.id, wf]);
  const emails = useQuery(
    () => q(supabase.from("email_delivery_logs").select("*").eq("business_id", business.id).order("created_at", { ascending: false }).limit(200)) as Promise<EmailLog[]>,
    [business.id],
  );

  return (
    <div>
      <PageHeader title="Automation & email" description="Every background run and every email attempt, as recorded by the Edge Functions."
        actions={<Button variant="outline" onClick={() => { logs.reload(); emails.reload(); }}><RefreshCw /> Refresh</Button>} />
      <Card className="mb-6 flex gap-3 border-teal-200 bg-teal-50/60 p-4 text-sm">
        <Info className="mt-0.5 size-4 shrink-0 text-teal-700" />
        <p><b>Accepted</b> means Resend accepted the email for delivery; it does not prove the customer received it. <b>Delivered</b>, <b>Bounced</b> and <b>Complaint</b> come from Resend's signed webhooks. Failed sends retry with exponential backoff (up to 5 attempts) before the administrator is alerted.</p>
      </Card>
      <Tabs defaultValue="runs">
        <TabsList>
          <TabsTrigger value="runs"><Activity className="size-4" /> Automation runs</TabsTrigger>
          <TabsTrigger value="emails"><Mail className="size-4" /> Email delivery</TabsTrigger>
        </TabsList>
        <TabsContent value="runs">
          <Card>
            <div className="border-b p-3">
              <NativeSelect value={wf} onChange={(e) => setWf(e.target.value)} className="w-64" aria-label="Filter workflow">
                <option value="all">All workflows</option>
                {Object.entries(WORKFLOW_LABEL).filter(([k]) => k !== "workflow_error").map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </NativeSelect>
            </div>
            {logs.loading ? <TableSkeleton /> : logs.error ? <div className="p-4"><ErrorState message={logs.error} onRetry={logs.reload} /></div>
              : logs.data!.length === 0 ? <div className="p-4"><EmptyState icon={Activity} title="No runs yet" text="Book an appointment to trigger the first confirmation email." /></div>
              : (
                <Table>
                  <THead><TR><TH>When</TH><TH>Workflow</TH><TH>Event</TH><TH>Status</TH><TH>Attempts</TH><TH>Duration</TH><TH>Detail</TH></TR></THead>
                  <TBody>
                    {logs.data!.map((l) => (
                      <TR key={l.id}>
                        <TD className="whitespace-nowrap" title={fmtDateTime(l.created_at, business.timezone)}>{timeAgo(l.created_at)}</TD>
                        <TD className="font-medium">{WORKFLOW_LABEL[l.workflow] ?? l.workflow}</TD>
                        <TD><code className="rounded bg-muted px-1.5 py-0.5 text-xs">{l.event_type}</code></TD>
                        <TD><StatusBadge kind="automation" status={l.status} /></TD>
                        <TD>{l.attempts}/5</TD>
                        <TD className="text-muted-foreground">{l.duration_ms != null ? `${l.duration_ms} ms` : "—"}</TD>
                        <TD className="max-w-xs truncate text-xs text-muted-foreground" title={l.error_message ?? ""}>
                          {l.error_message ?? (l.status === "retrying" && l.next_attempt_at ? `Next try ${timeAgo(l.next_attempt_at)}` : l.execution_id ? `exec ${l.execution_id.slice(0, 8)}` : "—")}
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
          </Card>
        </TabsContent>
        <TabsContent value="emails">
          <Card>
            {emails.loading ? <TableSkeleton /> : emails.error ? <div className="p-4"><ErrorState message={emails.error} onRetry={emails.reload} /></div>
              : emails.data!.length === 0 ? <div className="p-4"><EmptyState icon={Mail} title="No emails sent yet" /></div>
              : (
                <Table>
                  <THead><TR><TH>When</TH><TH>Template</TH><TH>Recipient</TH><TH>Subject</TH><TH>Status</TH><TH>Provider id</TH></TR></THead>
                  <TBody>
                    {emails.data!.map((e) => (
                      <TR key={e.id}>
                        <TD className="whitespace-nowrap">{timeAgo(e.created_at)}</TD>
                        <TD className="text-xs">{e.template.replace(/_/g, " ")}</TD>
                        <TD className="max-w-40 truncate">{e.recipient}</TD>
                        <TD className="max-w-64 truncate text-muted-foreground" title={e.subject}>{e.subject}</TD>
                        <TD>
                          <Tooltip content={e.error_message ?? EMAIL_STATUS[e.status]?.hint ?? e.status}>
                            <span><StatusBadge kind="email" status={e.status} /></span>
                          </Tooltip>
                        </TD>
                        <TD className="font-mono text-xs text-muted-foreground">{e.provider_message_id?.slice(0, 13) ?? "—"}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
