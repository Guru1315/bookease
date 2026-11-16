-- Exported from the Supabase migration history of project Bookease (applied version 20261029010700).
-- Personal data and secret-looking values are redacted; the live database is unaffected.

-- Private bucket, PDFs only, 5 MB cap. Path convention: {business_id}/{invoice_id}.pdf
update storage.buckets
   set public = false, file_size_limit = 5242880, allowed_mime_types = array['application/pdf']
 where id = 'invoices';

drop policy if exists invoices_pdf_select on storage.objects;
-- Read: business members, or the invoiced customer (non-draft). Writes: service_role only (n8n), no user policy.
create policy invoices_pdf_select on storage.objects for select to authenticated
  using (
    bucket_id = 'invoices'
    and exists (
      select 1 from public.invoices i
      where i.pdf_path = storage.objects.name   -- invoices RLS applies here
    )
  );

