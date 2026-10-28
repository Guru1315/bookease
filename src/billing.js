const crypto = require("crypto");
const { PLANS } = require("./plans");

const RANK = { free: 0, pro: 1, business: 2 };

function rzpKeys() {
  const id = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!id || !secret) throw new Error("RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be set");
  return { id, secret };
}

async function createRazorpayOrder(amountPaise, receipt, notes) {
  const { id, secret } = rzpKeys();
  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"),
    },
    body: JSON.stringify({ amount: amountPaise, currency: "INR", receipt, notes }),
  });
  if (!res.ok) throw new Error(`Razorpay order failed (${res.status}): ${await res.text()}`);
  return res.json();
}

// Razorpay signs "<order_id>|<payment_id>" with your key secret (HMAC-SHA256).
// Only someone who completed a real payment receives a matching signature.
function signatureIsValid(orderId, paymentId, signature) {
  const { secret } = rzpKeys();
  const expected = crypto.createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature || ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function registerBilling(app, { db, wrap, requireAuth, requireOwner, notifyN8n }) {
  // Step 1: owner picks a plan -> we create a Razorpay order with the price taken from the SERVER,
  // never from the browser.
  app.post("/api/billing/checkout", requireAuth, requireOwner, wrap(async (req, res) => {
    const plan = (req.body || {}).plan;
    if (!["pro", "business"].includes(plan)) return res.status(400).json({ error: "Plan must be pro or business" });

    const t = (await db.query("select name, plan from tenants where id = $1", [req.user.tenant_id])).rows[0];
    if (RANK[plan] <= RANK[t.plan]) return res.status(400).json({ error: `You are already on the ${t.plan} plan` });

    const amountPaise = PLANS[plan].priceInr * 100;
    const order = await createRazorpayOrder(amountPaise, `be_${Date.now()}`, { tenant_id: req.user.tenant_id, plan });
    await db.query(
      "insert into payments (tenant_id, plan, amount_paise, razorpay_order_id) values ($1,$2,$3,$4)",
      [req.user.tenant_id, plan, amountPaise, order.id]
    );
    res.json({ orderId: order.id, amount: amountPaise, currency: "INR", keyId: rzpKeys().id, plan, businessName: t.name });
  }));

  // Step 2: after the customer pays, the browser sends the three values Razorpay returned.
  // We verify the signature, then (and only then) upgrade the plan.
  app.post("/api/billing/verify", requireAuth, requireOwner, wrap(async (req, res) => {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ error: "Missing payment details" });
    }
    // Order must belong to THIS tenant (tenant_id comes from the verified login token).
    const p = (await db.query(
      "select id, plan, status from payments where razorpay_order_id = $1 and tenant_id = $2",
      [razorpay_order_id, req.user.tenant_id]
    )).rows[0];
    if (!p) return res.status(404).json({ error: "Order not found" });
    if (p.status === "paid") return res.json({ ok: true, plan: p.plan, alreadyApplied: true });

    if (!signatureIsValid(razorpay_order_id, razorpay_payment_id, razorpay_signature)) {
      await db.query("update payments set status = 'failed' where id = $1 and status = 'created'", [p.id]);
      return res.status(400).json({ error: "Payment signature could not be verified" });
    }

    const client = await db.pool.connect();
    try {
      await client.query("begin");
      await client.query(
        "update payments set status = 'paid', razorpay_payment_id = $1, paid_at = now() where id = $2",
        [razorpay_payment_id, p.id]
      );
      await client.query("update tenants set plan = $1 where id = $2", [p.plan, req.user.tenant_id]);
      await client.query("commit");
    } catch (err) {
      await client.query("rollback").catch(() => {});
      throw err;
    } finally {
      client.release();
    }

    const owner = (await db.query("select email from users where tenant_id = $1 and role = 'owner' limit 1", [req.user.tenant_id])).rows[0];
    notifyN8n("plan-upgraded", { tenantId: req.user.tenant_id, plan: p.plan, ownerEmail: owner && owner.email, paymentId: razorpay_payment_id });
    res.json({ ok: true, plan: p.plan });
  }));
}

module.exports = { registerBilling };
