// Fire-and-forget call to an n8n Webhook node.
// A failure here must never break a booking, so errors are only logged.
async function notifyN8n(event, payload) {
  const base = process.env.N8N_WEBHOOK_BASE;
  if (!base) return;
  try {
    await fetch(`${base}/${event}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-webhook-secret": process.env.N8N_SECRET || "",
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    console.error(`n8n webhook '${event}' failed:`, err.message);
  }
}

module.exports = { notifyN8n };
