import { AlertTriangle, Inbox, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/misc";
import { APPOINTMENT_STATUS, AUTOMATION_STATUS, EMAIL_STATUS, INVOICE_STATUS } from "@/lib/format";
import { cn } from "@/lib/utils";

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold tracking-tight md:text-[28px]">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, hint, icon: Icon, tone = "indigo", loading }: {
  label: string; value: ReactNode; hint?: ReactNode; icon: React.ComponentType<{ className?: string }>;
  tone?: "indigo" | "emerald" | "amber" | "rose" | "sky" | "violet"; loading?: boolean;
}) {
  const tones = {
    indigo: "from-indigo-500 to-violet-500 shadow-indigo-500/30", emerald: "from-emerald-500 to-teal-500 shadow-emerald-500/30",
    amber: "from-amber-500 to-orange-500 shadow-amber-500/30", rose: "from-rose-500 to-pink-500 shadow-rose-500/30",
    sky: "from-sky-500 to-cyan-500 shadow-sky-500/30", violet: "from-violet-500 to-fuchsia-500 shadow-violet-500/30",
  };
  return (
    <Card className="relative overflow-hidden p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{label}</p>
          {loading ? <Skeleton className="mt-2 h-8 w-24" /> : <p className="mt-1.5 truncate font-display text-2xl font-bold">{value}</p>}
          {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
        </div>
        <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow-lg", tones[tone])}>
          <Icon className="size-5" />
        </span>
      </div>
    </Card>
  );
}

export function EmptyState({ icon: Icon = Inbox, title, text, action }: { icon?: React.ComponentType<{ className?: string }>; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-14 text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-indigo-50 text-indigo-600"><Icon className="size-6" /></span>
      <h3 className="mt-4 font-semibold">{title}</h3>
      {text && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-3 rounded-xl border border-red-200 bg-red-50/60 px-6 py-10 text-center">
      <AlertTriangle className="size-6 text-red-500" />
      <p className="text-sm text-red-700">{message}</p>
      {onRetry && <Button size="sm" variant="outline" onClick={onRetry}><RefreshCw /> Try again</Button>}
    </div>
  );
}

export function TableSkeleton({ rows = 5, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div className="space-y-3 p-4">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex gap-4">
          {Array.from({ length: cols }).map((_, c) => <Skeleton key={c} className="h-5 flex-1" />)}
        </div>
      ))}
    </div>
  );
}

export function StatusBadge({ kind, status }: { kind: "appointment" | "invoice" | "automation" | "email"; status: string }) {
  const map = kind === "appointment" ? APPOINTMENT_STATUS : kind === "invoice" ? INVOICE_STATUS : kind === "automation" ? AUTOMATION_STATUS : EMAIL_STATUS;
  const s = map[status] ?? { label: status, variant: "muted" as const };
  return <Badge variant={s.variant} title={"hint" in s ? (s as { hint: string }).hint : undefined}>{s.label}</Badge>;
}
