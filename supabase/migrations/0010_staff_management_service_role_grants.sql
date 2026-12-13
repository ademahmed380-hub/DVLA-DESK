-- Migration 0010: Grant the Edge Function's server-only service role the
-- table privileges required for staff provisioning and its audit trail.
-- The service-role key remains server-side in the admin-manage-staff function.

grant usage on schema public to service_role;

grant select, insert, update on table public.staff to service_role;
grant select, insert, update on table public.notification_preferences to service_role;
grant insert on table public.audit_logs to service_role;
