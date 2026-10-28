require("dotenv").config();
const path = require("path");
const express = require("express");
const bcrypt = require("bcryptjs");
const db = require("./db");
const { signToken, requireAuth, requireOwner } = require("./auth");
const { notifyN8n } = require("./notify");
const { PLANS } = require("./plans");
const { buildInvoicePdf, uploadPdf, signedUrl } = require("./invoices");
const { registerBilling } = require("./billing");

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "public")));

const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
const isEmail = (s) => typeof s === "string" && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s);

/* ---------------------------------------------------------------- AUTH */

// Business signup: creates the tenant AND its owner in one transaction.
app.post("/api/auth/signup", wrap(async (req, res) => {
  const { businessName, subdomain, email, password } = req.body || {};
  if (!businessName || !/^[a-z0-9-]{3,30}$/.test(subdomain || "") || !isEmail(email) || (password || "").length < 8) {
    return res.status(400).json({
      error: "Need businessName, subdomain (3-30 chars: a-z, 0-9, -), valid email, password (8+ chars)",
    });
  }
  const client = await db.pool.connect();
  try {
    await client.query("begin");
    const t = await client.query(
      "insert into tenants (name, subdomain) values ($1,$2) returning id, name, subdomain, plan",
      [businessName, subdomain]
    );
    const hash = await bcrypt.hash(password, 10);
    const u = await client.query(
      "insert into users (tenant_id, email, password_hash, role) values ($1,$2,$3,'owner') returning id, tenant_id, role",
      [t.rows[0].id, email.toLowerCase(), hash]
    );
    await client.query("commit");
    notifyN8n("tenant-created", { tenant: t.rows[0], ownerEmail: email });
    res.status(201).json({ token: signToken(u.rows[0]), tenant: t.rows[0] });
  } catch (err) {
    await client.query("rollback");
    if (err.code === "23505") return res.status(409).json({ error: "Subdomain or email already in use" });
    throw err;
  } finally {
    client.release();
  }
}));

app.post("/api/auth/login", wrap(async (req, res) => {
  const { email, password } = req.body || {};
  const r = await db.query("select * from users where email = $1", [(email || "").toLowerCase()]);
  const user = r.rows[0];
  if (!user || !(await bcrypt.compare(password || "", user.password_hash))) {
    return res.status(401).json({ error: "Wrong email or password" });
  }
  res.json({ token: signToken(user) });
}));

/* ------------------------------------------------- OWNER: tenant & services */

app.get("/api/me", requireAuth, wrap(async (req, res) => {
  const t = await db.query(
    "select id, name, subdomain, plan, open_hour, close_hour, brand_color from tenants where id = $1",
    [req.user.tenant_id]
  );
  const used = await db.query(
    `select count(*)::int as n from appointments
      where tenant_id = $1 and created_at >= date_trunc('month', now())`,
    [req.user.tenant_id]
  );
  const plan = t.rows[0].plan;
  res.json({
    tenant: t.rows[0],
    usage: { bookingsThisMonth: used.rows[0].n, limit: PLANS[plan].maxBookingsPerMonth },
    plans: { pro: PLANS.pro.priceInr, business: PLANS.business.priceInr },
  });
}));

registerBilling(app, { db, wrap, requireAuth, requireOwner, notifyN8n });

app.get("/api/services", requireAuth, wrap(async (req, res) => {
  const r = await db.query(
    "select id, name, duration_min, price, active from services where tenant_id = $1 order by created_at",
    [req.user.tenant_id]
  );
  res.json(r.rows);
}));

app.post("/api/services", requireAuth, requireOwner, wrap(async (req, res) => {
  const { name, duration_min, price } = req.body || {};
  if (!name || !(duration_min >= 5) || !(price >= 0)) {
    return res.status(400).json({ error: "Need name, duration_min (>=5), price (>=0)" });
  }
  const r = await db.query(
    "insert into services (tenant_id, name, duration_min, price) values ($1,$2,$3,$4) returning *",
    [req.user.tenant_id, name, duration_min, price]
  );
  res.status(201).json(r.rows[0]);
}));

app.delete("/api/services/:id", requireAuth, requireOwner, wrap(async (req, res) => {
  // Soft delete keeps old appointments/invoices valid.
  await db.query("update services set active = false where id = $1 and tenant_id = $2", [req.params.id, req.user.tenant_id]);
  res.json({ ok: true });
}));

/* ------------------------------------------------------ OWNER: appointments */

app.get("/api/appointments", requireAuth, wrap(async (req, res) => {
  const r = await db.query(
    `select a.id, a.starts_at, a.ends_at, a.status, s.name as service, s.price,
            c.name as customer, c.email as customer_email, c.phone
       from appointments a
       join services s on s.id = a.service_id
       join customers c on c.id = a.customer_id
      where a.tenant_id = $1 and a.starts_at >= now() - interval '1 day'
      order by a.starts_at`,
    [req.user.tenant_id]
  );
  res.json(r.rows);
}));

app.patch("/api/appointments/:id/status", requireAuth, wrap(async (req, res) => {
  const { status } = req.body || {};
  if (!["booked", "completed", "cancelled"].includes(status)) return res.status(400).json({ error: "Bad status" });
  const r = await db.query(
    "update appointments set status = $1 where id = $2 and tenant_id = $3 returning id, status",
    [status, req.params.id, req.user.tenant_id]
  );
  if (!r.rowCount) return res.status(404).json({ error: "Not found" });
  if (status === "completed") notifyN8n("appointment-completed", { appointmentId: r.rows[0].id, tenantId: req.user.tenant_id });
  res.json(r.rows[0]);
}));

// Generate (once) the invoice PDF for a completed appointment, store it in private
// cloud storage, and return a short-lived signed download link.
app.post("/api/appointments/:id/invoice", requireAuth, wrap(async (req, res) => {
  const a = await db.query(
    `select a.id, a.starts_at, a.status, s.name as service, s.price,
            c.name as customer, c.email as customer_email, c.phone, t.name as business
       from appointments a
       join services s on s.id = a.service_id
       join customers c on c.id = a.customer_id
       join tenants t on t.id = a.tenant_id
      where a.id = $1 and a.tenant_id = $2`,
    [req.params.id, req.user.tenant_id]
  );
  const row = a.rows[0];
  if (!row) return res.status(404).json({ error: "Not found" });
  if (row.status !== "completed") return res.status(400).json({ error: "Mark the appointment as done before invoicing" });

  let inv = (await db.query("select id, pdf_url from invoices where appointment_id = $1 and tenant_id = $2", [row.id, req.user.tenant_id])).rows[0];
  if (!inv) {
    inv = (await db.query(
      `insert into invoices (tenant_id, appointment_id, amount) values ($1,$2,$3)
       on conflict (appointment_id) do update set amount = invoices.amount
       returning id, pdf_url`,
      [req.user.tenant_id, row.id, row.price]
    )).rows[0];
  }

  if (!inv.pdf_url) {
    const pdf = await buildInvoicePdf({
      invoiceNo: `INV-${inv.id.slice(0, 8).toUpperCase()}`,
      issuedAt: new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" }),
      business: row.business,
      customer: { name: row.customer, email: row.customer_email, phone: row.phone },
      service: row.service,
      startsAt: new Date(row.starts_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }),
      amount: Number(row.price).toFixed(2),
    });
    // Path is prefixed with the tenant id so files are grouped per tenant.
    const storagePath = `${req.user.tenant_id}/${inv.id}.pdf`;
    await uploadPdf(storagePath, pdf);
    await db.query("update invoices set pdf_url = $1 where id = $2 and tenant_id = $3", [storagePath, inv.id, req.user.tenant_id]);
    inv.pdf_url = storagePath;
  }

  res.json({ invoiceId: inv.id, url: await signedUrl(inv.pdf_url) });
}));

/* ------------------------------------------------ PUBLIC: customer booking */

async function tenantBySubdomain(sub) {
  const r = await db.query(
    "select id, name, subdomain, plan, open_hour, close_hour, tz_offset, brand_color, logo_url from tenants where subdomain = $1",
    [sub]
  );
  return r.rows[0];
}

app.get("/api/public/:sub", wrap(async (req, res) => {
  const t = await tenantBySubdomain(req.params.sub);
  if (!t) return res.status(404).json({ error: "Business not found" });
  const s = await db.query(
    "select id, name, duration_min, price from services where tenant_id = $1 and active order by created_at",
    [t.id]
  );
  res.json({ business: { name: t.name, brand_color: t.brand_color, logo_url: t.logo_url }, services: s.rows });
}));

// Available start times for a service on a date (YYYY-MM-DD), in the tenant's timezone.
app.get("/api/public/:sub/slots", wrap(async (req, res) => {
  const { serviceId, date } = req.query;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) return res.status(400).json({ error: "date must be YYYY-MM-DD" });
  const t = await tenantBySubdomain(req.params.sub);
  if (!t) return res.status(404).json({ error: "Business not found" });
  const sv = await db.query("select duration_min from services where id = $1 and tenant_id = $2 and active", [serviceId, t.id]);
  if (!sv.rowCount) return res.status(404).json({ error: "Service not found" });
  const dur = sv.rows[0].duration_min;

  const dayStart = new Date(`${date}T${String(t.open_hour).padStart(2, "0")}:00:00${t.tz_offset}`);
  const dayEnd = new Date(`${date}T00:00:00${t.tz_offset}`);
  dayEnd.setUTCHours(dayEnd.getUTCHours() + t.close_hour);

  const busy = await db.query(
    `select starts_at, ends_at from appointments
      where tenant_id = $1 and status <> 'cancelled' and starts_at < $3 and ends_at > $2`,
    [t.id, dayStart, dayEnd]
  );

  const slots = [];
  for (let s = new Date(dayStart); s.getTime() + dur * 60000 <= dayEnd.getTime(); s = new Date(s.getTime() + dur * 60000)) {
    const e = new Date(s.getTime() + dur * 60000);
    const clash = busy.rows.some((b) => s < b.ends_at && e > b.starts_at);
    if (!clash && s > new Date()) slots.push(s.toISOString());
  }
  res.json({ slots });
}));

app.post("/api/public/:sub/book", wrap(async (req, res) => {
  const { serviceId, startsAt, name, email, phone } = req.body || {};
  if (!serviceId || !startsAt || !name || !isEmail(email) || isNaN(Date.parse(startsAt))) {
    return res.status(400).json({ error: "Need serviceId, startsAt, name, valid email" });
  }
  const t = await tenantBySubdomain(req.params.sub);
  if (!t) return res.status(404).json({ error: "Business not found" });

  const client = await db.pool.connect();
  try {
    await client.query("begin");
    // Serialize bookings per tenant so two simultaneous requests cannot both pass the overlap check.
    await client.query("select pg_advisory_xact_lock(hashtext($1))", [t.id]);

    const sv = await client.query(
      "select id, name, duration_min, price from services where id = $1 and tenant_id = $2 and active",
      [serviceId, t.id]
    );
    if (!sv.rowCount) { await client.query("rollback"); return res.status(404).json({ error: "Service not found" }); }

    // Plan limit check
    const used = await client.query(
      "select count(*)::int as n from appointments where tenant_id = $1 and created_at >= date_trunc('month', now())",
      [t.id]
    );
    if (used.rows[0].n >= PLANS[t.plan].maxBookingsPerMonth) {
      await client.query("rollback");
      return res.status(402).json({ error: "This business has reached its monthly booking limit" });
    }

    const start = new Date(startsAt);
    const end = new Date(start.getTime() + sv.rows[0].duration_min * 60000);
    if (start <= new Date()) { await client.query("rollback"); return res.status(400).json({ error: "Time is in the past" }); }

    const clash = await client.query(
      "select 1 from appointments where tenant_id = $1 and status <> 'cancelled' and starts_at < $3 and ends_at > $2 limit 1",
      [t.id, start, end]
    );
    if (clash.rowCount) { await client.query("rollback"); return res.status(409).json({ error: "That slot was just taken. Please pick another." }); }

    const c = await client.query(
      `insert into customers (tenant_id, name, email, phone) values ($1,$2,$3,$4)
       on conflict (tenant_id, email) do update set name = excluded.name, phone = excluded.phone
       returning id`,
      [t.id, name, email.toLowerCase(), phone || null]
    );
    const a = await client.query(
      "insert into appointments (tenant_id, service_id, customer_id, starts_at, ends_at) values ($1,$2,$3,$4,$5) returning id, starts_at, ends_at",
      [t.id, serviceId, c.rows[0].id, start, end]
    );
    await client.query("commit");

    notifyN8n("booking-created", {
      tenantId: t.id, business: t.name, appointmentId: a.rows[0].id,
      customerName: name, customerEmail: email, service: sv.rows[0].name,
      price: sv.rows[0].price, startsAt: a.rows[0].starts_at,
    });
    res.status(201).json({ ok: true, appointment: a.rows[0], service: sv.rows[0].name });
  } catch (err) {
    await client.query("rollback").catch(() => {});
    if (err.code === "23505") return res.status(409).json({ error: "That slot was just taken. Please pick another." });
    throw err;
  } finally {
    client.release();
  }
}));

/* ---------------------------------------------------------------- PAGES */

// Local-dev friendly booking URL: /b/glamsalon  (in production: glamsalon.yourdomain.com)
app.get("/b/:sub", (req, res) => res.sendFile(path.join(__dirname, "..", "public", "book.html")));

app.get("/api/health", (req, res) => res.json({ ok: true }));

// Deployment self-check: open /api/health/db in a browser. Shows whether the database is
// reachable and, if not, a plain-English reason. Never returns secret values.
function dbHint(err) {
  const msg = String((err && err.message) || "");
  if (/tenant or user not found/i.test(msg)) return "The pooler rejected the username. With a Supabase pooler string the user must be postgres.<project-ref> (for this project: postgres.ubxrlpyuscwolgtrijfl), not just postgres.";
  if (err && err.code === "28P01") return "Wrong database password. Reset it in Supabase (Project Settings -> Database) and URL-encode special characters (@ becomes %40).";
  if (err && (err.code === "ENOTFOUND" || err.code === "ENETUNREACH")) return "Cannot reach that host. Use the Transaction pooler string (port 6543) from Supabase -> Connect, not the direct db.<ref>.supabase.co address (IPv6 only).";
  if (err && err.code === "ECONNREFUSED") return "Connection refused: DATABASE_URL is probably missing in Vercel's environment variables (or points to localhost).";
  if (err && err.code === "42P01") return "Connected, but the tables do not exist in this database. Run schema.sql in the Supabase project that DATABASE_URL points to.";
  if (/timeout/i.test(msg)) return "Connection timed out. Check the host and port in DATABASE_URL.";
  return "Unrecognised error. Check DATABASE_URL, then see the code field.";
}

app.get("/api/health/db", wrap(async (req, res) => {
  const env = {};
  ["DATABASE_URL", "JWT_SECRET", "SUPABASE_URL", "SUPABASE_SERVICE_KEY", "N8N_WEBHOOK_BASE", "N8N_SECRET", "RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET"]
    .forEach((k) => { env[k] = !!process.env[k]; });
  try {
    const r = await db.query(
      `select count(*)::int as n from information_schema.tables
        where table_schema = 'public'
          and table_name in ('tenants','users','services','customers','appointments','invoices','payments')`
    );
    const n = r.rows[0].n;
    res.json({ ok: n === 7, tablesFound: n, tablesExpected: 7, env,
      hint: n === 7 ? "Database reachable and all tables present." : "Connected, but some tables are missing. Run schema.sql in the project DATABASE_URL points to." });
  } catch (err) {
    console.error("health/db failed:", err.code, err.message);
    res.status(500).json({ ok: false, code: err.code || null, hint: dbHint(err), env });
  }
}));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Server error" });
});

const port = process.env.PORT || 3000;
if (require.main === module) {
  app.listen(port, () => console.log(`BookEase running on http://localhost:${port}`));
}
module.exports = app;
