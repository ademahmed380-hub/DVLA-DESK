-- Migration 0001: DVLA Desk Initial Schema (Dome Ultra DVLA Centre Pilot)
-- Creates all 9 core tables + notification_preferences, indexes, constraints,
-- reference sequence, and immutability triggers.

create extension if not exists pgcrypto;

-- 1. departments
create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null unique,
  description text not null default '',
  office_name text not null default 'Dome Ultra DVLA Centre',
  created_at timestamptz not null default now()
);

-- Seed the Dome Ultra DVLA Centre's operational departments (structural metadata only)
insert into public.departments (code, name, description, office_name)
values
  ('ROAD', 'Roadworthiness Unit', 'Roadworthiness inspection and certification', 'Dome Ultra DVLA Centre'),
  ('INSP', 'Vehicle Inspection', 'Vehicle inspection and technical checks', 'Dome Ultra DVLA Centre'),
  ('VIREG', 'Vehicle Inspection & Registration', 'Vehicle inspection and registration services', 'Dome Ultra DVLA Centre'),
  ('RECP', 'Reception', 'Registration reception and customer service', 'Dome Ultra DVLA Centre'),
  ('LICR', 'Licensing & Records', 'Licensing services and records management', 'Dome Ultra DVLA Centre'),
  ('BIO', 'Biometric Capture Unit', 'Biometric enrolment and capture', 'Dome Ultra DVLA Centre'),
  ('PEXT', 'Physical Examination & Eye Test', 'Physical examination and eye testing', 'Dome Ultra DVLA Centre'),
  ('FIN', 'Finance & Accounts', 'Finance, payments, and accounts', 'Dome Ultra DVLA Centre'),
  ('HR', 'Human Resource', 'Human resource and staff administration', 'Dome Ultra DVLA Centre')
on conflict (name) do nothing;

-- 2. staff (linked 1:1 to Supabase Auth user)
create table if not exists public.staff (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  username text unique,
  email text not null unique,
  department_id uuid not null references public.departments(id),
  role text not null check (role in ('administrator', 'staff', 'verifier')),
  job_title text not null default 'Desk Officer',
  account_status text not null default 'Active' check (account_status in ('Active', 'Suspended')),
  presence text not null default 'Offline' check (presence in ('Online', 'Busy', 'Away', 'Offline')),
  extension text not null default '100',
  avatar_color text not null default '#0C2340',
  profile_image text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_staff_department_id on public.staff(department_id);
create index if not exists idx_staff_role_status on public.staff(role, account_status);

-- 3. verification_requests
create sequence if not exists public.verification_ref_seq start with 1001 increment by 1;

create or replace function public.generate_verification_reference()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  seq_val bigint;
begin
  seq_val := nextval('public.verification_ref_seq');
  return 'DUL-' || extract(year from now())::int::text || '-' || lpad(seq_val::text, 4, '0');
end;
$$;

create table if not exists public.verification_requests (
  id uuid primary key default gen_random_uuid(),
  reference_number text not null unique default public.generate_verification_reference(),
  requester_id uuid not null references public.staff(id),
  assigned_verifier_id uuid not null references public.staff(id),
  category text not null check (
    category in ('Vehicle Registration', 'Ownership Transfer', 'Roadworthy', 'Other')
  ),
  registration_number text not null default '',
  chassis_number text not null default '',
  transaction_reference text not null default '',
  description text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  status text not null default 'Pending Verification' check (
    status in ('Draft', 'Pending Verification', 'Correction Required', 'Approved')
  ),
  current_revision integer not null default 1,
  submitted_at timestamptz not null default now(),
  decided_at timestamptz,
  latest_decision_comments text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_verif_req_requester on public.verification_requests(requester_id);
create index if not exists idx_verif_req_verifier on public.verification_requests(assigned_verifier_id);
create index if not exists idx_verif_req_status on public.verification_requests(status);
create index if not exists idx_verif_req_created_at on public.verification_requests(created_at desc);

-- 4. verification_revisions (immutable snapshot per submission/decision/reassignment)
create table if not exists public.verification_revisions (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.verification_requests(id) on delete cascade,
  revision_number integer not null check (revision_number >= 1),
  action text not null default 'Submitted',
  submitted_data jsonb not null default '{}'::jsonb,
  changed_by uuid not null references public.staff(id),
  change_reason text not null default '',
  previous_verifier_id uuid references public.staff(id),
  new_verifier_id uuid references public.staff(id),
  status_after text not null default 'Pending Verification',
  created_at timestamptz not null default now(),
  unique (request_id, revision_number)
);

create index if not exists idx_verif_rev_request_id on public.verification_revisions(request_id, revision_number);

-- 5. verification_actions (immutable action ledger)
create table if not exists public.verification_actions (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.verification_requests(id) on delete cascade,
  revision_id uuid references public.verification_revisions(id),
  actor_id uuid not null references public.staff(id),
  action_type text not null check (
    action_type in (
      'Created Draft',
      'Submitted',
      'Approved',
      'Correction Requested',
      'Verification Comment',
      'Resubmitted',
      'Reassigned'
    )
  ),
  comments text not null default '',
  previous_verifier_id uuid references public.staff(id),
  new_verifier_id uuid references public.staff(id),
  status_after text not null default 'Pending Verification',
  created_at timestamptz not null default now()
);

create index if not exists idx_verif_actions_request_id on public.verification_actions(request_id, created_at);

-- 6. attachments (metadata for private dvla-attachments storage bucket)
create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.verification_requests(id) on delete cascade,
  revision_id uuid references public.verification_revisions(id),
  uploaded_by uuid not null references public.staff(id),
  storage_path text not null unique,
  file_name text not null,
  file_type text not null,
  attachment_type text not null default 'document' check (attachment_type in ('photo', 'document')),
  size_bytes bigint not null default 0 check (size_bytes >= 0 and size_bytes <= 10485760),
  created_at timestamptz not null default now()
);

create index if not exists idx_attachments_request_id on public.attachments(request_id);

-- 7. calls
create table if not exists public.calls (
  id uuid primary key default gen_random_uuid(),
  caller_id uuid not null references public.staff(id),
  receiver_id uuid not null references public.staff(id),
  related_request_id uuid references public.verification_requests(id) on delete set null,
  call_status text not null check (
    call_status in ('Ended', 'Rejected', 'Missed', 'Cancelled', 'Unavailable', 'Failed')
  ),
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  had_screen_share boolean not null default false,
  failure_reason text,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);

create index if not exists idx_calls_participants on public.calls(caller_id, receiver_id, started_at desc);

-- 8. notifications
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.staff(id) on delete cascade,
  sender_id uuid references public.staff(id),
  title text not null,
  message text not null,
  notification_type text not null check (
    notification_type in (
      'assignment',
      'submission',
      'approval',
      'correction',
      'reassignment',
      'incoming_call',
      'missed_call',
      'announcement'
    )
  ),
  related_request_id uuid references public.verification_requests(id) on delete set null,
  request_reference text,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_recipient on public.notifications(recipient_id, is_read, created_at desc);

-- Supporting table: notification_preferences
create table if not exists public.notification_preferences (
  staff_id uuid primary key references public.staff(id) on delete cascade,
  in_app_enabled boolean not null default true,
  sound_alerts_enabled boolean not null default true,
  incoming_call_alerts_enabled boolean not null default true,
  browser_notifications_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

-- 9. audit_logs (append-only immutable trail)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references public.staff(id),
  action text not null,
  entity_type text not null,
  entity_id text not null,
  target_ref text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created_at on public.audit_logs(created_at desc);
create index if not exists idx_audit_logs_entity on public.audit_logs(entity_type, entity_id);

-- Shared updated_at trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_staff_updated_at on public.staff;
create trigger trg_staff_updated_at
  before update on public.staff
  for each row execute function public.set_updated_at();

drop trigger if exists trg_verif_req_updated_at on public.verification_requests;
create trigger trg_verif_req_updated_at
  before update on public.verification_requests
  for each row execute function public.set_updated_at();

-- Immutability trigger for audit & verification history tables
create or replace function public.prevent_immutable_history_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'DVLA Desk compliance rule: % records are immutable and cannot be updated or deleted.', tg_table_name;
end;
$$;

drop trigger if exists trg_verif_revisions_immutable on public.verification_revisions;
create trigger trg_verif_revisions_immutable
  before update or delete on public.verification_revisions
  for each row execute function public.prevent_immutable_history_mutation();

drop trigger if exists trg_verif_actions_immutable on public.verification_actions;
create trigger trg_verif_actions_immutable
  before update or delete on public.verification_actions
  for each row execute function public.prevent_immutable_history_mutation();

drop trigger if exists trg_audit_logs_immutable on public.audit_logs;
create trigger trg_audit_logs_immutable
  before update or delete on public.audit_logs
  for each row execute function public.prevent_immutable_history_mutation();
