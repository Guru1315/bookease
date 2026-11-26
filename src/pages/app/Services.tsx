import { Clock, Loader2, Pencil, Plus, Sparkles, Wrench } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageHeader, TableSkeleton } from "@/components/layout/Page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Switch } from "@/components/ui/misc";
import { q, useQuery } from "@/hooks/use-query";
import { useAuth } from "@/lib/auth";
import { useCurrentBusiness } from "@/lib/business";
import { friendlyError } from "@/lib/errors";
import { fromMinor, money, toMinor } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { Service } from "@/lib/types";

function ServiceDialog({ open, onOpenChange, service, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; service: Service | null; onSaved: () => void }) {
  const { business } = useCurrentBusiness();
  const [name, setName] = useState(service?.name ?? "");
  const [desc, setDesc] = useState(service?.description ?? "");
  const [duration, setDuration] = useState(String(service?.duration_minutes ?? 30));
  const [price, setPrice] = useState(service ? fromMinor(service.price_minor) : "");
  const [busy, setBusy] = useState(false);
  const priceMinor = toMinor(price);
  const dur = Number(duration);
  const valid = name.trim().length > 0 && priceMinor !== null && Number.isInteger(dur) && dur >= 5 && dur <= 720;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    try {
      const row = { name: name.trim(), description: desc.trim() || null, duration_minutes: dur, price_minor: priceMinor! };
      if (service) await q(supabase.from("services").update(row).eq("id", service.id));
      else await q(supabase.from("services").insert({ ...row, business_id: business.id }));
      toast.success(service ? "Service updated" : "Service added");
      onSaved(); onOpenChange(false);
    } catch (err) { toast.error(friendlyError(err)); } finally { setBusy(false); }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={save} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{service ? "Edit service" : "New service"}</DialogTitle>
            <DialogDescription>Price changes apply to new bookings. Existing bookings keep their original price.</DialogDescription>
          </DialogHeader>
          <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Haircut & styling" maxLength={100} required /></Field>
          <Field label="Description"><Textarea value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="What's included" maxLength={500} /></Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Duration (minutes)"><Input type="number" min={5} max={720} step={5} value={duration} onChange={(e) => setDuration(e.target.value)} /></Field>
            <Field label={`Price (${business.currency})`} hint={price && priceMinor === null ? "Enter a valid amount, e.g. 499.00" : undefined}>
              <Input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="499.00" aria-invalid={!!price && priceMinor === null} />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={!valid || busy}>{busy && <Loader2 className="animate-spin" />} Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const TEMPLATES = [
  { name: "Haircut", duration_minutes: 30, price_minor: 40000 },
  { name: "Hair spa", duration_minutes: 60, price_minor: 120000 },
  { name: "Tutoring session (1 hr)", duration_minutes: 60, price_minor: 80000 },
  { name: "Device diagnosis", duration_minutes: 45, price_minor: 50000 },
];

export default function Services() {
  const { business, isOwner } = useCurrentBusiness();
  const { profile } = useAuth();
  const canAdd = !!profile?.is_approver;
  const [params] = useSearchParams();
  const [editing, setEditing] = useState<Service | null>(null);
  const [open, setOpen] = useState(false);
  const { data, loading, error, reload } = useQuery(
    () => q(supabase.from("services").select("*").eq("business_id", business.id).order("is_active", { ascending: false }).order("name")) as Promise<Service[]>,
    [business.id],
  );

  async function toggle(s: Service) {
    try {
      await q(supabase.from("services").update({ is_active: !s.is_active }).eq("id", s.id));
      reload();
    } catch (e) { toast.error(friendlyError(e)); }
  }
  async function addTemplate(t: typeof TEMPLATES[number]) {
    try { await q(supabase.from("services").insert({ ...t, business_id: business.id })); toast.success(`${t.name} added`); reload(); }
    catch (e) { toast.error(friendlyError(e)); }
  }

  return (
    <div>
      <PageHeader title="Services" description="What customers can book, how long it takes and what it costs."
        actions={canAdd && <Button onClick={() => { setEditing(null); setOpen(true); }}><Plus /> Add service</Button>} />
      {!canAdd && (
        <Card className="mb-6 flex gap-3 border-amber-200 bg-amber-50/70 p-4 text-sm text-amber-900">
          <Sparkles className="mt-0.5 size-4 shrink-0" />
          <p>New services are added by the platform approver. {isOwner ? "You can still edit prices and switch your existing services on or off." : ""}</p>
        </Card>
      )}
      {params.get("welcome") && (
        <Card className="mb-6 flex flex-col gap-3 border-clay-200 bg-gradient-to-r from-clay-50 to-teal-50 p-5 md:flex-row md:items-center">
          <Sparkles className="size-6 shrink-0 text-clay-600" />
          <div className="flex-1"><p className="font-semibold">Welcome to LocalBiz Cloud!</p>
            <p className="text-sm text-muted-foreground">The platform approver will add your services. Then share <b>/b/{business.slug}</b> so customers can book online.</p></div>
        </Card>
      )}
      <Card>
        {loading ? <TableSkeleton /> : error ? <div className="p-4"><ErrorState message={error} onRetry={reload} /></div>
          : data!.length === 0 ? (
            <div className="p-4">
              <EmptyState icon={Wrench} title="No services yet" text={canAdd ? "Add the first service, or start from a template." : "The platform approver hasn't added any services for this business yet."}
                action={canAdd && (
                  <div className="flex flex-wrap justify-center gap-2">
                    {TEMPLATES.map((t) => <Button key={t.name} variant="outline" size="sm" onClick={() => addTemplate(t)}><Plus /> {t.name}</Button>)}
                  </div>
                )} />
            </div>
          ) : (
            <ul className="divide-y">
              {data!.map((s) => (
                <li key={s.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{s.name}</span>
                      {!s.is_active && <Badge variant="muted">Disabled</Badge>}
                    </div>
                    {s.description && <p className="mt-0.5 line-clamp-1 text-sm text-muted-foreground">{s.description}</p>}
                  </div>
                  <div className="flex items-center gap-5 text-sm">
                    <span className="flex items-center gap-1.5 text-muted-foreground"><Clock className="size-4" />{s.duration_minutes} min</span>
                    <span className="w-24 text-right font-display font-semibold">{money(s.price_minor, business.currency)}</span>
                    {isOwner && (
                      <>
                        <Switch checked={s.is_active} onCheckedChange={() => toggle(s)} aria-label={s.is_active ? "Disable service" : "Enable service"} />
                        <Button variant="ghost" size="icon" onClick={() => { setEditing(s); setOpen(true); }} aria-label="Edit"><Pencil /></Button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
      </Card>
      {open && <ServiceDialog key={editing?.id ?? "new"} open={open} onOpenChange={setOpen} service={editing} onSaved={reload} />}
    </div>
  );
}
