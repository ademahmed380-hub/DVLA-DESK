-- Migration 0006: Grant the authenticated API role the table/function privileges
-- required to use the existing row-level security policies.
-- RLS remains responsible for deciding which rows and operations are allowed.

grant usage on schema public to authenticated;

grant select on table
  public.departments,
  public.staff,
  public.verification_requests,
  public.verification_revisions,
  public.verification_actions,
  public.attachments,
  public.calls,
  public.notifications,
  public.notification_preferences,
  public.audit_logs
to authenticated;

grant update (presence, profile_image) on public.staff to authenticated;
grant insert, delete on public.attachments to authenticated;
grant insert on public.calls to authenticated;
grant update (is_read, read_at), delete on public.notifications to authenticated;
grant insert, update on public.notification_preferences to authenticated;

grant execute on function public.is_active_staff() to authenticated;
grant execute on function public.current_staff_role() to authenticated;
grant execute on function public.can_access_request(uuid) to authenticated;

grant execute on function public.rpc_submit_verification_request(
  uuid, text, text, text, text, text, jsonb, uuid, boolean
) to authenticated;
grant execute on function public.rpc_approve_verification(uuid, text) to authenticated;
grant execute on function public.rpc_request_correction(uuid, text) to authenticated;
grant execute on function public.rpc_add_verification_comment(uuid, text) to authenticated;
grant execute on function public.rpc_resubmit_verification(uuid, text, text, text, text, text) to authenticated;
grant execute on function public.rpc_reassign_verification(uuid, uuid, text) to authenticated;
grant execute on function public.rpc_publish_announcement(text, text, text, uuid, uuid, uuid) to authenticated;
