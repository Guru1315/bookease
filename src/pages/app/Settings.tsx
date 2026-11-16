import { Bell, Building2, Clock, Loader2, Save } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ErrorState, PageHeader, TableSkeleton } from "@/components/layout/Page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field, Label } from "@/components/ui/label";
import { Switch, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/misc";
import { q, useQuery } from "@/hooks/use-query";
import { useCurrentBusiness } from "@/lib/business";
import { friendlyError } from "@/lib/errors";
import { CURRENCIES, DAYS, TIMEZONES } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { Business, BusinessHour, NotificationPrefs } from "@/lib/types";

function ProfileTab() {
  const { business, refresh } = useCurrentBusiness();
  const [f, setF] = useState<Business>(business);
  const [busy, setBusy] = useState(false);
  useEffect(() => setF(business), [business]);
  const set = (k: keyof Business, v: unknown) => setF({ ...f, [k]: v });
  async function save() {
    setBusy(true);
    try {
      const { name, slug, description, contact_email, phone, address, timezone, currency, tax_rate_bps, min_notice_hours, cancellation_window_hours, invoice_prefix } = f;
      await q(supabase.from("businesses").update({ name, slug, description, contact_email, phone, address, timezone, currency, tax_rate_bps, min_notice_hours, cancellation_window_hours, invoice_prefix }).eq("id", business.id));
      await refresh(); toast.success("Business profile saved");
    } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(false); }
  }
  return (
    <Card>
      <CardHeader><CardTitle>Business profile</CardTitle><CardDescription>Shown on your booking page, emails and invoices.</CardDescription></CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2">
        <Field label="Name"><Input value={f.name} onChange={(e) => set("name", e.target.value)} maxLength={100} /></Field>
        <Field label="Booking link slug" hint={`/b/${f.slug}`}><Input value={f.slug} onChange={(e) => set("slug", e.target.value.toLowerCase())} maxLength={50} /></Field>
        <Field label="Description" className="md:col-span-2"><Textarea value={f.description ?? ""} onChange={(e) => set("description", e.target.value)} maxLength={500} /></Field>
        <Field label="Contact email (reply-to on emails)"><Input type="email" value={f.contact_email ?? ""} onChange={(e) => set("contact_email", e.target.value)} /></Field>
        <Field label="Phone"><Input value={f.phone ?? ""} onChange={(e) => set("phone", e.target.value)} /></Field>
        <Field label="Address" className="md:col-span-2"><Input value={f.address ?? ""} onChange={(e) => set("address", e.target.value)} maxLength={200} /></Field>
        <Field label="Timezone"><NativeSelect value={f.timezone} onChange={(e) => set("timezone", e.target.value)}>{[...new Set([f.timezone, ...TIMEZONES])].map((t) => <option key={t}>{t}</option>)}</NativeSelect></Field>
        <Field label="Currency"><NativeSelect value={f.currency} onChange={(e) => set("currency", e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</NativeSelect></Field>
        <Field label="Tax rate (%)" hint="Applied to new invoices, e.g. 18 for GST"><Input type="number" min={0} max={100} step={0.01} value={f.tax_rate_bps / 100} onChange={(e) => set("tax_rate_bps", Math.round(Number(e.target.value) * 100))} /></Field>
        <Field label="Invoice prefix" hint="2–8 uppercase letters/digits"><Input value={f.invoice_prefix} onChange={(e) => set("invoice_prefix", e.target.value.toUpperCase())} maxLength={8} /></Field>
        <Field label="Minimum booking notice (hours)"><Input type="number" min={0} max={720} value={f.min_notice_hours} onChange={(e) => set("min_notice_hours", Number(e.target.value))} /></Field>
        <Field label="Customer cancellation window (hours)"><Input type="number" min={0} max={720} value={f.cancellation_window_hours} onChange={(e) => set("cancellation_window_hours", Number(e.target.value))} /></Field>
        <div className="md:col-span-2"><Button onClick={save} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Save />} Save profile</Button></div>
      </CardContent>
    </Card>
  );
}

function HoursTab() {
  const { business } = useCurrentBusiness();
  const { data, loading, error, reload, setData } = useQuery(
    () => q(supabase.from("business_hours").select("*").eq("business_id", business.id).order("day_of_week")) as Promise<BusinessHour[]>, [business.id]);
  const [busy, setBusy] = useState(false);
  if (loading) return <Card><TableSkeleton rows={7} /></Card>;
  if (error || !data) return <ErrorState message={error ?? "Error"} onRetry={reload} />;
  const upd = (i: number, patch: Partial<BusinessHour>) => setData(data.map((h, k) => (k === i ? { ...h, ...patch } : h)));
  async function save() {
    const bad = data!.some((h) => !h.is_closed && (!h.open_time || !h.close_time || h.close_time <= h.open_time));
    if (bad) { toast.error("Closing time must be after opening time"); return; }
    setBusy(true);
    try {
      for (const h of data!) {
        await q(supabase.from("business_hours").update({ is_closed: h.is_closed, open_time: h.is_closed ? null : h.open_time, close_time: h.is_closed ? null : h.close_time }).eq("id", h.id));
      }
      toast.success("Business hours saved");
    } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(false); }
  }
  return (
    <Card>
      <CardHeader><CardTitle>Business hours</CardTitle><CardDescription>Local time ({business.timezone}). Staff can only be booked inside these hours.</CardDescription></CardHeader>
      <CardContent className="space-y-3">
        {data.map((h, i) => (
          <div key={h.id} className="flex flex-wrap items-center gap-3">
            <span className="w-28 text-sm font-medium">{DAYS[h.day_of_week]}</span>
            <Switch checked={!h.is_closed} onCheckedChange={(v) => upd(i, { is_closed: !v, open_time: h.open_time ?? "09:00", close_time: h.close_time ?? "18:00" })} aria-label={`${DAYS[h.day_of_week]} open`} />
            {h.is_closed ? <span className="text-sm text-muted-foreground">Closed</span> : (
              <>
                <Input type="time" className="w-32" value={h.open_time?.slice(0, 5) ?? ""} onChange={(e) => upd(i, { open_time: e.target.value })} aria-label="Opens" />
                <span className="text-muted-foreground">to</span>
                <Input type="time" className="w-32" value={h.close_time?.slice(0, 5) ?? ""} onChange={(e) => upd(i, { close_time: e.target.value })} aria-label="Closes" />
              </>
            )}
          </div>
        ))}
        <Button onClick={save} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Save />} Save hours</Button>
      </CardContent>
    </Card>
  );
}

function NotificationsTab() {
  const { business } = useCurrentBusiness();
  const { data, loading, error, reload, setData } = useQuery(
    () => q(supabase.from("notification_preferences").select("*").eq("business_id", business.id).single()) as Promise<NotificationPrefs>, [business.id]);
  const [busy, setBusy] = useState(false);
  if (loading) return <Card><TableSkeleton rows={6} /></Card>;
  if (error || !data) return <ErrorState message={error ?? "Error"} onRetry={reload} />;
  const set = (patch: Partial<NotificationPrefs>) => setData({ ...data, ...patch });
  async function save() {
    setBusy(true);
    try {
      const { business_id: _b, ...rest } = data!;
      void _b;
      await q(supabase.from("notification_preferences").update({ ...rest, daily_report_time: data!.daily_report_time.slice(0, 5) }).eq("business_id", business.id));
      toast.success("Notification settings saved");
    } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(false); }
  }
  const Row = ({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) => (
    <div className="flex items-start justify-between gap-4 border-b py-3 last:border-0">
      <div><Label>{label}</Label><p className="mt-1 text-xs text-muted-foreground">{hint}</p></div>
      <Switch checked={checked} onCheckedChange={onChange} />
    </div>
  );
  const toggleHour = (h: number) => set({ reminder_hours: data.reminder_hours.includes(h) ? data.reminder_hours.filter((x) => x !== h) : [...data.reminder_hours, h].sort((a, b) => b - a) });
  return (
    <Card>
      <CardHeader><CardTitle>Email notifications</CardTitle><CardDescription>Real emails sent through Resend by Supabase Edge Functions.</CardDescription></CardHeader>
      <CardContent>
        <Row label="Booking confirmations, cancellations & reschedules" hint="Sent immediately when an appointment is created or changes." checked={data.send_confirmations} onChange={(v) => set({ send_confirmations: v })} />
        <Row label="Appointment reminders" hint="Checked every 15 minutes by Supabase Cron." checked={data.send_reminders} onChange={(v) => set({ send_reminders: v })} />
        {data.send_reminders && (
          <div className="flex gap-2 pb-3">{[48, 24, 3, 1].map((h) => (
            <Button key={h} size="sm" variant={data.reminder_hours.includes(h) ? "default" : "outline"} onClick={() => toggleHour(h)}>{h}h before</Button>
          ))}</div>
        )}
        <Row label="Invoice emails" hint="Automatically email a PDF invoice when an appointment is completed." checked={data.send_invoices} onChange={(v) => set({ send_invoices: v })} />
        <Row label="Overdue payment follow-ups" hint="Daily check, sent between 9am and 3pm your time. Pro plan feature." checked={data.overdue_followups} onChange={(v) => set({ overdue_followups: v })} />
        {data.overdue_followups && (
          <div className="grid max-w-md grid-cols-2 gap-3 pb-3">
            <Field label="Every (days)"><Input type="number" min={1} max={30} value={data.overdue_interval_days} onChange={(e) => set({ overdue_interval_days: Number(e.target.value) })} /></Field>
            <Field label="Max reminders"><Input type="number" min={0} max={10} value={data.overdue_max_reminders} onChange={(e) => set({ overdue_max_reminders: Number(e.target.value) })} /></Field>
          </div>
        )}
        <Row label="Daily business report" hint="A summary email to owners at your chosen local time." checked={data.daily_report} onChange={(v) => set({ daily_report: v })} />
        {data.daily_report && (
          <div className="max-w-48 pb-3"><Field label={`Send at (${business.timezone})`}><Input type="time" value={data.daily_report_time.slice(0, 5)} onChange={(e) => set({ daily_report_time: e.target.value })} /></Field></div>
        )}
        <Button className="mt-3" onClick={save} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Save />} Save notifications</Button>
      </CardContent>
    </Card>
  );
}

export default function Settings() {
  return (
    <div>
      <PageHeader title="Settings" description="Business profile, opening hours and notification preferences." />
      <Tabs defaultValue="profile">
        <TabsList>
          <TabsTrigger value="profile"><Building2 className="size-4" /> Profile</TabsTrigger>
          <TabsTrigger value="hours"><Clock className="size-4" /> Hours</TabsTrigger>
          <TabsTrigger value="notifications"><Bell className="size-4" /> Notifications</TabsTrigger>
        </TabsList>
        <TabsContent value="profile"><ProfileTab /></TabsContent>
        <TabsContent value="hours"><HoursTab /></TabsContent>
        <TabsContent value="notifications"><NotificationsTab /></TabsContent>
      </Tabs>
    </div>
  );
}
