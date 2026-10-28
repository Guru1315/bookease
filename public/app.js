const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let token = localStorage.getItem("token");

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

function setToken(t) {
  token = t;
  if (t) localStorage.setItem("token", t); else localStorage.removeItem("token");
}

async function submit(formId, path) {
  const form = $(formId);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    $("#authMsg").textContent = "";
    try {
      const body = Object.fromEntries(new FormData(form));
      const r = await api(path, { method: "POST", body });
      setToken(r.token);
      show();
    } catch (err) { $("#authMsg").textContent = err.message; }
  });
}
submit("#signupForm", "/api/auth/signup");
submit("#loginForm", "/api/auth/login");

$("#logout").onclick = () => { setToken(null); show(); };

$("#svcForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  const b = Object.fromEntries(new FormData(f));
  try {
    await api("/api/services", { method: "POST", body: { name: b.name, duration_min: +b.duration_min, price: +b.price } });
    f.reset(); loadServices();
  } catch (err) { alert(err.message); }
});

async function loadServices() {
  const rows = await api("/api/services");
  $("#svcBody").innerHTML = rows.filter((r) => r.active).map((r) =>
    `<tr><td>${esc(r.name)}</td><td>${r.duration_min}</td><td>${r.price}</td>
     <td><button class="small danger" data-del="${r.id}">Remove</button></td></tr>`).join("");
  document.querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => {
    await api(`/api/services/${b.dataset.del}`, { method: "DELETE" }); loadServices();
  }));
}

async function loadAppointments() {
  const rows = await api("/api/appointments");
  $("#noAppt").classList.toggle("hidden", rows.length > 0);
  $("#apptBody").innerHTML = rows.map((r) =>
    `<tr><td>${new Date(r.starts_at).toLocaleString()}</td>
     <td>${esc(r.customer)}<br><span class="muted">${esc(r.customer_email)}</span></td>
     <td>${esc(r.service)}</td><td>${r.status}</td>
     <td>${r.status === "booked"
        ? `<button class="small" data-st="completed" data-id="${r.id}">Done</button>
           <button class="small danger" data-st="cancelled" data-id="${r.id}">Cancel</button>`
        : r.status === "completed"
        ? `<button class="small" data-inv="${r.id}">Invoice PDF</button>` : ""}</td></tr>`).join("");
  document.querySelectorAll("[data-inv]").forEach((b) => (b.onclick = async () => {
    const w = window.open("", "_blank"); // open synchronously so the browser does not block it
    b.disabled = true;
    try {
      const r = await api(`/api/appointments/${b.dataset.inv}/invoice`, { method: "POST" });
      if (w) w.location = r.url; else location.href = r.url;
    } catch (err) { if (w) w.close(); alert(err.message); }
    b.disabled = false;
  }));
  document.querySelectorAll("[data-st]").forEach((b) => (b.onclick = async () => {
    await api(`/api/appointments/${b.dataset.id}/status`, { method: "PATCH", body: { status: b.dataset.st } });
    loadAppointments();
  }));
}

/* ---------- Billing (Razorpay Checkout, test mode) ---------- */
const RANK = { free: 0, pro: 1, business: 2 };

function renderBilling(me) {
  const box = $("#billing");
  box.innerHTML = "";
  ["pro", "business"].forEach((plan) => {
    if (RANK[plan] <= RANK[me.tenant.plan]) return;
    const b = document.createElement("button");
    b.className = "small";
    b.textContent = `Upgrade to ${plan[0].toUpperCase() + plan.slice(1)} (₹${me.plans[plan]}/month)`;
    b.onclick = () => upgrade(plan, b);
    box.appendChild(b);
  });
}

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = resolve;
    s.onerror = () => reject(new Error("Could not load Razorpay checkout"));
    document.head.appendChild(s);
  });
}

async function upgrade(plan, btn) {
  const msg = $("#billMsg");
  msg.className = "msg"; msg.textContent = "";
  btn.disabled = true;
  try {
    const order = await api("/api/billing/checkout", { method: "POST", body: { plan } });
    await loadRazorpay();
    const rzp = new window.Razorpay({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amount,
      currency: order.currency,
      name: "BookEase",
      description: `${order.plan} plan`,
      prefill: {},
      theme: { color: "#2563eb" },
      handler: async (resp) => {
        try {
          await api("/api/billing/verify", { method: "POST", body: resp });
          msg.className = "msg ok"; msg.textContent = `Upgraded to ${order.plan}!`;
          show();
        } catch (err) { msg.className = "msg err"; msg.textContent = err.message; }
      },
      modal: { ondismiss: () => { btn.disabled = false; } },
    });
    rzp.on("payment.failed", (r) => { msg.className = "msg err"; msg.textContent = "Payment failed: " + (r.error && r.error.description || "try again"); btn.disabled = false; });
    rzp.open();
  } catch (err) {
    msg.className = "msg err"; msg.textContent = err.message; btn.disabled = false;
  }
}

async function show() {
  const loggedIn = !!token;
  $("#authView").classList.toggle("hidden", loggedIn);
  $("#dashView").classList.toggle("hidden", !loggedIn);
  $("#logout").classList.toggle("hidden", !loggedIn);
  if (!loggedIn) return;
  try {
    const me = await api("/api/me");
    $("#bizName").textContent = me.tenant.name;
    const link = `${location.origin}/b/${me.tenant.subdomain}`;
    $("#bookLink").textContent = link; $("#bookLink").href = link;
    $("#planBadge").textContent = me.tenant.plan;
    $("#usage").textContent = `${me.usage.bookingsThisMonth} / ${me.usage.limit === null || me.usage.limit > 1e9 ? "unlimited" : me.usage.limit}`;
    renderBilling(me);
    await Promise.all([loadServices(), loadAppointments()]);
  } catch { setToken(null); show(); }
}
show();
