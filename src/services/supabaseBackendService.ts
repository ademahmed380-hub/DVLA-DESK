import type { RealtimeChannel } from '@supabase/supabase-js';
import { SUPABASE_CONFIGURED, getSupabaseClient } from '../lib/supabaseClient';
import type {
  ActivityLogEntry,
  CallHistoryItem,
  CallStatus,
  CanonicalStaffRole,
  Department,
  NotificationItem,
  NotificationKind,
  NotificationPreferences,
  RequestCategory,
  RequestStatus,
  StaffDepartment,
  StaffMember,
  StaffPresence,
  VerificationAction,
  VerificationActionType,
  VerificationAttachment,
  VerificationRequest,
  VerificationRevision,
  VerificationRevisionSnapshot,
} from '../types';

const DEPARTMENT_DISPLAY_ORDER: StaffDepartment[] = [
  'Roadworthiness Unit',
  'Vehicle Inspection',
  'Vehicle Inspection & Registration',
  'Reception',
  'Licensing & Records',
  'Biometric Capture Unit',
  'Physical Examination & Eye Test',
  'Finance & Accounts',
  'Human Resource',
];
import { isAdministrator } from './permissions';
import { getDefaultNotificationPreferences } from './notificationService';
import {
  DVLA_ATTACHMENTS_BUCKET,
  formatFileSize,
  getSignedAttachmentUrls,
  uploadAttachmentsToSupabase,
} from './storageService';
import { mapStaffRowToMember, type SupabaseStaffRow } from './supabaseAuthService';
import type { CreateRequestInput } from './verificationService';

interface DbDepartmentRow {
  id: string;
  code: string;
  name: StaffDepartment;
  office_name: string;
  created_at: string;
}

interface DbVerificationRequestRow {
  id: string;
  reference_number: string;
  requester_id: string;
  assigned_verifier_id: string;
  category: RequestCategory;
  registration_number: string;
  chassis_number: string;
  transaction_reference: string;
  description: string;
  metadata: Record<string, unknown> | null;
  status: RequestStatus;
  current_revision: number;
  submitted_at: string;
  decided_at: string | null;
  latest_decision_comments: string | null;
}

interface DbRevisionRow {
  id: string;
  request_id: string;
  revision_number: number;
  action: VerificationActionType;
  submitted_data: Record<string, unknown> | null;
  changed_by: string;
  change_reason: string;
  previous_verifier_id: string | null;
  new_verifier_id: string | null;
  status_after: RequestStatus;
  created_at: string;
}

interface DbActionRow {
  id: string;
  request_id: string;
  revision_id: string | null;
  actor_id: string;
  action_type: VerificationActionType;
  comments: string;
  previous_verifier_id: string | null;
  new_verifier_id: string | null;
  status_after: RequestStatus;
  created_at: string;
}

interface DbAttachmentRow {
  id: string;
  request_id: string;
  revision_id: string | null;
  uploaded_by: string;
  storage_path: string;
  file_name: string;
  file_type: string;
  attachment_type: 'photo' | 'document';
  size_bytes: number;
  created_at: string;
}

interface DbNotificationRow {
  id: string;
  recipient_id: string;
  sender_id: string | null;
  title: string;
  message: string;
  notification_type: NotificationKind;
  related_request_id: string | null;
  request_reference: string | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

interface DbNotificationPreferencesRow {
  staff_id: string;
  in_app_enabled: boolean;
  sound_alerts_enabled: boolean;
  incoming_call_alerts_enabled: boolean;
  browser_notifications_enabled: boolean;
  updated_at: string;
}

interface DbCallRow {
  id: string;
  caller_id: string;
  receiver_id: string;
  related_request_id: string | null;
  call_status: CallStatus;
  duration_seconds: number;
  had_screen_share: boolean;
  failure_reason: string | null;
  started_at: string;
  ended_at: string | null;
}

interface DbAuditLogRow {
  id: string;
  actor_id: string;
  action: ActivityLogEntry['actionType'];
  entity_type: ActivityLogEntry['entityTable'];
  entity_id: string;
  target_ref: string;
  details: Record<string, unknown> | string | null;
  created_at: string;
}

function buildMetadataFromPayload(payload: CreateRequestInput): Record<string, unknown> {
  const meta: Record<string, unknown> = {};
  if (payload.engineNumber) meta.engineNumber = payload.engineNumber;
  if (payload.vehicleMakeModel) meta.vehicleMakeModel = payload.vehicleMakeModel;
  if (payload.customsDeclarationRef) meta.customsDeclarationRef = payload.customsDeclarationRef;
  if (payload.currentOwnerName) meta.currentOwnerName = payload.currentOwnerName;
  if (payload.incomingOwnerName) meta.incomingOwnerName = payload.incomingOwnerName;
  if (payload.transferDeedRef) meta.transferDeedRef = payload.transferDeedRef;
  if (payload.inspectionBay) meta.inspectionBay = payload.inspectionBay;
  if (payload.odometerKm) meta.odometerKm = payload.odometerKm;
  if (payload.brakeEmissionsResult) meta.brakeEmissionsResult = payload.brakeEmissionsResult;
  if (payload.otherSubjectTitle) meta.otherSubjectTitle = payload.otherSubjectTitle;
  return meta;
}

function mapSnapshot(
  raw: Record<string, unknown> | null,
  fallbackCategory: RequestCategory
): VerificationRevisionSnapshot | undefined {
  if (!raw || Object.keys(raw).length === 0) return undefined;
  const meta =
    raw.metadata && typeof raw.metadata === 'object'
      ? (raw.metadata as Record<string, unknown>)
      : {};
  return {
    category: (raw.category as RequestCategory) ?? fallbackCategory,
    vehicleRegistrationNumber: String(raw.vehicleRegistrationNumber ?? ''),
    chassisNumber: String(raw.chassisNumber ?? ''),
    transactionReference: String(raw.transactionReference ?? ''),
    description: String(raw.description ?? ''),
    engineNumber: meta.engineNumber ? String(meta.engineNumber) : undefined,
    vehicleMakeModel: meta.vehicleMakeModel ? String(meta.vehicleMakeModel) : undefined,
    customsDeclarationRef: meta.customsDeclarationRef
      ? String(meta.customsDeclarationRef)
      : undefined,
    currentOwnerName: meta.currentOwnerName ? String(meta.currentOwnerName) : undefined,
    incomingOwnerName: meta.incomingOwnerName ? String(meta.incomingOwnerName) : undefined,
    transferDeedRef: meta.transferDeedRef ? String(meta.transferDeedRef) : undefined,
    inspectionBay: meta.inspectionBay ? String(meta.inspectionBay) : undefined,
    odometerKm: meta.odometerKm ? String(meta.odometerKm) : undefined,
    brakeEmissionsResult: meta.brakeEmissionsResult
      ? (String(meta.brakeEmissionsResult) as 'Pass' | 'Conditional' | '')
      : undefined,
    otherSubjectTitle: meta.otherSubjectTitle ? String(meta.otherSubjectTitle) : undefined,
  };
}

export function mapNotificationRow(
  row: DbNotificationRow,
  staffLookup: Map<string, StaffMember>
): NotificationItem {
  const sender = row.sender_id ? staffLookup.get(row.sender_id) : undefined;
  return {
    id: row.id,
    recipientId: row.recipient_id,
    senderId: row.sender_id ?? undefined,
    senderName: sender?.fullName,
    title: row.title,
    message: row.message,
    requestId: row.related_request_id ?? undefined,
    requestReference: row.request_reference ?? undefined,
    createdAt: row.created_at,
    read: row.is_read,
    readAt: row.read_at ?? undefined,
    kind: row.notification_type,
  };
}

function formatAuditDetails(raw: Record<string, unknown> | string | null): string {
  if (!raw) return '';
  if (typeof raw === 'string') return raw;
  if (typeof raw.comments === 'string') return raw.comments;
  if (typeof raw.reason === 'string') return `Reason: ${raw.reason}`;
  if (typeof raw.title === 'string') {
    return `Announcement "${raw.title}" delivered to ${String(raw.recipient_count ?? '')} staff.`;
  }
  if (typeof raw.full_name === 'string' && typeof raw.role === 'string') {
    return `${raw.full_name} (${raw.role})`;
  }
  return Object.entries(raw)
    .map(([k, v]) => `${k}: ${String(v)}`)
    .join(' · ');
}

export interface HydratedSupabaseWorkspace {
  departments: Department[];
  staff: StaffMember[];
  requests: VerificationRequest[];
  notifications: NotificationItem[];
  notificationPreferences: NotificationPreferences;
  callHistory: CallHistoryItem[];
  activityLogs: ActivityLogEntry[];
}

export async function hydrateSupabaseWorkspace(
  currentUser: StaffMember
): Promise<HydratedSupabaseWorkspace> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase client is not configured.');
  }

  const [
    deptRes,
    staffRes,
    reqRes,
    revRes,
    actionRes,
    attachRes,
    notifRes,
    prefsRes,
    callRes,
    auditRes,
  ] = await Promise.all([
    client.from('departments').select('*').order('name'),
    client.from('staff').select('*, departments(id, name)').order('full_name'),
    client
      .from('verification_requests')
      .select('*')
      .order('submitted_at', { ascending: false }),
    client
      .from('verification_revisions')
      .select('*')
      .order('revision_number', { ascending: true }),
    client
      .from('verification_actions')
      .select('*')
      .order('created_at', { ascending: true }),
    client
      .from('attachments')
      .select('*')
      .order('created_at', { ascending: true }),
    client
      .from('notifications')
      .select('*')
      .eq('recipient_id', currentUser.id)
      .order('created_at', { ascending: false }),
    client
      .from('notification_preferences')
      .select('*')
      .eq('staff_id', currentUser.id)
      .maybeSingle(),
    client
      .from('calls')
      .select('*')
      .order('started_at', { ascending: false })
      .limit(50),
    isAdministrator(currentUser)
      ? client
          .from('audit_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200)
      : Promise.resolve({ data: [] as DbAuditLogRow[], error: null }),
  ]);

  const queryErrors = [
    ['departments', deptRes.error],
    ['staff directory', staffRes.error],
    ['verification requests', reqRes.error],
    ['verification revisions', revRes.error],
    ['verification actions', actionRes.error],
    ['attachments', attachRes.error],
    ['notifications', notifRes.error],
    ['notification preferences', prefsRes.error],
    ['call history', callRes.error],
    ['audit log', auditRes.error],
  ] as const;
  const failedQuery = queryErrors.find(([, error]) => error);
  if (failedQuery) {
    const resource = failedQuery[0];
    const error = failedQuery[1];
    if (error) {
      throw new Error(`Unable to load ${resource}: ${error.message}`);
    }
  }

  const departments: Department[] = ((deptRes.data ?? []) as DbDepartmentRow[])
    .map((d) => ({
      id: d.id,
      code: d.code,
      name: d.name,
      officeName: d.office_name,
      createdAt: d.created_at,
    }))
    .sort(
      (a, b) =>
        DEPARTMENT_DISPLAY_ORDER.indexOf(a.name) - DEPARTMENT_DISPLAY_ORDER.indexOf(b.name)
    );

  const deptById = new Map(departments.map((d) => [d.id, d.name]));

  const staff: StaffMember[] = ((staffRes.data ?? []) as unknown as SupabaseStaffRow[]).map((s) =>
    mapStaffRowToMember(s, deptById.get(s.department_id))
  );
  const staffById = new Map(staff.map((s) => [s.id, s]));

  // Signed URLs for photo thumbnails (best effort, short-lived 5 min)
  const rawAttachments = (attachRes.data ?? []) as DbAttachmentRow[];
  const attachmentsByRequest = new Map<string, VerificationAttachment[]>();
  const photoPaths = rawAttachments
    .filter((attachment) => attachment.attachment_type === 'photo')
    .map((attachment) => attachment.storage_path);
  const signedUrlResult = await getSignedAttachmentUrls(photoPaths, 300);
  if (!signedUrlResult.ok) {
    console.warn(`Attachment previews unavailable: ${signedUrlResult.error}`);
  }

  for (const att of rawAttachments) {
    const uploader = staffById.get(att.uploaded_by);
    const mapped: VerificationAttachment = {
      id: att.id,
      requestId: att.request_id,
      revisionId: att.revision_id ?? undefined,
      name: att.file_name,
      type: att.attachment_type,
      mimeType: att.file_type,
      sizeLabel: formatFileSize(att.size_bytes),
      sizeBytes: att.size_bytes,
      storageBucket: DVLA_ATTACHMENTS_BUCKET,
      storagePath: att.storage_path,
      previewUrl: signedUrlResult.ok
        ? signedUrlResult.signedUrls.get(att.storage_path)
        : undefined,
      uploadedAt: att.created_at,
      uploadedById: att.uploaded_by,
      uploadedBy: uploader?.fullName ?? 'Staff',
    };
    const existing = attachmentsByRequest.get(att.request_id) ?? [];
    existing.push(mapped);
    attachmentsByRequest.set(att.request_id, existing);
  }

  const revisionsByRequest = new Map<string, VerificationRevision[]>();
  for (const rev of (revRes.data ?? []) as DbRevisionRow[]) {
    const actor = staffById.get(rev.changed_by);
    const prevVerifier = rev.previous_verifier_id
      ? staffById.get(rev.previous_verifier_id)
      : undefined;
    const nextVerifier = rev.new_verifier_id ? staffById.get(rev.new_verifier_id) : undefined;
    const list = revisionsByRequest.get(rev.request_id) ?? [];
    list.push({
      id: rev.id,
      requestId: rev.request_id,
      version: rev.revision_number,
      action: rev.action,
      actorId: rev.changed_by,
      actorName: actor?.fullName ?? 'Staff',
      timestamp: rev.created_at,
      comments: rev.change_reason,
      previousVerifierId: rev.previous_verifier_id ?? undefined,
      previousVerifierName: prevVerifier?.fullName,
      newVerifierId: rev.new_verifier_id ?? undefined,
      newVerifierName: nextVerifier?.fullName,
      statusAfter: rev.status_after,
      snapshot: mapSnapshot(rev.submitted_data, 'Vehicle Registration'),
    });
    revisionsByRequest.set(rev.request_id, list);
  }

  const actionsByRequest = new Map<string, VerificationAction[]>();
  for (const act of (actionRes.data ?? []) as DbActionRow[]) {
    const actor = staffById.get(act.actor_id);
    const prevVerifier = act.previous_verifier_id
      ? staffById.get(act.previous_verifier_id)
      : undefined;
    const nextVerifier = act.new_verifier_id ? staffById.get(act.new_verifier_id) : undefined;
    const list = actionsByRequest.get(act.request_id) ?? [];
    list.push({
      id: act.id,
      requestId: act.request_id,
      revisionId: act.revision_id ?? undefined,
      actionType: act.action_type,
      actorId: act.actor_id,
      actorName: actor?.fullName ?? 'Staff',
      previousVerifierId: act.previous_verifier_id ?? undefined,
      previousVerifierName: prevVerifier?.fullName,
      newVerifierId: act.new_verifier_id ?? undefined,
      newVerifierName: nextVerifier?.fullName,
      statusAfter: act.status_after,
      comments: act.comments,
      createdAt: act.created_at,
    });
    actionsByRequest.set(act.request_id, list);
  }

  const requests: VerificationRequest[] = ((reqRes.data ?? []) as DbVerificationRequestRow[]).map(
    (r) => {
      const requester = staffById.get(r.requester_id);
      const verifier = staffById.get(r.assigned_verifier_id);
      const meta = r.metadata ?? {};
      return {
        id: r.id,
        referenceNumber: r.reference_number,
        category: r.category,
        status: r.status,
        vehicleRegistrationNumber: r.registration_number,
        chassisNumber: r.chassis_number,
        transactionReference: r.transaction_reference,
        description: r.description,
        engineNumber: meta.engineNumber ? String(meta.engineNumber) : undefined,
        vehicleMakeModel: meta.vehicleMakeModel ? String(meta.vehicleMakeModel) : undefined,
        customsDeclarationRef: meta.customsDeclarationRef
          ? String(meta.customsDeclarationRef)
          : undefined,
        currentOwnerName: meta.currentOwnerName ? String(meta.currentOwnerName) : undefined,
        incomingOwnerName: meta.incomingOwnerName ? String(meta.incomingOwnerName) : undefined,
        transferDeedRef: meta.transferDeedRef ? String(meta.transferDeedRef) : undefined,
        inspectionBay: meta.inspectionBay ? String(meta.inspectionBay) : undefined,
        odometerKm: meta.odometerKm ? String(meta.odometerKm) : undefined,
        brakeEmissionsResult: meta.brakeEmissionsResult
          ? (String(meta.brakeEmissionsResult) as 'Pass' | 'Conditional' | '')
          : undefined,
        otherSubjectTitle: meta.otherSubjectTitle ? String(meta.otherSubjectTitle) : undefined,
        requesterId: r.requester_id,
        requesterName: requester?.fullName ?? 'Staff',
        assignedVerifierId: r.assigned_verifier_id,
        assignedVerifierName: verifier?.fullName ?? 'Assigned Verifier',
        currentRevision: r.current_revision,
        submittedAt: r.submitted_at,
        decidedAt: r.decided_at ?? undefined,
        latestDecisionComments: r.latest_decision_comments ?? undefined,
        attachments: attachmentsByRequest.get(r.id) ?? [],
        revisions: revisionsByRequest.get(r.id) ?? [],
        actions: actionsByRequest.get(r.id) ?? [],
      };
    }
  );

  const notifications: NotificationItem[] = ((notifRes.data ?? []) as DbNotificationRow[]).map(
    (n) => mapNotificationRow(n, staffById)
  );

  const prefRow = prefsRes.data as DbNotificationPreferencesRow | null;
  const notificationPreferences: NotificationPreferences = prefRow
    ? {
        staffId: prefRow.staff_id,
        inAppEnabled: prefRow.in_app_enabled,
        soundAlertsEnabled: prefRow.sound_alerts_enabled,
        incomingCallAlertsEnabled: prefRow.incoming_call_alerts_enabled,
        browserNotificationsEnabled: prefRow.browser_notifications_enabled,
        updatedAt: prefRow.updated_at,
      }
    : getDefaultNotificationPreferences(currentUser.id);

  const reqRefById = new Map(requests.map((r) => [r.id, r.referenceNumber]));
  const callHistory: CallHistoryItem[] = ((callRes.data ?? []) as DbCallRow[]).map((c) => {
    const isOutgoing = c.caller_id === currentUser.id;
    const colleague = staffById.get(isOutgoing ? c.receiver_id : c.caller_id);
    const caller = staffById.get(c.caller_id);
    const receiver = staffById.get(c.receiver_id);
    return {
      id: c.id,
      callerId: c.caller_id,
      callerName: caller?.fullName,
      calleeId: c.receiver_id,
      receiverName: receiver?.fullName,
      colleagueId: colleague?.id ?? (isOutgoing ? c.receiver_id : c.caller_id),
      colleagueName: colleague?.fullName ?? 'Colleague',
      colleagueDepartment: colleague?.department ?? 'Reception',
      direction: isOutgoing ? 'Outgoing' : 'Incoming',
      outcome: c.call_status,
      durationSeconds: c.duration_seconds,
      timestamp: c.started_at,
      startedAt: c.started_at,
      endedAt: c.ended_at ?? undefined,
      relatedRequestId: c.related_request_id ?? undefined,
      relatedRequestRef: c.related_request_id
        ? reqRefById.get(c.related_request_id)
        : undefined,
      hadScreenShare: c.had_screen_share,
      failureReason: c.failure_reason ?? undefined,
    };
  });

  const activityLogs: ActivityLogEntry[] = ((auditRes.data ?? []) as DbAuditLogRow[]).map(
    (log) => {
      const actor = staffById.get(log.actor_id);
      return {
        id: log.id,
        timestamp: log.created_at,
        actorId: log.actor_id,
        actorName: actor?.fullName ?? 'Administrator',
        actionType: log.action,
        entityTable: log.entity_type,
        entityId: log.entity_id,
        targetRef: log.target_ref,
        details: formatAuditDetails(log.details),
      };
    }
  );

  return {
    departments,
    staff,
    requests,
    notifications,
    notificationPreferences,
    callHistory,
    activityLogs,
  };
}

export async function submitVerificationRequestInSupabase(params: {
  actor: StaffMember;
  payload: CreateRequestInput;
  stagedFiles?: File[];
}): Promise<
  | { ok: true; requestId: string; referenceNumber: string }
  | { ok: false; error: string }
> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'Supabase client is not configured.' };

  const { actor, payload, stagedFiles = [] } = params;
  const { data, error } = await client.rpc('rpc_submit_verification_request', {
    p_request_id: payload.id ?? null,
    p_category: payload.category,
    p_registration_number: payload.vehicleRegistrationNumber,
    p_chassis_number: payload.chassisNumber,
    p_transaction_reference: payload.transactionReference,
    p_description: payload.description,
    p_metadata: buildMetadataFromPayload(payload),
    p_assigned_verifier_id: payload.assignedVerifierId,
    p_as_draft: payload.asDraft,
  });

  if (error || !data) {
    return {
      ok: false,
      error: error?.message ?? 'Failed to save verification request in PostgreSQL.',
    };
  }

  const createdRow = data as unknown as DbVerificationRequestRow;

  if (stagedFiles.length > 0) {
    const uploadRes = await uploadAttachmentsToSupabase({
      requestId: createdRow.id,
      uploadedById: actor.id,
      uploadedByName: actor.fullName,
      files: stagedFiles,
    });
    if (!uploadRes.ok) {
      return {
        ok: false,
        error: `Request ${createdRow.reference_number} was created, but attachment upload failed: ${uploadRes.error}`,
      };
    }
  }

  return {
    ok: true,
    requestId: createdRow.id,
    referenceNumber: createdRow.reference_number,
  };
}

export async function approveVerificationInSupabase(
  requestId: string,
  comments: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'Supabase client is not configured.' };

  const { error } = await client.rpc('rpc_approve_verification', {
    p_request_id: requestId,
    p_comments: comments,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function requestCorrectionInSupabase(
  requestId: string,
  comments: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'Supabase client is not configured.' };

  const { error } = await client.rpc('rpc_request_correction', {
    p_request_id: requestId,
    p_comments: comments,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function addVerificationCommentInSupabase(
  requestId: string,
  comments: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'Supabase client is not configured.' };

  const { error } = await client.rpc('rpc_add_verification_comment', {
    p_request_id: requestId,
    p_comments: comments,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function resubmitVerificationInSupabase(params: {
  actor: StaffMember;
  requestId: string;
  updatedDescription: string;
  resubmitComment: string;
  updatedFields?: {
    vehicleRegistrationNumber?: string;
    chassisNumber?: string;
    transactionReference?: string;
  };
  stagedFiles?: File[];
}): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'Supabase client is not configured.' };

  const {
    actor,
    requestId,
    updatedDescription,
    resubmitComment,
    updatedFields,
    stagedFiles = [],
  } = params;

  if (stagedFiles.length > 0) {
    const uploadRes = await uploadAttachmentsToSupabase({
      requestId,
      uploadedById: actor.id,
      uploadedByName: actor.fullName,
      files: stagedFiles,
    });
    if (!uploadRes.ok) {
      return { ok: false, error: uploadRes.error };
    }
  }

  const { error } = await client.rpc('rpc_resubmit_verification', {
    p_request_id: requestId,
    p_description: updatedDescription,
    p_registration_number: updatedFields?.vehicleRegistrationNumber ?? null,
    p_chassis_number: updatedFields?.chassisNumber ?? null,
    p_transaction_reference: updatedFields?.transactionReference ?? null,
    p_resubmit_comment: resubmitComment,
  });

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function reassignVerificationInSupabase(
  requestId: string,
  newVerifierId: string,
  reason: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'Supabase client is not configured.' };

  const { error } = await client.rpc('rpc_reassign_verification', {
    p_request_id: requestId,
    p_new_verifier_id: newVerifierId,
    p_reason: reason,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function publishAnnouncementInSupabase(params: {
  title: string;
  message: string;
  targetScope: 'all_active' | 'department' | 'staff_member';
  targetDepartmentId?: string;
  targetStaffId?: string;
  relatedRequestId?: string;
}): Promise<{ ok: true; recipientCount: number } | { ok: false; error: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'Supabase client is not configured.' };

  const { data, error } = await client.rpc('rpc_publish_announcement', {
    p_title: params.title,
    p_message: params.message,
    p_target_scope: params.targetScope,
    p_target_department_id: params.targetDepartmentId ?? null,
    p_target_staff_id: params.targetStaffId ?? null,
    p_related_request_id: params.relatedRequestId ?? null,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, recipientCount: Number(data ?? 0) };
}

export async function invokeAdminManageStaffEdgeFunction(
  action: 'create_staff' | 'update_staff' | 'toggle_status' | 'send_password_reset',
  payload: Record<string, unknown>
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; error: string }> {
  if (!SUPABASE_CONFIGURED) {
    return { ok: false, error: 'Supabase is not configured.' };
  }
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'Supabase client is not configured.' };

  const { data, error, response } = await client.functions.invoke('admin-manage-staff', {
    body: { action, ...payload },
  });

  if (error) {
    const errorResponse = response ?? (error as { context?: unknown }).context;
    if (
      errorResponse &&
      typeof (errorResponse as Response).clone === 'function' &&
      typeof (errorResponse as Response).json === 'function'
    ) {
      try {
        const body = (await (errorResponse as Response).clone().json()) as Record<string, unknown>;
        const detail = body.error ?? body.message;
        if (typeof detail === 'string' && detail.trim()) {
          return { ok: false, error: detail };
        }
      } catch {
        // Fall back to the Functions client error when the response isn't JSON.
      }
    }
    return {
      ok: false,
      error:
        error.message ||
        'Unable to reach Edge Function "admin-manage-staff". Ensure it is deployed to your Supabase project.',
    };
  }

  const parsed = (data ?? {}) as Record<string, unknown>;
  if (typeof parsed.error === 'string' && parsed.error) {
    return { ok: false, error: parsed.error };
  }

  return { ok: true, data: parsed };
}

export async function updateOwnPresenceInSupabase(
  staffId: string,
  presence: StaffPresence
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'Supabase client is not configured.' };

  const { error } = await client.from('staff').update({ presence }).eq('id', staffId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function markNotificationReadInSupabase(
  notificationId: string,
  recipientId: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  await client
    .from('notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('id', notificationId)
    .eq('recipient_id', recipientId);
}

export async function markAllNotificationsReadInSupabase(recipientId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  await client
    .from('notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('recipient_id', recipientId)
    .eq('is_read', false);
}

export async function deleteNotificationInSupabase(
  notificationId: string,
  recipientId: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  await client
    .from('notifications')
    .delete()
    .eq('id', notificationId)
    .eq('recipient_id', recipientId);
}

export async function saveNotificationPreferencesInSupabase(
  prefs: NotificationPreferences
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'Supabase client is not configured.' };

  const { error } = await client.from('notification_preferences').upsert({
    staff_id: prefs.staffId,
    in_app_enabled: prefs.inAppEnabled,
    sound_alerts_enabled: prefs.soundAlertsEnabled,
    incoming_call_alerts_enabled: prefs.incomingCallAlertsEnabled,
    browser_notifications_enabled: prefs.browserNotificationsEnabled,
    updated_at: new Date().toISOString(),
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function insertCallRecordInSupabase(params: {
  callerId: string;
  receiverId: string;
  relatedRequestId?: string;
  callStatus: CallStatus;
  durationSeconds: number;
  hadScreenShare: boolean;
  failureReason?: string;
  startedAt: string;
  endedAt: string;
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  if (params.callStatus === 'Completed (Demo)') return;

  await client.from('calls').insert({
    caller_id: params.callerId,
    receiver_id: params.receiverId,
    related_request_id: params.relatedRequestId ?? null,
    call_status: params.callStatus,
    duration_seconds: params.durationSeconds,
    had_screen_share: params.hadScreenShare,
    failure_reason: params.failureReason ?? null,
    started_at: params.startedAt,
    ended_at: params.endedAt,
  });
}

export function subscribeToSupabaseWorkspaceRealtime(params: {
  staffId: string;
  staffLookup: Map<string, StaffMember>;
  onRequestsChanged: () => void;
  onStaffChanged: () => void;
  onNotificationInserted: (notification: NotificationItem) => void;
  onNotificationsChanged: () => void;
}): () => void {
  const client = getSupabaseClient();
  if (!client || !SUPABASE_CONFIGURED) {
    return () => undefined;
  }

  const channel: RealtimeChannel = client
    .channel(`dvla-desk-workspace:${params.staffId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'verification_requests' },
      () => {
        params.onRequestsChanged();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'staff' },
      () => {
        params.onStaffChanged();
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'notifications',
        filter: `recipient_id=eq.${params.staffId}`,
      },
      (payload) => {
        const row = payload.new as DbNotificationRow | undefined;
        if (row && row.recipient_id === params.staffId) {
          params.onNotificationInserted(mapNotificationRow(row, params.staffLookup));
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'notifications',
        filter: `recipient_id=eq.${params.staffId}`,
      },
      () => {
        params.onNotificationsChanged();
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'DELETE',
        schema: 'public',
        table: 'notifications',
        filter: `recipient_id=eq.${params.staffId}`,
      },
      () => {
        params.onNotificationsChanged();
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

export function mapUiRoleToCanonicalRole(role: string): CanonicalStaffRole {
  const lowered = role.trim().toLowerCase();
  if (lowered === 'administrator' || lowered === 'centre administrator') {
    return 'administrator';
  }
  if (
    lowered === 'verifier' ||
    lowered === 'senior verifier' ||
    lowered === 'technical inspector'
  ) {
    return 'verifier';
  }
  return 'staff';
}
