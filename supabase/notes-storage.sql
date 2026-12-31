-- Storage for the note PDFs. Run in the Supabase SQL editor. Running it again does no harm.
-- The folder is private: a file only opens for students whose plan includes the notes, for files marked as free, and
-- for admins. The site asks for a link that works for two hours. Only admins can upload, replace or delete.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('notes-pdfs', 'notes-pdfs', false, 20971520, array['application/pdf'])
on conflict (id) do update
set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Same rule as hasGlobalPlan() in the student app: Global, Global Plus and Elite.
create or replace function public.can_open_note(file_path text)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and (p.role::text in ('admin', 'sub_admin') or concat_ws(' ', p.selected_plan, p.subscription_tier) ~* 'global|plus|elite')
  ) or exists (
    select 1 from public.pdf_materials m
    where m.is_free and split_part(m.pdf_url, '/notes-pdfs/', 2) = file_path
  );
$$;
revoke all on function public.can_open_note(text) from public, anon;
grant execute on function public.can_open_note(text) to authenticated;

drop policy if exists "Students open the notes in their plan" on storage.objects;
create policy "Students open the notes in their plan" on storage.objects
for select to authenticated
using (bucket_id = 'notes-pdfs' and public.can_open_note(name));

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
