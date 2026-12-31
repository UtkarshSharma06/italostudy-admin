-- Storage for the note PDFs. Run once in the Supabase SQL editor. Running it again does no harm.
-- Everyone can open a file with its link. Only admins can upload, replace or delete.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('notes-pdfs', 'notes-pdfs', true, 20971520, array['application/pdf'])
on conflict (id) do update
set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins manage note PDFs" on storage.objects;
create policy "Admins manage note PDFs" on storage.objects
for all to authenticated
using (
  bucket_id = 'notes-pdfs'
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role::text in ('admin', 'sub_admin'))
)
with check (
  bucket_id = 'notes-pdfs'
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role::text in ('admin', 'sub_admin'))
);
