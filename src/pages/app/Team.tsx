import { CalendarRange, Crown, Loader2, MailPlus, UserMinus, UserPlus, Users, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState, PageHeader, TableSkeleton } from "@/components/layout/Page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field, Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/misc";
import { q, useQuery } from "@/hooks/use-query";
import { useCurrentBusiness } from "@/lib/business";
import { friendlyError } from "@/lib/errors";
import { DAYS, timeAgo } from "@/lib/format";
import { supabase } from "@/lib/supabase";

interface Member { id: string; user_id: string; role: string; display_name: string | null; email: string | null; is_active: boolean; can_view_billing: boolean; can_record_payments: boolean }
interface Invite { id: string; email: string; display_name: string | null; status: string; created_at: string; can_view_billing: boolean; can_record_payments: boolean }
interface Avail { day_of_week: number; start_time: string; end_time: string }

function AvailabilityDialog({ member, onClose }: { member: Member; onClose: () => void }) {
  const { business } = useCurrentBusiness();
  const [rows, setRows] = useState<Record<number, { on: boolean; start: string; end: string }> | null>(null);
  const [busy, setBusy] = useState(false);
  useQuery(async () => {
    const data = (await q(supabase.from("staff_availability").select("day_of_week, start_time, end_time").eq("member_id", member.id))) as Avail[];
    const r: Record<number, { on: boolean; start: string; end: string }> = {};
    for (let d = 0; d < 7; d++) {
      const a = data.find((x) => x.day_of_week === d);
      r[d] = a ? { on: true, start: a.start_time.slice(0, 5), end: a.end_time.slice(0, 5) } : { on: data.length === 0 && d !== 0, start: "09:00", end: "18:00" };
    }
    setRows(r);
    return data;
  }, [member.id]);

  async function save() {
    if (!rows) return;
    const bad = Object.values(rows).some((r) => r.on && r.end <= r.start);
    if (bad) { toast.error("End time must be after start time"); return; }
    setBusy(true);
    try {
      await q(supabase.from("staff_availability").delete().eq("member_id", member.id));
      const ins = Object.entries(rows).filter(([, r]) => r.on).map(([d, r]) => ({ business_id: business.id, member_id: member.id, day_of_week: Number(d), start_time: r.start, end_time: r.end }));
      if (ins.length) await q(supabase.from("staff_availability").insert(ins));
      toast.success("Availability saved"); onClose();
    } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(false); }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Weekly availability · {member.display_name}</DialogTitle>
          <DialogDescription>Bookable times are the overlap of these hours and your business hours ({business.timezone}).</DialogDescription>
        </DialogHeader>
        {!rows ? <TableSkeleton rows={7} cols={3} /> : (
          <div className="space-y-2">
            {DAYS.map((d, i) => (
              <div key={d} className="flex items-center gap-3">
                <Switch checked={rows[i].on} onCheckedChange={(v) => setRows({ ...rows, [i]: { ...rows[i], on: v } })} aria-label={`${d} available`} />
                <span className="w-24 text-sm font-medium">{d}</span>
                <Input type="time" className="w-32" value={rows[i].start} disabled={!rows[i].on} onChange={(e) => setRows({ ...rows, [i]: { ...rows[i], start: e.target.value } })} aria-label={`${d} start`} />
                <span className="text-muted-foreground">to</span>
                <Input type="time" className="w-32" value={rows[i].end} disabled={!rows[i].on} onChange={(e) => setRows({ ...rows, [i]: { ...rows[i], end: e.target.value } })} aria-label={`${d} end`} />
              </div>
            ))}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={busy || !rows}>{busy && <Loader2 className="animate-spin" />} Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function Team() {
  const { business } = useCurrentBusiness();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [billing, setBilling] = useState(false);
  const [pay, setPay] = useState(false);
  const [busy, setBusy] = useState(false);
  const [avail, setAvail] = useState<Member | null>(null);
  const { data, loading, error, reload } = useQuery(async () => ({
    members: (await q(supabase.from("business_members").select("*").eq("business_id", business.id).order("role").order("created_at"))) as Member[],
    invites: (await q(supabase.from("staff_invitations").select("*").eq("business_id", business.id).eq("status", "pending").order("created_at", { ascending: false }))) as Invite[],
  }), [business.id]);

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await q(supabase.rpc("invite_staff", { p_business_id: business.id, p_email: email, p_display_name: name || null, p_can_view_billing: billing, p_can_record_payments: pay }));
      toast.success("Invitation created. They join automatically when they sign in with this Google email.");
      setEmail(""); setName(""); setBilling(false); setPay(false); reload();
    } catch (err) { toast.error(friendlyError(err)); } finally { setBusy(false); }
  }
  async function update(m: Member, patch: Partial<Member>) {
    try { await q(supabase.from("business_members").update(patch).eq("id", m.id)); reload(); }
    catch (e) { toast.error(friendlyError(e)); }
  }

  return (
    <div>
      <PageHeader title="Team" description="Invite staff, control what they can see, and set when they can be booked." />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader><CardTitle>Members</CardTitle><CardDescription>Permissions are enforced by database policies, not just hidden in the UI.</CardDescription></CardHeader>
          <CardContent className="p-0">
            {loading ? <TableSkeleton /> : error ? <div className="p-4"><ErrorState message={error} onRetry={reload} /></div> : (
              <ul className="divide-y">
                {data!.members.map((m) => (
                  <li key={m.id} className={`flex flex-col gap-3 p-4 lg:flex-row lg:items-center ${m.is_active ? "" : "opacity-60"}`}>
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-indigo-500 to-cyan-500 font-bold text-white">{(m.display_name ?? "?").slice(0, 1)}</span>
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 font-medium">{m.display_name}{m.role === "owner" ? <Badge variant="violet"><Crown /> Owner</Badge> : <Badge variant="muted">Staff</Badge>}{!m.is_active && <Badge variant="danger">Deactivated</Badge>}</p>
                        <p className="truncate text-sm text-muted-foreground">{m.email}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-sm">
                      {m.role === "staff" && (
                        <>
                          <label className="flex items-center gap-2"><Switch checked={m.can_view_billing} onCheckedChange={(v) => update(m, { can_view_billing: v })} /> Billing</label>
                          <label className="flex items-center gap-2"><Switch checked={m.can_record_payments} onCheckedChange={(v) => update(m, { can_record_payments: v })} /> Payments</label>
                        </>
                      )}
                      <Button size="sm" variant="outline" onClick={() => setAvail(m)}><CalendarRange /> Hours</Button>
                      {m.role === "staff" && (
                        <Button size="sm" variant="ghost" onClick={() => update(m, { is_active: !m.is_active })}>
                          {m.is_active ? <><UserMinus /> Deactivate</> : <><UserPlus /> Reactivate</>}
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><MailPlus className="size-4" /> Invite staff</CardTitle>
              <CardDescription>They sign in with Google using this email and are added automatically.</CardDescription></CardHeader>
            <CardContent>
              <form onSubmit={invite} className="grid gap-3">
                <Field label="Email"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="stylist@gmail.com" /></Field>
                <Field label="Display name"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Priya" /></Field>
                <div className="flex items-center justify-between"><Label>Can view billing</Label><Switch checked={billing} onCheckedChange={setBilling} /></div>
                <div className="flex items-center justify-between"><Label>Can record payments</Label><Switch checked={pay} onCheckedChange={setPay} /></div>
                <Button type="submit" disabled={busy || !email}>{busy && <Loader2 className="animate-spin" />} Send invitation</Button>
              </form>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Pending invitations</CardTitle></CardHeader>
            <CardContent>
              {!data || data.invites.length === 0 ? <EmptyState icon={Users} title="None pending" /> : (
                <ul className="space-y-2">
                  {data.invites.map((i) => (
                    <li key={i.id} className="flex items-center justify-between gap-2 rounded-lg border p-2.5 text-sm">
                      <div className="min-w-0"><p className="truncate font-medium">{i.email}</p><p className="text-xs text-muted-foreground">{timeAgo(i.created_at)}</p></div>
                      <Button size="icon" variant="ghost" aria-label="Revoke invitation" onClick={async () => {
                        try { await q(supabase.rpc("revoke_invitation", { p_invitation_id: i.id })); reload(); } catch (e) { toast.error(friendlyError(e)); }
                      }}><X /></Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
      {avail && <AvailabilityDialog member={avail} onClose={() => setAvail(null)} />}
    </div>
  );
}
