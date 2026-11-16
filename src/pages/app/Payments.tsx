import { CreditCard } from "lucide-react";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { EmptyState, ErrorState, PageHeader, TableSkeleton } from "@/components/layout/Page";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/misc";
import { q, useQuery } from "@/hooks/use-query";
import { useCurrentBusiness } from "@/lib/business";
import { fmtDateTime, money } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { Payment } from "@/lib/types";

export default function Payments() {
  const { business } = useCurrentBusiness();
  const { data, loading, error, reload } = useQuery(
    () => q(supabase.from("payments").select("*, invoices(id, invoice_number, customers(full_name))").eq("business_id", business.id).order("paid_at", { ascending: false }).limit(500)) as Promise<Payment[]>,
    [business.id],
  );
  const byMethod = useMemo(() => {
    const m: Record<string, number> = {};
    for (const p of data ?? []) if (!p.is_void) m[p.method] = (m[p.method] ?? 0) + p.amount_minor;
    return m;
  }, [data]);

  return (
    <div>
      <PageHeader title="Payments" description="Manual payment records. Online payment collection can be added later with a payment gateway." />
      {Object.keys(byMethod).length > 0 && (
        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {Object.entries(byMethod).map(([k, v]) => (
            <Card key={k} className="p-4"><p className="text-xs capitalize text-muted-foreground">{k.replace("_", " ")}</p><p className="font-display text-lg font-bold">{money(v, business.currency)}</p></Card>
          ))}
        </div>
      )}
      <Card>
        {loading ? <TableSkeleton /> : error ? <div className="p-4"><ErrorState message={error} onRetry={reload} /></div>
          : data!.length === 0 ? <div className="p-4"><EmptyState icon={CreditCard} title="No payments yet" text="Record payments from an invoice." /></div>
          : (
            <Table>
              <THead><TR><TH>Date</TH><TH>Invoice</TH><TH>Customer</TH><TH>Method</TH><TH>Reference</TH><TH className="text-right">Amount</TH></TR></THead>
              <TBody>
                {data!.map((p) => (
                  <TR key={p.id} className={p.is_void ? "opacity-50" : ""}>
                    <TD className="whitespace-nowrap">{fmtDateTime(p.paid_at, business.timezone)}</TD>
                    <TD><Link className="text-primary hover:underline" to={`/app/invoices/${p.invoice_id}`}>{p.invoices?.invoice_number}</Link></TD>
                    <TD>{p.invoices?.customers?.full_name}</TD>
                    <TD className="capitalize">{p.method.replace("_", " ")}</TD>
                    <TD className="text-muted-foreground">{p.reference ?? "—"}</TD>
                    <TD className="text-right font-medium">{p.is_void ? <Badge variant="muted">Void</Badge> : money(p.amount_minor, business.currency)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
      </Card>
    </div>
  );
}
