// Map database / API error codes to friendly messages. Raw details stay in the console.
const MESSAGES: Record<string, string> = {
  SLOT_UNAVAILABLE: "That time was just taken. Please pick another slot.",
  BOOKING_LIMIT: "You already have 5 upcoming bookings with this business.",
  BUSINESS_NOT_FOUND: "This business is not accepting bookings right now.",
  NOT_FOUND: "Not found, or you do not have access to it.",
  NOT_CANCELLABLE: "This appointment can no longer be cancelled.",
  CANCELLATION_WINDOW: "It is too close to the appointment to cancel online. Please contact the business.",
  RESCHEDULE_WINDOW: "It is too close to the appointment to request a new time online.",
  NOT_RESCHEDULABLE: "This appointment cannot be rescheduled.",
  NOT_COMPLETED: "Only completed appointments can be invoiced.",
  INVALID_TRANSITION: "That status change is not allowed.",
  NOT_STARTED_YET: "You can only mark an appointment completed or no-show once it has started.",
  OUTSIDE_BUSINESS_HOURS: "That time is outside business hours.",
  INVALID_TIME: "Please choose a time in the future.",
  RATE_LIMITED: "Too many requests. Please wait a little and try again.",
  SLUG_TAKEN: "That booking link is already taken. Try another.",
  ALREADY_MEMBER: "That person is already on your team.",
  INVALID_EMAIL: "Please enter a valid email address.",
  INVOICE_NOT_ISSUED: "Issue the invoice before emailing it.",
  CUSTOMER_NOT_FOUND: "Customer not found.",
  SERVICE_NOT_FOUND: "Service not found.",
  DISCOUNT_TOO_LARGE: "A discount cannot exceed the line amount.",
  ONLY_APPROVER_CAN_CONFIRM: "Only the platform approver can accept appointments.",
  FORBIDDEN: "You do not have permission to do that.",
};

export function friendlyError(err: unknown): string {
  const e = err as { message?: string; code?: string; details?: string } | null;
  const msg = e?.message ?? String(err ?? "Something went wrong");
  console.error(err);
  for (const [code, text] of Object.entries(MESSAGES)) {
    if (msg.includes(code)) return text;
  }
  if (msg.startsWith("PLAN_LIMIT:")) return `${msg.replace("PLAN_LIMIT:", "Plan limit reached:").trim()}. Upgrade to Pro for more.`;
  if (msg.startsWith("DOWNGRADE_BLOCKED:")) return msg.replace("DOWNGRADE_BLOCKED:", "Cannot downgrade yet:");
  if (e?.code === "23505") return "That already exists.";
  if (e?.code === "23P01") return MESSAGES.SLOT_UNAVAILABLE;
  if (e?.code === "42501") return MESSAGES.FORBIDDEN;
  if (/Payment exceeds outstanding balance/i.test(msg)) return "That payment is more than the outstanding balance.";
  if (/Cannot record payment/i.test(msg)) return "Payments can only be recorded on issued invoices.";
  if (/Cannot issue an empty invoice/i.test(msg)) return "Add at least one billable line before issuing.";
  if (/Failed to fetch|NetworkError/i.test(msg)) return "Network problem. Check your connection and try again.";
  if (/JWT|not authenticated/i.test(msg)) return "Your session expired. Please sign in again.";
  return msg.length < 160 ? msg : "Something went wrong. Please try again.";
}
