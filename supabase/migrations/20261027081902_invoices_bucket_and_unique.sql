-- Exported from the Supabase migration history of project Bookease (applied version 20261027081902).
-- Personal data and secret-looking values are redacted; the live database is unaffected.

-- Private bucket for invoice PDFs (no public access; downloads use short-lived signed URLs)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('invoices', 'invoices', false, 5242880, array['application/pdf'])
on conflict (id) do nothing;

-- One invoice per appointment
alter table invoices add constraint invoices_appointment_id_key unique (appointment_id);
