// Responsive, table-based HTML email templates (render well in Gmail, Outlook, Apple Mail).
// Every interpolated value is HTML-escaped.
import { fmtDate, fmtDateTime, fmtPlainDate, fmtTime, money } from "./core.ts";

export interface Email { subject: string; html: string; text: string }

export interface Brand {
  name: string; email?: string | null; phone?: string | null; address?: string | null; slug?: string | null;
}

export const esc = (v: unknown): string =>
  String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const ACCENT = "#4f46e5";

function layout(opts: { brand: Brand; preheader: string; badge: string; badgeColor?: string; title: string; body: string; cta?: { label: string; url: string } }): string {
  const { brand } = opts;
  const contact = [brand.phone, brand.email, brand.address].filter(Boolean).map(esc).join(" &nbsp;·&nbsp; ");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>${esc(opts.title)}</title>
<style>@media (max-width:600px){.container{width:100%!important}.px{padding-left:20px!important;padding-right:20px!important}.stack td{display:block!important;width:100%!important}}</style>
</head><body style="margin:0;padding:0;background:#eef1f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
<span style="display:none!important;visibility:hidden;opacity:0;height:0;width:0;overflow:hidden">${esc(opts.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef1f8"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px">
  <tr><td style="background:linear-gradient(135deg,#0f172a 0%,#312e81 55%,#4f46e5 100%);background-color:#312e81;border-radius:16px 16px 0 0;padding:28px 32px" class="px">
    <table role="presentation" width="100%"><tr>
      <td style="color:#fff;font-size:20px;font-weight:700;letter-spacing:-.2px">${esc(brand.name)}</td>
      <td align="right"><span style="display:inline-block;background:${opts.badgeColor ?? "rgba(255,255,255,.16)"};color:#fff;font-size:12px;font-weight:600;padding:6px 12px;border-radius:999px">${esc(opts.badge)}</span></td>
    </tr></table>
  </td></tr>
  <tr><td style="background:#ffffff;padding:32px" class="px">
    <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#0f172a">${esc(opts.title)}</h1>
    ${opts.body}
    ${opts.cta ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0 4px"><tr><td style="border-radius:10px;background:${ACCENT}">
      <a href="${esc(opts.cta.url)}" style="display:inline-block;padding:13px 24px;color:#fff;font-weight:600;font-size:15px;text-decoration:none;border-radius:10px">${esc(opts.cta.label)}</a>
    </td></tr></table>` : ""}
  </td></tr>
  <tr><td style="background:#f8fafc;border-top:1px solid #e2e8f0;border-radius:0 0 16px 16px;padding:20px 32px;font-size:12px;line-height:1.6;color:#64748b" class="px">
    <strong style="color:#334155">${esc(brand.name)}</strong>${contact ? `<br>${contact}` : ""}<br>
    Sent by LocalBiz Cloud on behalf of ${esc(brand.name)}. Replies go to the business.
  </td></tr>
</table></td></tr></table></body></html>`;
}

function rows(pairs: [string, string][]): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e2e8f0;border-radius:12px;border-collapse:separate;overflow:hidden">
${pairs.map(([k, v], i) => `<tr><td style="padding:12px 16px;font-size:13px;color:#64748b;width:38%;${i ? "border-top:1px solid #f1f5f9;" : ""}">${esc(k)}</td>
<td style="padding:12px 16px;font-size:14px;color:#0f172a;font-weight:600;${i ? "border-top:1px solid #f1f5f9;" : ""}">${esc(v)}</td></tr>`).join("")}
</table>`;
}
const p = (t: string) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155">${t}</p>`;
const textRows = (pairs: [string, string][]) => pairs.map(([k, v]) => `${k}: ${v}`).join("\n");
const footerText = (b: Brand) => `\n\n— ${b.name}${b.phone ? ` · ${b.phone}` : ""}${b.email ? ` · ${b.email}` : ""}\nSent by LocalBiz Cloud`;

// ---------------------------------------------------------------- Appointments
export interface ApptSnapshot {
  id: string; status: string; starts_at: string; ends_at: string; price_minor: number; cancel_reason?: string | null;
  service: string; duration_minutes: number; staff: string;
  customer: { name: string; email: string };
  business: Brand & { timezone: string; currency: string; cancellation_window_hours: number };
}

function apptPairs(a: ApptSnapshot): [string, string][] {
  const tz = a.business.timezone;
  return [
    ["Service", a.service],
    ["Date", fmtDate(a.starts_at, tz)],
    ["Time", `${fmtTime(a.starts_at, tz)} – ${fmtTime(a.ends_at, tz)} (${tz})`],
    ["Duration", `${a.duration_minutes} minutes`],
    ["With", a.staff],
    ["Price", money(a.price_minor, a.business.currency)],
    ...(a.business.address ? [["Location", a.business.address] as [string, string]] : []),
  ];
}

export function appointmentConfirmation(a: ApptSnapshot, appUrl: string): Email {
  const pairs = apptPairs(a);
  return {
    subject: `Confirmed: ${a.service} on ${fmtDate(a.starts_at, a.business.timezone)}`,
    html: layout({
      brand: a.business, badge: "Booking confirmed", badgeColor: "#059669", preheader: `See you ${fmtDateTime(a.starts_at, a.business.timezone)}`,
      title: `You're booked, ${a.customer.name.split(" ")[0]}!`,
      body: p(`Your appointment with <strong>${esc(a.business.name)}</strong> is confirmed. Here are the details:`) + rows(pairs) +
        p(`<br>Need to change plans? You can cancel or request a new time up to ${esc(a.business.cancellation_window_hours)} hours before your appointment.`),
      cta: { label: "Manage my booking", url: `${appUrl}/my` },
    }),
    text: `Hi ${a.customer.name},\n\nYour appointment with ${a.business.name} is confirmed.\n\n${textRows(pairs)}\n\nManage: ${appUrl}/my${footerText(a.business)}`,
  };
}

export function appointmentReminder(a: ApptSnapshot, hoursBefore: number, appUrl: string): Email {
  const when = hoursBefore <= 1 ? "in about 1 hour" : hoursBefore >= 24 ? "tomorrow" : `in about ${hoursBefore} hours`;
  const pairs = apptPairs(a);
  return {
    subject: `Reminder: ${a.service} ${when} at ${fmtTime(a.starts_at, a.business.timezone)}`,
    html: layout({
      brand: a.business, badge: "Reminder", badgeColor: "#d97706", preheader: `Your appointment is ${when}`,
      title: `See you ${when}`,
      body: p(`Hi ${esc(a.customer.name)}, this is a friendly reminder about your upcoming appointment.`) + rows(pairs),
      cta: { label: "View booking", url: `${appUrl}/my` },
    }),
    text: `Hi ${a.customer.name},\n\nReminder: your appointment is ${when}.\n\n${textRows(pairs)}\n\n${appUrl}/my${footerText(a.business)}`,
  };
}

export function appointmentCancellation(a: ApptSnapshot, appUrl: string): Email {
  const pairs: [string, string][] = [["Service", a.service], ["Was scheduled for", fmtDateTime(a.starts_at, a.business.timezone)],
    ...(a.cancel_reason ? [["Reason", a.cancel_reason] as [string, string]] : [])];
  const rebook = `${appUrl}/b/${a.business.slug}`;
  return {
    subject: `Cancelled: ${a.service} on ${fmtDate(a.starts_at, a.business.timezone)}`,
    html: layout({
      brand: a.business, badge: "Cancelled", badgeColor: "#dc2626", preheader: "Your appointment has been cancelled",
      title: "Your appointment was cancelled",
      body: p(`Hi ${esc(a.customer.name)}, the following appointment with ${esc(a.business.name)} has been cancelled.`) + rows(pairs) +
        p("<br>If this wasn't expected, just reply to this email. You can book a new time whenever suits you."),
      cta: { label: "Book again", url: rebook },
    }),
    text: `Hi ${a.customer.name},\n\nYour appointment was cancelled.\n\n${textRows(pairs)}\n\nBook again: ${rebook}${footerText(a.business)}`,
  };
}

export function appointmentRescheduled(a: ApptSnapshot, oldStartsAt: string | null, appUrl: string): Email {
  const pairs: [string, string][] = [
    ...(oldStartsAt ? [["Previous time", fmtDateTime(oldStartsAt, a.business.timezone)] as [string, string]] : []),
    ["New time", fmtDateTime(a.starts_at, a.business.timezone)], ...apptPairs(a).filter(([k]) => k !== "Date" && k !== "Time")];
  return {
    subject: `Rescheduled: ${a.service} is now ${fmtDateTime(a.starts_at, a.business.timezone)}`,
    html: layout({
      brand: a.business, badge: "Rescheduled", badgeColor: "#2563eb", preheader: `New time: ${fmtDateTime(a.starts_at, a.business.timezone)}`,
      title: "Your appointment has a new time",
      body: p(`Hi ${esc(a.customer.name)}, your appointment with ${esc(a.business.name)} has been moved.`) + rows(pairs),
      cta: { label: "View booking", url: `${appUrl}/my` },
    }),
    text: `Hi ${a.customer.name},\n\nYour appointment has been rescheduled.\n\n${textRows(pairs)}\n\n${appUrl}/my${footerText(a.business)}`,
  };
}

// ---------------------------------------------------------------- Invoices
export interface InvoiceDoc {
  id: string; number: string; status: string; issue_date: string | null; due_date: string | null; currency: string;
  tax_rate_bps: number; subtotal_minor: number; discount_minor: number; tax_minor: number; total_minor: number;
  paid_minor: number; balance_minor: number; notes: string | null;
  business: Brand & { id: string; timezone: string };
  customer: { id: string; name: string; email: string | null; phone: string | null };
  items: { description: string; quantity: number; unit_price_minor: number; discount_minor: number; line_total_minor: number }[];
  payments: { amount_minor: number; method: string; paid_at: string; reference: string | null }[];
}

function itemsTable(d: InvoiceDoc): string {
  const c = d.currency;
  const tr = (l: string, r: string, strong = false) =>
    `<tr><td style="padding:6px 0;font-size:14px;color:${strong ? "#0f172a" : "#64748b"};${strong ? "font-weight:700" : ""}">${esc(l)}</td>
<td align="right" style="padding:6px 0;font-size:14px;color:#0f172a;${strong ? "font-weight:700;font-size:16px" : ""}">${esc(r)}</td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:8px 0 16px">
<tr><th align="left" style="font-size:12px;color:#64748b;text-transform:uppercase;letter-spacing:.04em;padding:8px 0;border-bottom:2px solid #e2e8f0">Item</th>
<th align="center" style="font-size:12px;color:#64748b;text-transform:uppercase;padding:8px 0;border-bottom:2px solid #e2e8f0">Qty</th>
<th align="right" style="font-size:12px;color:#64748b;text-transform:uppercase;padding:8px 0;border-bottom:2px solid #e2e8f0">Amount</th></tr>
${d.items.map((it) => `<tr><td style="padding:10px 0;font-size:14px;border-bottom:1px solid #f1f5f9">${esc(it.description)}<br><span style="color:#94a3b8;font-size:12px">${esc(money(it.unit_price_minor, c))} each${it.discount_minor ? ` · −${esc(money(it.discount_minor, c))}` : ""}</span></td>
<td align="center" style="padding:10px 0;font-size:14px;border-bottom:1px solid #f1f5f9">${esc(it.quantity)}</td>
<td align="right" style="padding:10px 0;font-size:14px;border-bottom:1px solid #f1f5f9">${esc(money(it.line_total_minor, c))}</td></tr>`).join("")}
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${tr("Subtotal", money(d.subtotal_minor, c))}
${d.discount_minor ? tr("Discount", `−${money(d.discount_minor, c)}`) : ""}
${tr(`Tax (${(d.tax_rate_bps / 100).toFixed(2).replace(/\.00$/, "")}%)`, money(d.tax_minor, c))}
${tr("Total", money(d.total_minor, c), true)}
${d.paid_minor ? tr("Paid", `−${money(d.paid_minor, c)}`) : ""}
${tr("Balance due", money(d.balance_minor, c), true)}
</table>`;
}

export function invoiceDelivery(d: InvoiceDoc, downloadUrl: string | null): Email {
  const paid = d.balance_minor <= 0;
  return {
    subject: paid ? `Receipt ${d.number} from ${d.business.name}` : `Invoice ${d.number} from ${d.business.name} — ${money(d.balance_minor, d.currency)} due ${fmtPlainDate(d.due_date)}`,
    html: layout({
      brand: d.business, badge: paid ? "Paid" : `Invoice ${d.number}`, badgeColor: paid ? "#059669" : undefined,
      preheader: paid ? "Thank you for your payment" : `${money(d.balance_minor, d.currency)} due ${fmtPlainDate(d.due_date)}`,
      title: paid ? "Thank you — this invoice is paid" : `Your invoice from ${d.business.name}`,
      body: p(`Hi ${esc(d.customer.name)}, please find your invoice below. A PDF copy is attached${downloadUrl ? " and available from the secure link" : ""}.`) +
        rows([["Invoice number", d.number], ["Issue date", fmtPlainDate(d.issue_date)], ["Due date", fmtPlainDate(d.due_date)]]) +
        itemsTable(d) + (d.notes ? p(`<em>${esc(d.notes)}</em>`) : ""),
      cta: downloadUrl ? { label: "Download invoice (PDF)", url: downloadUrl } : undefined,
    }),
    text: `Hi ${d.customer.name},\n\nInvoice ${d.number}\nIssued: ${fmtPlainDate(d.issue_date)}\nDue: ${fmtPlainDate(d.due_date)}\n\n` +
      d.items.map((i) => `${i.description} x${i.quantity}: ${money(i.line_total_minor, d.currency)}`).join("\n") +
      `\n\nTotal: ${money(d.total_minor, d.currency)}\nBalance due: ${money(d.balance_minor, d.currency)}\n` +
      (downloadUrl ? `\nDownload: ${downloadUrl}\n` : "") + footerText(d.business),
  };
}

export function overdueReminder(d: InvoiceDoc, daysOverdue: number, reminderNumber: number, downloadUrl: string | null): Email {
  const pairs: [string, string][] = [["Invoice", d.number], ["Due date", fmtPlainDate(d.due_date)],
    ["Days overdue", String(daysOverdue)], ["Invoice total", money(d.total_minor, d.currency)],
    ["Already paid", money(d.paid_minor, d.currency)], ["Balance due", money(d.balance_minor, d.currency)]];
  return {
    subject: `Payment reminder: invoice ${d.number} is ${daysOverdue} day${daysOverdue === 1 ? "" : "s"} overdue`,
    html: layout({
      brand: d.business, badge: reminderNumber > 1 ? `Reminder #${reminderNumber}` : "Payment reminder", badgeColor: "#dc2626",
      preheader: `${money(d.balance_minor, d.currency)} is outstanding`,
      title: `${money(d.balance_minor, d.currency)} is past due`,
      body: p(`Hi ${esc(d.customer.name)}, our records show the invoice below hasn't been paid in full yet. If you've already paid, thank you — please ignore this message or reply with your payment reference.`) + rows(pairs),
      cta: downloadUrl ? { label: "View invoice", url: downloadUrl } : undefined,
    }),
    text: `Hi ${d.customer.name},\n\nInvoice ${d.number} is ${daysOverdue} days overdue.\n\n${textRows(pairs)}\n` +
      (downloadUrl ? `\nInvoice: ${downloadUrl}\n` : "") + footerText(d.business),
  };
}

// ---------------------------------------------------------------- Reports & alerts
export interface DailyMetrics {
  appointments: { scheduled: number; completed: number; cancelled: number; no_show: number; remaining: number };
  bookings_made: number; collected_minor: number; payments_count: number; invoiced_minor: number;
  outstanding_minor: number; outstanding_count: number; overdue_minor: number; overdue_count: number; tomorrow: number;
}

export function dailyReport(b: Brand & { timezone: string; currency: string }, reportDate: string, m: DailyMetrics, appUrl: string): Email {
  const c = b.currency;
  const tile = (label: string, value: string, color = "#0f172a") =>
    `<td width="33%" style="padding:6px"><div style="border:1px solid #e2e8f0;border-radius:12px;padding:14px">
<div style="font-size:12px;color:#64748b">${esc(label)}</div><div style="font-size:20px;font-weight:700;color:${color};margin-top:4px">${esc(value)}</div></div></td>`;
  const day = fmtPlainDate(reportDate);
  return {
    subject: `Daily report · ${b.name} · ${day}`,
    html: layout({
      brand: b, badge: "Daily report", preheader: `${m.appointments.completed} completed · ${money(m.collected_minor, c)} collected`,
      title: `Your day at a glance — ${day}`,
      body: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="stack">
<tr>${tile("Scheduled", String(m.appointments.scheduled))}${tile("Completed", String(m.appointments.completed), "#059669")}${tile("Cancelled", String(m.appointments.cancelled), "#dc2626")}</tr>
<tr>${tile("No-shows", String(m.appointments.no_show))}${tile("New bookings", String(m.bookings_made))}${tile("Tomorrow", String(m.tomorrow))}</tr>
<tr>${tile("Collected", money(m.collected_minor, c), "#059669")}${tile("Invoiced", money(m.invoiced_minor, c))}${tile("Payments", String(m.payments_count))}</tr>
<tr>${tile(`Outstanding (${m.outstanding_count})`, money(m.outstanding_minor, c), "#d97706")}${tile(`Overdue (${m.overdue_count})`, money(m.overdue_minor, c), "#dc2626")}<td></td></tr>
</table>` + p(`<br><span style="font-size:13px;color:#64748b">"Collected" counts payments actually recorded today. "Invoiced" is billed value and is not money received. Times use ${esc(b.timezone)}.</span>`),
      cta: { label: "Open dashboard", url: `${appUrl}/app` },
    }),
    text: `Daily report for ${b.name} — ${day}\n\nScheduled ${m.appointments.scheduled}, completed ${m.appointments.completed}, cancelled ${m.appointments.cancelled}, no-shows ${m.appointments.no_show}\n` +
      `New bookings ${m.bookings_made}; tomorrow ${m.tomorrow}\nCollected ${money(m.collected_minor, c)} (${m.payments_count} payments); invoiced ${money(m.invoiced_minor, c)}\n` +
      `Outstanding ${money(m.outstanding_minor, c)} (${m.outstanding_count}); overdue ${money(m.overdue_minor, c)} (${m.overdue_count})\n\n${appUrl}/app`,
  };
}

export interface AlertClaim {
  kind: string; source: string; execution_id: string; node: string; message: string; attempts: string | null;
  event_type: string; raised_at: string;
}

export function adminAlert(a: AlertClaim, appUrl: string): Email {
  const pairs: [string, string][] = [["Kind", a.kind], ["Source", a.source || "—"], ["Event", a.event_type],
    ["Step / workflow", a.node || "—"], ["Execution id", a.execution_id || "—"], ...(a.attempts ? [["Attempts", a.attempts] as [string, string]] : []),
    ["Raised at", new Date(a.raised_at).toISOString().replace("T", " ").slice(0, 19) + " UTC"], ["Error", a.message || "—"]];
  const brand: Brand = { name: "LocalBiz Cloud · Operations" };
  return {
    subject: `[LocalBiz alert] ${a.kind.replace(/_/g, " ")}: ${a.source || a.event_type}`,
    html: layout({
      brand, badge: "Action needed", badgeColor: "#dc2626", preheader: a.message?.slice(0, 90) ?? "Automation failure",
      title: "An automation needs attention",
      body: p("A background task failed. Details below have personal data and secrets removed.") + rows(pairs),
      cta: { label: "Open admin console", url: `${appUrl}/admin` },
    }),
    text: `LocalBiz Cloud alert\n\n${textRows(pairs)}\n\n${appUrl}/admin`,
  };
}
