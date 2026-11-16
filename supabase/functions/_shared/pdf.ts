// Invoice PDF generation (pdf-lib: pure JS, works in the Deno edge runtime) + private storage.
import { PDFDocument, type PDFFont, type PDFPage, rgb, StandardFonts } from "npm:pdf-lib@1.17.1";
import { admin, fmtPlainDate, moneyAscii } from "./core.ts";
import type { InvoiceDoc } from "./templates.ts";

const INK = rgb(0.06, 0.09, 0.16);
const MUTED = rgb(0.39, 0.45, 0.55);
const LINE = rgb(0.89, 0.91, 0.94);
const ACCENT = rgb(0.31, 0.27, 0.9);

/** Standard PDF fonts only support WinAnsi; replace anything else so generation never fails. */
const safe = (s: unknown) => String(s ?? "").replace(/[^\x20-\x7E -ÿ]/g, "?");

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const words = safe(text).split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(candidate, size) > width && line) { lines.push(line); line = w; } else line = candidate;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

export async function renderInvoicePdf(d: InvoiceDoc): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Invoice ${d.number}`);
  pdf.setAuthor(d.business.name);
  pdf.setProducer("LocalBiz Cloud");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page: PDFPage = pdf.addPage([595.28, 841.89]); // A4
  const { width, height } = page.getSize();
  const M = 48;
  const text = (t: string, x: number, y: number, o: { size?: number; f?: PDFFont; color?: ReturnType<typeof rgb> } = {}) =>
    page.drawText(safe(t), { x, y, size: o.size ?? 10, font: o.f ?? font, color: o.color ?? INK });
  const right = (t: string, xr: number, y: number, o: { size?: number; f?: PDFFont; color?: ReturnType<typeof rgb> } = {}) => {
    const f = o.f ?? font; const s = o.size ?? 10;
    text(t, xr - f.widthOfTextAtSize(safe(t), s), y, o);
  };

  // Header band
  page.drawRectangle({ x: 0, y: height - 120, width, height: 120, color: rgb(0.19, 0.18, 0.51) });
  page.drawRectangle({ x: 0, y: height - 124, width, height: 4, color: ACCENT });
  text(d.business.name, M, height - 62, { size: 20, f: bold, color: rgb(1, 1, 1) });
  const contact = [d.business.phone, d.business.email].filter(Boolean).join("  |  ");
  if (contact) text(contact, M, height - 82, { size: 9, color: rgb(0.85, 0.87, 1) });
  if (d.business.address) text(d.business.address.slice(0, 90), M, height - 96, { size: 9, color: rgb(0.85, 0.87, 1) });
  right("INVOICE", width - M, height - 62, { size: 22, f: bold, color: rgb(1, 1, 1) });
  right(d.number, width - M, height - 82, { size: 10, color: rgb(0.85, 0.87, 1) });

  // Meta
  let y = height - 170;
  text("BILL TO", M, y, { size: 8, f: bold, color: MUTED });
  text(d.customer.name, M, y - 16, { size: 12, f: bold });
  if (d.customer.email) text(d.customer.email, M, y - 31, { size: 9, color: MUTED });
  if (d.customer.phone) text(d.customer.phone, M, y - 44, { size: 9, color: MUTED });

  const meta: [string, string][] = [["Issue date", fmtPlainDate(d.issue_date)], ["Due date", fmtPlainDate(d.due_date)],
    ["Status", d.status.replace("_", " ").toUpperCase()]];
  meta.forEach(([k, v], i) => {
    text(k, width - M - 200, y - i * 16, { size: 9, color: MUTED });
    right(v, width - M, y - i * 16, { size: 9, f: bold });
  });

  // Items
  y -= 80;
  const cols = { desc: M, qty: width - M - 220, unit: width - M - 110, amt: width - M };
  page.drawRectangle({ x: M - 8, y: y - 6, width: width - 2 * M + 16, height: 22, color: rgb(0.95, 0.96, 0.98) });
  text("DESCRIPTION", cols.desc, y, { size: 8, f: bold, color: MUTED });
  right("QTY", cols.qty + 20, y, { size: 8, f: bold, color: MUTED });
  right("UNIT PRICE", cols.unit + 30, y, { size: 8, f: bold, color: MUTED });
  right("AMOUNT", cols.amt, y, { size: 8, f: bold, color: MUTED });
  y -= 24;
  for (const it of d.items) {
    const lines = wrap(it.description, font, 10, cols.qty - cols.desc - 30);
    if (y - lines.length * 13 < 180) { page = pdf.addPage([595.28, 841.89]); y = height - M; }
    lines.forEach((l, i) => text(l, cols.desc, y - i * 13));
    if (it.discount_minor) text(`Discount -${moneyAscii(it.discount_minor, d.currency)}`, cols.desc, y - lines.length * 13, { size: 8, color: MUTED });
    right(String(it.quantity), cols.qty + 20, y);
    right(moneyAscii(it.unit_price_minor, d.currency), cols.unit + 30, y);
    right(moneyAscii(it.line_total_minor, d.currency), cols.amt, y, { f: bold });
    y -= lines.length * 13 + (it.discount_minor ? 14 : 4);
    page.drawLine({ start: { x: M, y: y + 6 }, end: { x: width - M, y: y + 6 }, thickness: 0.5, color: LINE });
    y -= 16;
  }

  // Totals (server-calculated values from PostgreSQL — never recomputed from client input)
  y -= 10;
  const tot: [string, string, boolean][] = [
    ["Subtotal", moneyAscii(d.subtotal_minor, d.currency), false],
    ...(d.discount_minor ? [["Discount", `-${moneyAscii(d.discount_minor, d.currency)}`, false] as [string, string, boolean]] : []),
    [`Tax (${(d.tax_rate_bps / 100).toFixed(2)}%)`, moneyAscii(d.tax_minor, d.currency), false],
    ["Total", moneyAscii(d.total_minor, d.currency), true],
    ["Amount paid", moneyAscii(d.paid_minor, d.currency), false],
  ];
  for (const [k, v, strong] of tot) {
    text(k, width - M - 200, y, { size: strong ? 11 : 10, f: strong ? bold : font, color: strong ? INK : MUTED });
    right(v, width - M, y, { size: strong ? 11 : 10, f: strong ? bold : font });
    y -= strong ? 20 : 16;
  }
  y -= 14;
  page.drawRectangle({ x: width - M - 210, y: y - 10, width: 218, height: 30, color: ACCENT });
  text("BALANCE DUE", width - M - 200, y, { size: 10, f: bold, color: rgb(1, 1, 1) });
  right(moneyAscii(d.balance_minor, d.currency), width - M, y, { size: 12, f: bold, color: rgb(1, 1, 1) });

  if (d.payments.length) {
    y -= 50;
    text("PAYMENTS RECEIVED", M, y, { size: 8, f: bold, color: MUTED });
    for (const pmt of d.payments.slice(0, 8)) {
      y -= 14;
      text(`${new Date(pmt.paid_at).toISOString().slice(0, 10)}  ·  ${pmt.method.replace("_", " ")}${pmt.reference ? `  ·  ref ${pmt.reference}` : ""}`, M, y, { size: 9 });
      right(moneyAscii(pmt.amount_minor, d.currency), M + 300, y, { size: 9 });
    }
  }
  if (d.notes) {
    y -= 40;
    text("NOTES", M, y, { size: 8, f: bold, color: MUTED });
    wrap(d.notes, font, 9, width - 2 * M).slice(0, 6).forEach((l, i) => text(l, M, y - 14 - i * 12, { size: 9 }));
  }

  // Footer on every page
  for (const pg of pdf.getPages()) {
    pg.drawLine({ start: { x: M, y: 60 }, end: { x: width - M, y: 60 }, thickness: 0.5, color: LINE });
    pg.drawText(safe(`${d.business.name}  ·  Generated by LocalBiz Cloud  ·  ${new Date().toISOString().slice(0, 10)}`),
      { x: M, y: 44, size: 8, font, color: MUTED });
  }
  return await pdf.save();
}

/** Render, store in the PRIVATE `invoices` bucket and record the path on the invoice. */
export async function storeInvoicePdf(d: InvoiceDoc): Promise<{ path: string; bytes: Uint8Array }> {
  const bytes = await renderInvoicePdf(d);
  const path = `${d.business.id}/${d.id}.pdf`;
  const db = admin();
  const { error } = await db.storage.from("invoices").upload(path, bytes, { contentType: "application/pdf", upsert: true });
  if (error) throw new Error(`Storage upload failed: ${error.message}`);
  const { error: upErr } = await db.from("invoices").update({ pdf_path: path }).eq("id", d.id);
  if (upErr) throw new Error(`Could not record PDF path: ${upErr.message}`);
  return { path, bytes };
}

export async function signedInvoiceUrl(path: string, seconds: number): Promise<string | null> {
  const { data } = await admin().storage.from("invoices").createSignedUrl(path, seconds, { download: true });
  return data?.signedUrl ?? null;
}
