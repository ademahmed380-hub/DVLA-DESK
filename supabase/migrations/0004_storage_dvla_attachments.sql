-- Migration 0004: Private Storage Bucket (`dvla-attachments`) & Storage RLS Policies
-- Enforces 10 MB file size limit, image/PDF/document MIME allowlist, private access,
-- and request-scoped signed URL authorization.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'dvla-attachments',
  'dvla-attachments',
  false,
  10485760,
  array[
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = 10485760,
    allowed_mime_types = excluded.allowed_mime_types;

-- Storage path format: <verification_request_uuid>/<timestamp>-<filename>
drop policy if exists "dvla_attachments_select_authorized" on storage.objects;
create policy "dvla_attachments_select_authorized"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'dvla-attachments'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    and public.can_access_request(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists "dvla_attachments_insert_authorized" on storage.objects;
create policy "dvla_attachments_insert_authorized"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'dvla-attachments'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    and public.can_access_request(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists "dvla_attachments_delete_admin_or_draft" on storage.objects;
create policy "dvla_attachments_delete_admin_or_draft"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'dvla-attachments'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    and public.is_active_staff()
    and (
      public.current_staff_role() = 'administrator'
      or exists (
        select 1
        from public.verification_requests vr
        where vr.id = ((storage.foldername(name))[1])::uuid
          and vr.requester_id = auth.uid()
          and vr.status = 'Draft'
      )
    )
  );
