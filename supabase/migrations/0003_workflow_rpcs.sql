-- Migration 0003: Atomic Transactional Workflow Functions (SECURITY DEFINER RPCs)
-- Ensures request creation, revision history, action ledger, notifications, and
-- audit_logs stay consistent inside single database transactions.

-- 1. Create / Save Draft / Submit Verification Request
create or replace function public.rpc_submit_verification_request(
  p_request_id uuid default null,
  p_category text default 'Vehicle Registration',
  p_registration_number text default '',
  p_chassis_number text default '',
  p_transaction_reference text default '',
  p_description text default '',
  p_metadata jsonb default '{}'::jsonb,
  p_assigned_verifier_id uuid default null,
  p_as_draft boolean default false
)
returns public.verification_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.staff%rowtype;
  v_verifier public.staff%rowtype;
  v_req public.verification_requests%rowtype;
  v_rev_id uuid;
  v_next_rev integer;
  v_target_status text;
  v_action_type text;
  v_comment text;
  v_snapshot jsonb;
begin
  select * into v_actor from public.staff where id = auth.uid() and account_status = 'Active';
  if not found then
    raise exception 'Authentication required: active staff account not found.';
  end if;

  if p_assigned_verifier_id is null then
    raise exception 'An assigned verifier must be selected.';
  end if;

  select * into v_verifier
  from public.staff
  where id = p_assigned_verifier_id and account_status = 'Active';
  if not found then
    raise exception 'Assigned verifier account is invalid or suspended.';
  end if;

  if not p_as_draft then
    if trim(coalesce(p_transaction_reference, '')) = '' or trim(coalesce(p_description, '')) = '' then
      raise exception 'Transaction reference and verification description are required before submission.';
    end if;
  end if;

  v_target_status := case when p_as_draft then 'Draft' else 'Pending Verification' end;
  v_action_type := case when p_as_draft then 'Created Draft' else 'Submitted' end;
  v_comment := case
    when p_as_draft then 'Saved as draft prior to submission.'
    else 'Submitted ' || p_category || ' verification request.'
  end;

  v_snapshot := jsonb_build_object(
    'category', p_category,
    'vehicleRegistrationNumber', coalesce(p_registration_number, ''),
    'chassisNumber', coalesce(p_chassis_number, ''),
    'transactionReference', coalesce(p_transaction_reference, ''),
    'description', coalesce(p_description, ''),
    'metadata', coalesce(p_metadata, '{}'::jsonb)
  );

  if p_request_id is not null then
    select * into v_req from public.verification_requests where id = p_request_id for update;
    if not found then
      raise exception 'Draft verification request not found.';
    end if;
    if v_req.status <> 'Draft' then
      raise exception 'Only Draft requests can be edited via submission draft update.';
    end if;
    if v_req.requester_id <> v_actor.id and v_actor.role <> 'administrator' then
      raise exception 'Permission denied to update this draft.';
    end if;

    v_next_rev := v_req.current_revision + 1;

    update public.verification_requests
    set category = p_category,
        registration_number = coalesce(p_registration_number, ''),
        chassis_number = coalesce(p_chassis_number, ''),
        transaction_reference = coalesce(p_transaction_reference, ''),
        description = coalesce(p_description, ''),
        metadata = coalesce(p_metadata, '{}'::jsonb),
        assigned_verifier_id = p_assigned_verifier_id,
        status = v_target_status,
        current_revision = v_next_rev,
        submitted_at = now()
    where id = v_req.id
    returning * into v_req;
  else
    v_next_rev := 1;
    insert into public.verification_requests (
      requester_id,
      assigned_verifier_id,
      category,
      registration_number,
      chassis_number,
      transaction_reference,
      description,
      metadata,
      status,
      current_revision,
      submitted_at
    )
    values (
      v_actor.id,
      p_assigned_verifier_id,
      p_category,
      coalesce(p_registration_number, ''),
      coalesce(p_chassis_number, ''),
      coalesce(p_transaction_reference, ''),
      coalesce(p_description, ''),
      coalesce(p_metadata, '{}'::jsonb),
      v_target_status,
      1,
      now()
    )
    returning * into v_req;
  end if;

  insert into public.verification_revisions (
    request_id, revision_number, action, submitted_data, changed_by, change_reason, new_verifier_id, status_after
  )
  values (
    v_req.id, v_next_rev, v_action_type, v_snapshot, v_actor.id, v_comment, v_verifier.id, v_target_status
  )
  returning id into v_rev_id;

  insert into public.verification_actions (
    request_id, revision_id, actor_id, action_type, comments, new_verifier_id, status_after
  )
  values (
    v_req.id, v_rev_id, v_actor.id, v_action_type, v_comment, v_verifier.id, v_target_status
  );

  if not p_as_draft then
    -- Notify submitter
    insert into public.notifications (
      recipient_id, sender_id, title, message, notification_type, related_request_id, request_reference
    )
    values (
      v_actor.id,
      v_actor.id,
      'Request submitted: ' || v_req.reference_number,
      'Your ' || v_req.category || ' request was submitted to ' || v_verifier.full_name || ' for verification.',
      'submission',
      v_req.id,
      v_req.reference_number
    );

    -- Notify assigned verifier
    if v_verifier.id <> v_actor.id then
      insert into public.notifications (
        recipient_id, sender_id, title, message, notification_type, related_request_id, request_reference
      )
      values (
        v_verifier.id,
        v_actor.id,
        'New verification assigned: ' || v_req.reference_number,
        v_actor.full_name || ' assigned ' || v_req.category || ' (' || coalesce(nullif(v_req.registration_number, ''), v_req.reference_number) || ') for your verification.',
        'assignment',
        v_req.id,
        v_req.reference_number
      );
    end if;

    insert into public.audit_logs (actor_id, action, entity_type, entity_id, target_ref, details)
    values (
      v_actor.id,
      'Request Submitted',
      'verification_requests',
      v_req.id::text,
      v_req.reference_number,
      jsonb_build_object('category', v_req.category, 'assigned_verifier_id', v_verifier.id, 'assigned_verifier_name', v_verifier.full_name)
    );
  end if;

  return v_req;
end;
$$;

-- 2. Approve Verification (Assigned Verifier Only)
create or replace function public.rpc_approve_verification(
  p_request_id uuid,
  p_comments text default ''
)
returns public.verification_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.staff%rowtype;
  v_req public.verification_requests%rowtype;
  v_next_rev integer;
  v_rev_id uuid;
  v_action_id uuid;
  v_comment text;
  v_snapshot jsonb;
begin
  select * into v_actor from public.staff where id = auth.uid() and account_status = 'Active';
  if not found then
    raise exception 'Authentication required: active staff account not found.';
  end if;

  select * into v_req from public.verification_requests where id = p_request_id for update;
  if not found then
    raise exception 'Verification request not found.';
  end if;

  if v_req.status <> 'Pending Verification' then
    raise exception 'Only requests in Pending Verification status can be approved.';
  end if;

  if v_req.assigned_verifier_id <> v_actor.id then
    raise exception 'Permission denied: only the assigned verifier may approve this request.';
  end if;

  v_comment := coalesce(nullif(trim(p_comments), ''), 'Verification details and attachments confirmed as accurate.');
  v_next_rev := v_req.current_revision + 1;
  v_snapshot := jsonb_build_object(
    'category', v_req.category,
    'vehicleRegistrationNumber', v_req.registration_number,
    'chassisNumber', v_req.chassis_number,
    'transactionReference', v_req.transaction_reference,
    'description', v_req.description,
    'metadata', v_req.metadata
  );

  update public.verification_requests
  set status = 'Approved',
      current_revision = v_next_rev,
      decided_at = now(),
      latest_decision_comments = v_comment
  where id = v_req.id
  returning * into v_req;

  insert into public.verification_revisions (
    request_id, revision_number, action, submitted_data, changed_by, change_reason, status_after
  )
  values (
    v_req.id, v_next_rev, 'Approved', v_snapshot, v_actor.id, v_comment, 'Approved'
  )
  returning id into v_rev_id;

  insert into public.verification_actions (
    request_id, revision_id, actor_id, action_type, comments, status_after
  )
  values (
    v_req.id, v_rev_id, v_actor.id, 'Approved', v_comment, 'Approved'
  )
  returning id into v_action_id;

  insert into public.notifications (
    recipient_id, sender_id, title, message, notification_type, related_request_id, request_reference
  )
  values (
    v_req.requester_id,
    v_actor.id,
    'Verification approved: ' || v_req.reference_number,
    v_actor.full_name || ' confirmed and approved ' || v_req.category || '.',
    'approval',
    v_req.id,
    v_req.reference_number
  );

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, target_ref, details)
  values (
    v_actor.id,
    'Verification Approved',
    'verification_actions',
    v_action_id::text,
    v_req.reference_number,
    jsonb_build_object('comments', v_comment, 'request_id', v_req.id)
  );

  return v_req;
end;
$$;

-- 3. Request Corrections (Assigned Verifier Only)
create or replace function public.rpc_request_correction(
  p_request_id uuid,
  p_comments text
)
returns public.verification_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.staff%rowtype;
  v_req public.verification_requests%rowtype;
  v_next_rev integer;
  v_rev_id uuid;
  v_action_id uuid;
  v_comment text;
  v_snapshot jsonb;
begin
  select * into v_actor from public.staff where id = auth.uid() and account_status = 'Active';
  if not found then
    raise exception 'Authentication required: active staff account not found.';
  end if;

  v_comment := trim(coalesce(p_comments, ''));
  if v_comment = '' then
    raise exception 'Correction instructions are required.';
  end if;

  select * into v_req from public.verification_requests where id = p_request_id for update;
  if not found then
    raise exception 'Verification request not found.';
  end if;

  if v_req.status <> 'Pending Verification' then
    raise exception 'Corrections can only be requested while verification is pending.';
  end if;

  if v_req.assigned_verifier_id <> v_actor.id then
    raise exception 'Permission denied: only the assigned verifier may request corrections.';
  end if;

  v_next_rev := v_req.current_revision + 1;
  v_snapshot := jsonb_build_object(
    'category', v_req.category,
    'vehicleRegistrationNumber', v_req.registration_number,
    'chassisNumber', v_req.chassis_number,
    'transactionReference', v_req.transaction_reference,
    'description', v_req.description,
    'metadata', v_req.metadata
  );

  update public.verification_requests
  set status = 'Correction Required',
      current_revision = v_next_rev,
      decided_at = now(),
      latest_decision_comments = v_comment
  where id = v_req.id
  returning * into v_req;

  insert into public.verification_revisions (
    request_id, revision_number, action, submitted_data, changed_by, change_reason, status_after
  )
  values (
    v_req.id, v_next_rev, 'Correction Requested', v_snapshot, v_actor.id, v_comment, 'Correction Required'
  )
  returning id into v_rev_id;

  insert into public.verification_actions (
    request_id, revision_id, actor_id, action_type, comments, status_after
  )
  values (
    v_req.id, v_rev_id, v_actor.id, 'Correction Requested', v_comment, 'Correction Required'
  )
  returning id into v_action_id;

  insert into public.notifications (
    recipient_id, sender_id, title, message, notification_type, related_request_id, request_reference
  )
  values (
    v_req.requester_id,
    v_actor.id,
    'Correction requested: ' || v_req.reference_number,
    v_actor.full_name || ': ' || v_comment,
    'correction',
    v_req.id,
    v_req.reference_number
  );

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, target_ref, details)
  values (
    v_actor.id,
    'Correction Requested',
    'verification_actions',
    v_action_id::text,
    v_req.reference_number,
    jsonb_build_object('comments', v_comment, 'request_id', v_req.id)
  );

  return v_req;
end;
$$;

-- 4. Add Official Verification Comment (Assigned Verifier Only)
create or replace function public.rpc_add_verification_comment(
  p_request_id uuid,
  p_comments text
)
returns public.verification_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.staff%rowtype;
  v_req public.verification_requests%rowtype;
  v_next_rev integer;
  v_rev_id uuid;
  v_action_id uuid;
  v_comment text;
  v_snapshot jsonb;
begin
  select * into v_actor from public.staff where id = auth.uid() and account_status = 'Active';
  if not found then
    raise exception 'Authentication required: active staff account not found.';
  end if;

  v_comment := trim(coalesce(p_comments, ''));
  if v_comment = '' then
    raise exception 'Verification comment cannot be empty.';
  end if;

  select * into v_req from public.verification_requests where id = p_request_id for update;
  if not found then
    raise exception 'Verification request not found.';
  end if;

  if v_req.status = 'Draft' then
    raise exception 'Cannot add verification comments to an unsubmitted draft.';
  end if;

  if v_req.assigned_verifier_id <> v_actor.id then
    raise exception 'Permission denied: only the assigned verifier can record official comments.';
  end if;

  v_next_rev := v_req.current_revision + 1;
  v_snapshot := jsonb_build_object(
    'category', v_req.category,
    'vehicleRegistrationNumber', v_req.registration_number,
    'chassisNumber', v_req.chassis_number,
    'transactionReference', v_req.transaction_reference,
    'description', v_req.description,
    'metadata', v_req.metadata
  );

  update public.verification_requests
  set current_revision = v_next_rev
  where id = v_req.id
  returning * into v_req;

  insert into public.verification_revisions (
    request_id, revision_number, action, submitted_data, changed_by, change_reason, status_after
  )
  values (
    v_req.id, v_next_rev, 'Verification Comment', v_snapshot, v_actor.id, v_comment, v_req.status
  )
  returning id into v_rev_id;

  insert into public.verification_actions (
    request_id, revision_id, actor_id, action_type, comments, status_after
  )
  values (
    v_req.id, v_rev_id, v_actor.id, 'Verification Comment', v_comment, v_req.status
  )
  returning id into v_action_id;

  insert into public.notifications (
    recipient_id, sender_id, title, message, notification_type, related_request_id, request_reference
  )
  values (
    v_req.requester_id,
    v_actor.id,
    'Verifier comment added: ' || v_req.reference_number,
    v_actor.full_name || ': ' || v_comment,
    'assignment',
    v_req.id,
    v_req.reference_number
  );

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, target_ref, details)
  values (
    v_actor.id,
    'Verification Comment',
    'verification_actions',
    v_action_id::text,
    v_req.reference_number,
    jsonb_build_object('comments', v_comment, 'request_id', v_req.id)
  );

  return v_req;
end;
$$;

-- 5. Resubmit Request After Corrections (Requester or Administrator)
create or replace function public.rpc_resubmit_verification(
  p_request_id uuid,
  p_description text,
  p_registration_number text default null,
  p_chassis_number text default null,
  p_transaction_reference text default null,
  p_resubmit_comment text default ''
)
returns public.verification_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.staff%rowtype;
  v_req public.verification_requests%rowtype;
  v_next_rev integer;
  v_rev_id uuid;
  v_action_id uuid;
  v_comment text;
  v_snapshot jsonb;
begin
  select * into v_actor from public.staff where id = auth.uid() and account_status = 'Active';
  if not found then
    raise exception 'Authentication required: active staff account not found.';
  end if;

  v_comment := trim(coalesce(p_resubmit_comment, ''));
  if v_comment = '' then
    raise exception 'Provide a summary of the corrections made before resubmitting.';
  end if;

  select * into v_req from public.verification_requests where id = p_request_id for update;
  if not found then
    raise exception 'Verification request not found.';
  end if;

  if v_req.status <> 'Correction Required' then
    raise exception 'Only requests marked Correction Required can be resubmitted.';
  end if;

  if v_req.requester_id <> v_actor.id and v_actor.role <> 'administrator' then
    raise exception 'Permission denied: only the submitting officer or an administrator can resubmit corrections.';
  end if;

  v_next_rev := v_req.current_revision + 1;

  update public.verification_requests
  set status = 'Pending Verification',
      current_revision = v_next_rev,
      description = coalesce(nullif(trim(p_description), ''), v_req.description),
      registration_number = coalesce(p_registration_number, v_req.registration_number),
      chassis_number = coalesce(upper(trim(p_chassis_number)), v_req.chassis_number),
      transaction_reference = coalesce(nullif(trim(p_transaction_reference), ''), v_req.transaction_reference)
  where id = v_req.id
  returning * into v_req;

  v_snapshot := jsonb_build_object(
    'category', v_req.category,
    'vehicleRegistrationNumber', v_req.registration_number,
    'chassisNumber', v_req.chassis_number,
    'transactionReference', v_req.transaction_reference,
    'description', v_req.description,
    'metadata', v_req.metadata
  );

  insert into public.verification_revisions (
    request_id, revision_number, action, submitted_data, changed_by, change_reason, status_after
  )
  values (
    v_req.id, v_next_rev, 'Resubmitted', v_snapshot, v_actor.id, v_comment, 'Pending Verification'
  )
  returning id into v_rev_id;

  insert into public.verification_actions (
    request_id, revision_id, actor_id, action_type, comments, status_after
  )
  values (
    v_req.id, v_rev_id, v_actor.id, 'Resubmitted', v_comment, 'Pending Verification'
  )
  returning id into v_action_id;

  insert into public.notifications (
    recipient_id, sender_id, title, message, notification_type, related_request_id, request_reference
  )
  values (
    v_req.assigned_verifier_id,
    v_actor.id,
    'Resubmitted for verification: ' || v_req.reference_number,
    v_actor.full_name || ' updated and resubmitted ' || v_req.reference_number || ': ' || v_comment,
    'assignment',
    v_req.id,
    v_req.reference_number
  );

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, target_ref, details)
  values (
    v_actor.id,
    'Request Resubmitted',
    'verification_actions',
    v_action_id::text,
    v_req.reference_number,
    jsonb_build_object('comments', v_comment, 'request_id', v_req.id)
  );

  return v_req;
end;
$$;

-- 6. Reassign Request (Administrator Only)
create or replace function public.rpc_reassign_verification(
  p_request_id uuid,
  p_new_verifier_id uuid,
  p_reason text
)
returns public.verification_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.staff%rowtype;
  v_new_verifier public.staff%rowtype;
  v_old_verifier public.staff%rowtype;
  v_req public.verification_requests%rowtype;
  v_next_rev integer;
  v_rev_id uuid;
  v_action_id uuid;
  v_reason text;
  v_message text;
  v_snapshot jsonb;
begin
  select * into v_actor from public.staff where id = auth.uid() and account_status = 'Active';
  if not found or v_actor.role <> 'administrator' then
    raise exception 'Permission denied: only an active Centre Administrator can reassign verification requests.';
  end if;

  v_reason := trim(coalesce(p_reason, ''));
  if v_reason = '' then
    raise exception 'Administrative reason for reassignment is required.';
  end if;

  select * into v_req from public.verification_requests where id = p_request_id for update;
  if not found then
    raise exception 'Verification request not found.';
  end if;

  if v_req.status in ('Approved', 'Draft') then
    raise exception 'Requests in % status cannot be reassigned.', v_req.status;
  end if;

  if v_req.assigned_verifier_id = p_new_verifier_id then
    raise exception 'Select a different verifier to reassign.';
  end if;

  select * into v_new_verifier from public.staff where id = p_new_verifier_id and account_status = 'Active';
  if not found then
    raise exception 'Selected verifier account is invalid or suspended.';
  end if;

  select * into v_old_verifier from public.staff where id = v_req.assigned_verifier_id;

  v_next_rev := v_req.current_revision + 1;
  v_message := 'Reassigned from ' || coalesce(v_old_verifier.full_name, 'Previous Verifier') || ' to ' || v_new_verifier.full_name || '. Reason: ' || v_reason;
  v_snapshot := jsonb_build_object(
    'category', v_req.category,
    'vehicleRegistrationNumber', v_req.registration_number,
    'chassisNumber', v_req.chassis_number,
    'transactionReference', v_req.transaction_reference,
    'description', v_req.description,
    'metadata', v_req.metadata
  );

  update public.verification_requests
  set assigned_verifier_id = v_new_verifier.id,
      current_revision = v_next_rev
  where id = v_req.id
  returning * into v_req;

  insert into public.verification_revisions (
    request_id, revision_number, action, submitted_data, changed_by, change_reason, previous_verifier_id, new_verifier_id, status_after
  )
  values (
    v_req.id, v_next_rev, 'Reassigned', v_snapshot, v_actor.id, v_message, v_old_verifier.id, v_new_verifier.id, v_req.status
  )
  returning id into v_rev_id;

  insert into public.verification_actions (
    request_id, revision_id, actor_id, action_type, comments, previous_verifier_id, new_verifier_id, status_after
  )
  values (
    v_req.id, v_rev_id, v_actor.id, 'Reassigned', v_message, v_old_verifier.id, v_new_verifier.id, v_req.status
  )
  returning id into v_action_id;

  insert into public.notifications (
    recipient_id, sender_id, title, message, notification_type, related_request_id, request_reference
  )
  values (
    v_new_verifier.id,
    v_actor.id,
    'Reassigned verification: ' || v_req.reference_number,
    'Centre Administration reassigned ' || v_req.reference_number || ' to you. Note: ' || v_reason,
    'reassignment',
    v_req.id,
    v_req.reference_number
  );

  if v_old_verifier.id is not null and v_old_verifier.id <> v_actor.id then
    insert into public.notifications (
      recipient_id, sender_id, title, message, notification_type, related_request_id, request_reference
    )
    values (
      v_old_verifier.id,
      v_actor.id,
      'Request reassigned: ' || v_req.reference_number,
      v_req.reference_number || ' was reassigned to ' || v_new_verifier.full_name || '. Note: ' || v_reason,
      'reassignment',
      v_req.id,
      v_req.reference_number
    );
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, target_ref, details)
  values (
    v_actor.id,
    'Request Reassigned',
    'verification_actions',
    v_action_id::text,
    v_req.reference_number,
    jsonb_build_object('previous_verifier_id', v_old_verifier.id, 'new_verifier_id', v_new_verifier.id, 'reason', v_reason)
  );

  return v_req;
end;
$$;

-- 7. Publish Administrator Announcement (Administrator Only)
create or replace function public.rpc_publish_announcement(
  p_title text,
  p_message text,
  p_target_scope text default 'all_active',
  p_target_department_id uuid default null,
  p_target_staff_id uuid default null,
  p_related_request_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor public.staff%rowtype;
  v_req_ref text;
  v_count integer := 0;
begin
  select * into v_actor from public.staff where id = auth.uid() and account_status = 'Active';
  if not found or v_actor.role <> 'administrator' then
    raise exception 'Permission denied: only Centre Administrators may publish staff announcements.';
  end if;

  if trim(coalesce(p_title, '')) = '' or trim(coalesce(p_message, '')) = '' then
    raise exception 'Announcement title and message are required.';
  end if;

  if p_related_request_id is not null then
    select reference_number into v_req_ref from public.verification_requests where id = p_related_request_id;
  end if;

  insert into public.notifications (
    recipient_id, sender_id, title, message, notification_type, related_request_id, request_reference
  )
  select
    s.id,
    v_actor.id,
    trim(p_title),
    trim(p_message),
    'announcement',
    p_related_request_id,
    v_req_ref
  from public.staff s
  where s.account_status = 'Active'
    and (
      p_target_scope = 'all_active'
      or (p_target_scope = 'department' and s.department_id = p_target_department_id)
      or (p_target_scope = 'staff_member' and s.id = p_target_staff_id)
    );

  get diagnostics v_count = row_count;

  if v_count = 0 then
    raise exception 'No active staff accounts matched the selected announcement audience.';
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, target_ref, details)
  values (
    v_actor.id,
    'Announcement Sent',
    'notifications',
    coalesce(p_related_request_id::text, p_target_scope),
    coalesce(v_req_ref, p_target_scope),
    jsonb_build_object('title', trim(p_title), 'recipient_count', v_count, 'target_scope', p_target_scope)
  );

  return v_count;
end;
$$;
