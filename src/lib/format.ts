import type { BadgeVariant } from "@/components/ui/badge";

/** Money is stored as integer minor units (paise/cents). Never use floats for arithmetic. */
export function money(minor: number | null | undefined, currency = "INR"): string {
  const n = Number(minor ?? 0) / 100;
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 2 }).format(n);
  } catch {
    return `${currency} ${n.toFixed(2)}`;
  }
}

export function moneyCompact(minor: number | null | undefined, currency = "INR"): string {
  const n = Number(minor ?? 0) / 100;
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 }).format(n);
  } catch {
    return money(minor, currency);
  }
}

/** "1,234.50" -> 123450. Parses decimal strings exactly (no float rounding). Returns null when invalid. */
export function toMinor(input: string): number | null {
  const s = input.replace(/[,\s]/g, "").trim();
  if (!/^\d{1,11}(\.\d{0,2})?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  return Number(whole) * 100 + Number((frac + "00").slice(0, 2));
}
export const fromMinor = (minor: number) => (minor / 100).toFixed(2);

export function fmtDateTime(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: tz, dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
}
export function fmtDate(iso: string, tz: string, opts: Intl.DateTimeFormatOptions = { dateStyle: "medium" }) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: tz, ...opts }).format(new Date(iso));
}
export function fmtTime(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}
/** Plain calendar date (YYYY-MM-DD) with no timezone shift */
export function fmtPlainDate(d: string | null | undefined) {
  if (!d) return "—";
  const [y, m, day] = d.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, day)));
}
/** YYYY-MM-DD of an instant as seen in a timezone */
export function dateKey(d: Date, tz: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  return parts; // en-CA formats as YYYY-MM-DD
}
export function todayKey(tz: string) {
  return dateKey(new Date(), tz);
}
export function addDays(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}
export function weekdayOf(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
export function fmtDayKey(key: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) {
  const [y, m, d] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { ...opts, timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}
/** Minutes since local midnight in a timezone */
export function minutesOfDay(iso: string, tz: string): number {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
  const h = Number(p.find((x) => x.type === "hour")?.value ?? 0);
  const m = Number(p.find((x) => x.type === "minute")?.value ?? 0);
  return h * 60 + m;
}

export function timeAgo(iso: string): string {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  const abs = Math.abs(s);
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (abs < 60) return rtf.format(-s, "second");
  if (abs < 3600) return rtf.format(-Math.round(s / 60), "minute");
  if (abs < 86400) return rtf.format(-Math.round(s / 3600), "hour");
  return rtf.format(-Math.round(s / 86400), "day");
}

export const APPOINTMENT_STATUS: Record<string, { label: string; variant: BadgeVariant; dot: string }> = {
  pending: { label: "Awaiting approval", variant: "warning", dot: "bg-amber-500" },
  confirmed: { label: "Confirmed", variant: "info", dot: "bg-teal-500" },
  reschedule_requested: { label: "Reschedule requested", variant: "violet", dot: "bg-plum-500" },
  cancelled: { label: "Cancelled", variant: "danger", dot: "bg-red-500" },
  completed: { label: "Completed", variant: "success", dot: "bg-emerald-500" },
  no_show: { label: "No-show", variant: "muted", dot: "bg-stone-400" },
};

export const INVOICE_STATUS: Record<string, { label: string; variant: BadgeVariant }> = {
  draft: { label: "Draft", variant: "muted" },
  issued: { label: "Issued", variant: "info" },
  partially_paid: { label: "Partially paid", variant: "warning" },
  paid: { label: "Paid", variant: "success" },
  overdue: { label: "Overdue", variant: "danger" },
  cancelled: { label: "Cancelled", variant: "muted" },
};

export const AUTOMATION_STATUS: Record<string, { label: string; variant: BadgeVariant }> = {
  pending: { label: "Pending", variant: "warning" },
  retrying: { label: "Retrying", variant: "warning" },
  success: { label: "Success", variant: "success" },
  failed: { label: "Failed", variant: "danger" },
  skipped: { label: "Skipped", variant: "muted" },
};

export const EMAIL_STATUS: Record<string, { label: string; variant: BadgeVariant; hint: string }> = {
  queued: { label: "Queued", variant: "muted", hint: "Recorded, not yet handed to Resend" },
  accepted: { label: "Accepted", variant: "info", hint: "Resend accepted the message. This is not proof of delivery." },
  delivered: { label: "Delivered", variant: "success", hint: "The recipient's mail server accepted it (Resend webhook)" },
  delivery_delayed: { label: "Delayed", variant: "warning", hint: "Temporary delivery problem reported by Resend" },
  opened: { label: "Opened", variant: "success", hint: "Open tracking event received" },
  clicked: { label: "Clicked", variant: "success", hint: "Link click event received" },
  bounced: { label: "Bounced", variant: "danger", hint: "The recipient server rejected the message" },
  complained: { label: "Complaint", variant: "danger", hint: "The recipient marked it as spam" },
  failed: { label: "Failed", variant: "danger", hint: "Sending failed" },
};

export const WORKFLOW_LABEL: Record<string, string> = {
  appointment_confirmation: "Appointment confirmation",
  appointment_cancellation: "Cancellation email",
  appointment_rescheduled: "Reschedule email",
  appointment_reminder: "Appointment reminder",
  invoice_delivery: "Invoice generation & delivery",
  overdue_followup: "Overdue payment reminder",
  daily_report: "Daily business report",
  workflow_error: "Administrator alert",
};

export const TIMEZONES = [
  "Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Asia/Tokyo", "Asia/Colombo", "Asia/Dhaka", "Asia/Kathmandu",
  "Europe/London", "Europe/Berlin", "Europe/Paris", "America/New_York", "America/Chicago", "America/Denver",
  "America/Los_Angeles", "America/Toronto", "America/Sao_Paulo", "Australia/Sydney", "Pacific/Auckland", "Africa/Nairobi", "UTC",
];
export const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SGD", "AUD", "CAD", "LKR", "NPR"];
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function slugify(s: string) {
  return s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 50);
}

export function idemKey(prefix: string) {
  return `${prefix}-${crypto.randomUUID()}`;
}
