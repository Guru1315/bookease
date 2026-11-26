export type MemberRole = "owner" | "staff";
export type AppointmentStatus = "pending" | "confirmed" | "reschedule_requested" | "cancelled" | "completed" | "no_show";
export type InvoiceStatus = "draft" | "issued" | "partially_paid" | "paid" | "overdue" | "cancelled";
export type PaymentMethod = "cash" | "upi" | "card" | "bank_transfer" | "other";
export type AutomationStatus = "pending" | "success" | "failed" | "retrying" | "skipped";

export interface Profile {
  id: string; email: string | null; full_name: string | null; phone: string | null; avatar_url: string | null;
  is_platform_admin: boolean;
  /** The one platform user who accepts appointments and adds services in every business. */
  is_approver: boolean;
}

export interface Business {
  id: string; owner_id: string; name: string; slug: string; description: string | null; contact_email: string | null;
  phone: string | null; address: string | null; timezone: string; currency: string; tax_rate_bps: number;
  min_notice_hours: number; cancellation_window_hours: number; invoice_prefix: string; is_active: boolean;
}

export interface Membership {
  id: string; business_id: string; user_id: string; role: MemberRole; display_name: string | null; email: string | null;
  is_active: boolean; can_view_billing: boolean; can_record_payments: boolean; businesses: Business;
}

export interface Service {
  id: string; business_id: string; name: string; description: string | null; duration_minutes: number;
  price_minor: number; is_active: boolean;
}

export interface Customer {
  id: string; business_id: string; user_id: string | null; full_name: string; email: string | null; phone: string | null;
  notes: string | null; created_at: string;
}

export interface Appointment {
  id: string; business_id: string; customer_id: string; service_id: string; staff_member_id: string;
  starts_at: string; ends_at: string; status: AppointmentStatus; price_minor_snapshot: number; notes: string | null;
  cancel_reason: string | null; created_at: string;
  customers?: Pick<Customer, "id" | "full_name" | "email" | "phone">;
  services?: Pick<Service, "id" | "name" | "duration_minutes">;
  business_members?: { id: string; display_name: string | null };
}

export interface Invoice {
  id: string; business_id: string; customer_id: string; appointment_id: string | null; invoice_number: string;
  status: InvoiceStatus; issue_date: string | null; due_date: string | null; currency: string; tax_rate_bps: number;
  subtotal_minor: number; discount_minor: number; tax_minor: number; total_minor: number; amount_paid_minor: number;
  pdf_path: string | null; notes: string | null; is_disputed: boolean; overdue_reminders_sent: number; created_at: string;
  customers?: Pick<Customer, "id" | "full_name" | "email">;
}

export interface InvoiceItem {
  id: string; invoice_id: string; service_id: string | null; description: string; quantity: number;
  unit_price_minor: number; discount_minor: number; line_total_minor: number;
}

export interface Payment {
  id: string; business_id: string; invoice_id: string; amount_minor: number; method: PaymentMethod; reference: string | null;
  paid_at: string; is_void: boolean; created_at: string;
  invoices?: Pick<Invoice, "id" | "invoice_number"> & { customers?: Pick<Customer, "full_name"> };
}

export interface AutomationLog {
  id: string; business_id: string | null; workflow: string; event_type: string; entity_type: string | null;
  entity_id: string | null; status: AutomationStatus; attempts: number; execution_id: string | null; error_message: string | null;
  function_name: string | null; next_attempt_at: string | null; duration_ms: number | null; created_at: string; updated_at: string;
  metadata: Record<string, unknown>;
}

export interface EmailLog {
  id: string; business_id: string | null; template: string; recipient: string; subject: string; provider_message_id: string | null;
  status: string; error_message: string | null; attempt: number; accepted_at: string | null; delivered_at: string | null;
  created_at: string;
}

export interface NotificationPrefs {
  business_id: string; send_confirmations: boolean; send_reminders: boolean; reminder_hours: number[];
  send_invoices: boolean; overdue_followups: boolean; overdue_interval_days: number; overdue_max_reminders: number;
  daily_report: boolean; daily_report_time: string;
}

export interface BusinessHour {
  id: string; business_id: string; day_of_week: number; open_time: string | null; close_time: string | null; is_closed: boolean;
}

export interface Slot { o_staff_id: string; slot_start: string; slot_end: string }
