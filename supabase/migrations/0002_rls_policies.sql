-- Migration 0002: Role-Based Security & PostgreSQL Row Level Security (RLS) Policies
-- Roles: 'administrator', 'staff', 'verifier'

-- Helper security functions evaluated server-side using auth.uid()
create or replace function public.is_active_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.staff s
    where s.id = auth.uid()
      and s.account_status = 'Active'
  );
$$;

create or replace function public.current_staff_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select s.role
  from public.staff s
  where s.id = auth.uid()
    and s.account_status = 'Active'
  limit 1;
$$;

create or replace function public.can_access_request(p_request_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.verification_requests vr
    join public.staff me on me.id = auth.uid()
    where vr.id = p_request_id
      and me.account_status = 'Active'
      and (
        me.role = 'administrator'
        or vr.requester_id = auth.uid()
        or vr.assigned_verifier_id = auth.uid()
      )
  );
$$;

-- Trigger preventing users from escalating their own role, account_status, email, or department
create or replace function public.prevent_self_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Allow trusted server-side service_role / postgres migrations
  if current_setting('role', true) = 'service_role' or auth.uid() is null then
    return new;
  end if;

  if public.current_staff_role() <> 'administrator' then
    if new.id <> old.id
      or new.role is distinct from old.role
      or new.account_status is distinct from old.account_status
      or new.department_id is distinct from old.department_id
      or new.email is distinct from old.email
      or new.job_title is distinct from old.job_title
    then
      raise exception 'Permission denied: staff members cannot modify their own role, permissions, department, or account status.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_staff_prevent_privilege_escalation on public.staff;
create trigger trg_staff_prevent_privilege_escalation
  before update on public.staff
  for each row execute function public.prevent_self_privilege_escalation();

-- Enable RLS on all tables
alter table public.departments enable row level security;
alter table public.staff enable row level security;
alter table public.verification_requests enable row level security;
alter table public.verification_revisions enable row level security;
alter table public.verification_actions enable row level security;
alter table public.attachments enable row level security;
alter table public.calls enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.audit_logs enable row level security;

-- 1. departments: Readable by active authenticated staff
drop policy if exists "departments_select_active_staff" on public.departments;
create policy "departments_select_active_staff"
  on public.departments for select
  to authenticated
  using (public.is_active_staff());

-- 2. staff: Active staff can view directory; users can update ONLY their own presence/profile image;
--    Administrators manage staff accounts via trusted Edge Function / server-side process.
drop policy if exists "staff_select_active_staff" on public.staff;
create policy "staff_select_active_staff"
  on public.staff for select
  to authenticated
  using (public.is_active_staff());

drop policy if exists "staff_update_own_presence" on public.staff;
create policy "staff_update_own_presence"
  on public.staff for update
  to authenticated
  using (id = auth.uid() and public.is_active_staff())
  with check (id = auth.uid() and public.is_active_staff());

-- 3. verification_requests: Active staff see own/assigned; administrators see all.
--    All state transitions go through trusted SECURITY DEFINER RPCs (Migration 0003).
drop policy if exists "verification_requests_select_authorized" on public.verification_requests;
create policy "verification_requests_select_authorized"
  on public.verification_requests for select
  to authenticated
  using (public.can_access_request(id));

-- 4. verification_revisions: Read-only scoped to authorized request viewers
drop policy if exists "verification_revisions_select_authorized" on public.verification_revisions;
create policy "verification_revisions_select_authorized"
  on public.verification_revisions for select
  to authenticated
  using (public.can_access_request(request_id));

-- 5. verification_actions: Read-only scoped to authorized request viewers
drop policy if exists "verification_actions_select_authorized" on public.verification_actions;
create policy "verification_actions_select_authorized"
  on public.verification_actions for select
  to authenticated
  using (public.can_access_request(request_id));

-- 6. attachments: Access strictly matches associated verification request
drop policy if exists "attachments_select_authorized" on public.attachments;
create policy "attachments_select_authorized"
  on public.attachments for select
  to authenticated
  using (public.can_access_request(request_id));

drop policy if exists "attachments_insert_authorized" on public.attachments;
create policy "attachments_insert_authorized"
  on public.attachments for insert
  to authenticated
  with check (
    uploaded_by = auth.uid()
    and public.can_access_request(request_id)
  );

drop policy if exists "attachments_delete_draft_or_admin" on public.attachments;
create policy "attachments_delete_draft_or_admin"
  on public.attachments for delete
  to authenticated
  using (
    public.is_active_staff()
    and (
      public.current_staff_role() = 'administrator'
      or (
        uploaded_by = auth.uid()
        and exists (
          select 1 from public.verification_requests vr
          where vr.id = request_id and vr.status = 'Draft' and vr.requester_id = auth.uid()
        )
      )
    )
  );

-- 7. calls: Participants see their own calls; administrators can audit centre call logs
drop policy if exists "calls_select_participant_or_admin" on public.calls;
create policy "calls_select_participant_or_admin"
  on public.calls for select
  to authenticated
  using (
    public.is_active_staff()
    and (
      caller_id = auth.uid()
      or receiver_id = auth.uid()
      or public.current_staff_role() = 'administrator'
    )
  );

drop policy if exists "calls_insert_caller" on public.calls;
create policy "calls_insert_caller"
  on public.calls for insert
  to authenticated
  with check (
    public.is_active_staff()
    and caller_id = auth.uid()
    and caller_id <> receiver_id
  );

-- 8. notifications: Strictly scoped to recipient_id = auth.uid() (even admins cannot view others' inbox)
drop policy if exists "notifications_select_recipient_only" on public.notifications;
create policy "notifications_select_recipient_only"
  on public.notifications for select
  to authenticated
  using (public.is_active_staff() and recipient_id = auth.uid());

drop policy if exists "notifications_update_read_recipient_only" on public.notifications;
create policy "notifications_update_read_recipient_only"
  on public.notifications for update
  to authenticated
  using (public.is_active_staff() and recipient_id = auth.uid())
  with check (public.is_active_staff() and recipient_id = auth.uid());

drop policy if exists "notifications_delete_recipient_only" on public.notifications;
create policy "notifications_delete_recipient_only"
  on public.notifications for delete
  to authenticated
  using (public.is_active_staff() and recipient_id = auth.uid());

-- Supporting: notification_preferences strictly scoped to staff_id = auth.uid()
drop policy if exists "notification_preferences_own_only" on public.notification_preferences;
create policy "notification_preferences_own_only"
  on public.notification_preferences for all
  to authenticated
  using (public.is_active_staff() and staff_id = auth.uid())
  with check (public.is_active_staff() and staff_id = auth.uid());

-- 9. audit_logs: Administrators may read; NO client role may insert/update/delete directly
drop policy if exists "audit_logs_select_admin_only" on public.audit_logs;
create policy "audit_logs_select_admin_only"
  on public.audit_logs for select
  to authenticated
  using (public.current_staff_role() = 'administrator');
