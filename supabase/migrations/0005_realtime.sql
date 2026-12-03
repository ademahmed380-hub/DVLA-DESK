-- Migration 0005: Supabase Realtime Publication Setup
-- Enables RLS-filtered realtime updates for assigned requests, verification status
-- changes, staff availability, and private account notifications.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'verification_requests'
    ) then
      alter publication supabase_realtime add table public.verification_requests;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
    ) then
      alter publication supabase_realtime add table public.notifications;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'staff'
    ) then
      alter publication supabase_realtime add table public.staff;
    end if;
  end if;
end
$$;
