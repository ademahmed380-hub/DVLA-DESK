import type {
  ActivityLogEntry,
  NotificationItem,
  StaffMember,
  VerificationAction,
  VerificationAttachment,
  VerificationRequest,
  VerificationRevision,
  VerificationRevisionSnapshot,
} from '../types';
import {
  canAddVerificationComment,
  canApproveRequest,
  canEditDraft,
  canReassignRequest,
  canRequestCorrection,
  canResubmitRequest,
} from './permissions';

export interface CreateRequestInput {
  id?: string;
  category: VerificationRequest['category'];
  vehicleRegistrationNumber: string;
  chassisNumber: string;
  transactionReference: string;
  description: string;
  engineNumber?: string;
  vehicleMakeModel?: string;
  customsDeclarationRef?: string;
  currentOwnerName?: string;
  incomingOwnerName?: string;
  transferDeedRef?: string;
  inspectionBay?: string;
  odometerKm?: string;
  brakeEmissionsResult?: 'Pass' | 'Conditional' | '';
  otherSubjectTitle?: string;
  assignedVerifierId: string;
  attachments: VerificationAttachment[];
  asDraft: boolean;
}

export function generateNextReferenceNumber(requests: VerificationRequest[]): string {
  const existingRefs = new Set(requests.map((r) => r.referenceNumber));
  let nextCandidate = requests.reduce((max, r) => {
    const parts = r.referenceNumber.split('-');
    const num = Number.parseInt(parts[2] ?? '0', 10);
    return Number.isNaN(num) ? max : Math.max(max, num);
  }, 104) + 1;

  let ref = `DUL-2026-${String(nextCandidate).padStart(4, '0')}`;
  while (existingRefs.has(ref)) {
    nextCandidate += 1;
    ref = `DUL-2026-${String(nextCandidate).padStart(4, '0')}`;
  }
  return ref;
}

export function validateVerificationInput(
  input: Pick<
    CreateRequestInput,
    | 'category'
    | 'vehicleRegistrationNumber'
    | 'chassisNumber'
    | 'transactionReference'
    | 'description'
    | 'assignedVerifierId'
    | 'customsDeclarationRef'
    | 'currentOwnerName'
    | 'incomingOwnerName'
    | 'otherSubjectTitle'
  >
): Record<string, string> {
  const nextErrors: Record<string, string> = {};

  if (!input.transactionReference.trim()) {
    nextErrors.transactionReference = 'Transaction reference is required.';
  }
  if (!input.description.trim()) {
    nextErrors.description = 'Description and verification instructions are required.';
  }
  if (!input.assignedVerifierId) {
    nextErrors.assignedVerifierId = 'Please select an assigned verifier.';
  }

  if (input.category === 'Vehicle Registration') {
    if (!input.chassisNumber.trim()) {
      nextErrors.chassisNumber = 'Chassis / VIN number is required for registration.';
    }
    if (!(input.customsDeclarationRef ?? '').trim()) {
      nextErrors.customsDeclarationRef = 'Customs declaration reference is required.';
    }
  } else if (input.category === 'Ownership Transfer') {
    if (!input.vehicleRegistrationNumber.trim()) {
      nextErrors.vehicleRegistrationNumber = 'Vehicle registration number is required.';
    }
    if (!input.chassisNumber.trim()) {
      nextErrors.chassisNumber = 'Chassis number is required for ownership transfer.';
    }
    if (!(input.currentOwnerName ?? '').trim()) {
      nextErrors.currentOwnerName = 'Current registered owner name is required.';
    }
    if (!(input.incomingOwnerName ?? '').trim()) {
      nextErrors.incomingOwnerName = 'Incoming owner name is required.';
    }
  } else if (input.category === 'Roadworthy') {
    if (!input.vehicleRegistrationNumber.trim()) {
      nextErrors.vehicleRegistrationNumber = 'Vehicle registration number is required.';
    }
    if (!input.chassisNumber.trim()) {
      nextErrors.chassisNumber = 'Chassis number is required.';
    }
  } else if (input.category === 'Other') {
    if (!(input.otherSubjectTitle ?? '').trim()) {
      nextErrors.otherSubjectTitle = 'Specify the verification subject or document type.';
    }
  }

  return nextErrors;
}

function buildSnapshot(payload: VerificationRevisionSnapshot): VerificationRevisionSnapshot {
  return {
    category: payload.category,
    vehicleRegistrationNumber: payload.vehicleRegistrationNumber,
    chassisNumber: payload.chassisNumber,
    transactionReference: payload.transactionReference,
    description: payload.description,
    engineNumber: payload.engineNumber,
    vehicleMakeModel: payload.vehicleMakeModel,
    customsDeclarationRef: payload.customsDeclarationRef,
    currentOwnerName: payload.currentOwnerName,
    incomingOwnerName: payload.incomingOwnerName,
    transferDeedRef: payload.transferDeedRef,
    inspectionBay: payload.inspectionBay,
    odometerKm: payload.odometerKm,
    brakeEmissionsResult: payload.brakeEmissionsResult,
    otherSubjectTitle: payload.otherSubjectTitle,
  };
}

export function buildSavedOrSubmittedRequest(params: {
  requests: VerificationRequest[];
  staff: StaffMember[];
  actor: StaffMember;
  payload: CreateRequestInput;
}): {
  updatedRequests: VerificationRequest[];
  savedRequest: VerificationRequest;
  notifications: NotificationItem[];
  auditLog?: ActivityLogEntry;
  assignmentAuditLog?: ActivityLogEntry;
} {
  const { requests, staff, actor, payload } = params;
  const verifier = staff.find((s) => s.id === payload.assignedVerifierId);
  const now = new Date().toISOString();
  const targetStatus = payload.asDraft ? 'Draft' : 'Pending Verification';
  const snapshot = buildSnapshot(payload);

  if (payload.id) {
    const existing = requests.find((r) => r.id === payload.id);
    if (existing && canEditDraft(actor, existing)) {
      const nextVersion = existing.revisions.length + 1;
      const revId = `rev-${Date.now()}`;
      const actionType = payload.asDraft ? 'Created Draft' : 'Submitted';
      const comment = payload.asDraft
        ? 'Draft updated.'
        : 'Submitted verification request for review.';

      const newRevision: VerificationRevision = {
        id: revId,
        requestId: existing.id,
        version: nextVersion,
        action: actionType,
        actorId: actor.id,
        actorName: actor.fullName,
        timestamp: now,
        comments: comment,
        statusAfter: targetStatus,
        snapshot,
      };

      const newAction: VerificationAction = {
        id: `va-${Date.now()}`,
        requestId: existing.id,
        revisionId: revId,
        actionType,
        actorId: actor.id,
        actorName: actor.fullName,
        newVerifierId: verifier?.id,
        newVerifierName: verifier?.fullName,
        statusAfter: targetStatus,
        comments: comment,
        createdAt: now,
      };

      const savedRequest: VerificationRequest = {
        ...existing,
        category: payload.category,
        status: targetStatus,
        vehicleRegistrationNumber: payload.vehicleRegistrationNumber,
        chassisNumber: payload.chassisNumber,
        transactionReference: payload.transactionReference,
        description: payload.description,
        engineNumber: payload.engineNumber,
        vehicleMakeModel: payload.vehicleMakeModel,
        customsDeclarationRef: payload.customsDeclarationRef,
        currentOwnerName: payload.currentOwnerName,
        incomingOwnerName: payload.incomingOwnerName,
        transferDeedRef: payload.transferDeedRef,
        inspectionBay: payload.inspectionBay,
        odometerKm: payload.odometerKm,
        brakeEmissionsResult: payload.brakeEmissionsResult,
        otherSubjectTitle: payload.otherSubjectTitle,
        assignedVerifierId: payload.assignedVerifierId,
        assignedVerifierName: verifier?.fullName ?? 'Unassigned',
        currentRevision: nextVersion,
        submittedAt: now,
        attachments: payload.attachments.map((a) => ({
          ...a,
          requestId: existing.id,
          revisionId: a.revisionId ?? revId,
        })),
        revisions: [...existing.revisions, newRevision],
        actions: [...existing.actions, newAction],
      };

      const updatedRequests = requests.map((r) => (r.id === existing.id ? savedRequest : r));

      const notifications: NotificationItem[] = [];
      if (!payload.asDraft && verifier) {
        const subjectLabel =
          savedRequest.vehicleRegistrationNumber || savedRequest.otherSubjectTitle || 'Record';

        notifications.push({
          id: `notif-sub-${Date.now()}`,
          recipientId: actor.id,
          senderId: actor.id,
          senderName: actor.fullName,
          title: `Request submitted: ${savedRequest.referenceNumber}`,
          message: `Your ${savedRequest.category} (${subjectLabel}) was submitted to ${verifier.fullName} for verification.`,
          requestId: savedRequest.id,
          requestReference: savedRequest.referenceNumber,
          createdAt: now,
          read: false,
          kind: 'submission',
        });

        if (verifier.id !== actor.id) {
          notifications.push({
            id: `notif-asn-${Date.now() + 1}`,
            recipientId: verifier.id,
            senderId: actor.id,
            senderName: actor.fullName,
            title: `New verification assigned: ${savedRequest.referenceNumber}`,
            message: `${actor.fullName} submitted ${savedRequest.category} (${subjectLabel}) for your verification.`,
            requestId: savedRequest.id,
            requestReference: savedRequest.referenceNumber,
            createdAt: now,
            read: false,
            kind: 'assignment',
          });
        }
      }

      const auditLog: ActivityLogEntry | undefined =
        !payload.asDraft && verifier
          ? {
              id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              timestamp: now,
              actorId: actor.id,
              actorName: actor.fullName,
              actionType: 'Request Submitted',
              entityTable: 'verification_requests',
              entityId: savedRequest.id,
              targetRef: savedRequest.referenceNumber,
              details: `Submitted ${savedRequest.category} verification to ${verifier.fullName}.`,
            }
          : undefined;

      const assignmentAuditLog: ActivityLogEntry | undefined =
        !payload.asDraft && verifier
          ? {
              id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              timestamp: now,
              actorId: actor.id,
              actorName: actor.fullName,
              actionType: 'Request Assigned',
              entityTable: 'verification_requests',
              entityId: savedRequest.id,
              targetRef: savedRequest.referenceNumber,
              details: `Assigned ${savedRequest.referenceNumber} (${savedRequest.category}) to ${verifier.fullName} for verification.`,
            }
          : undefined;

      return { updatedRequests, savedRequest, notifications, auditLog, assignmentAuditLog };
    }
  }

  const reqId = `req-${Date.now()}`;
  const revId = `rev-${Date.now()}`;
  const refNum = generateNextReferenceNumber(requests);
  const actionType = payload.asDraft ? 'Created Draft' : 'Submitted';
  const comment = payload.asDraft
    ? 'Saved as draft prior to submission.'
    : `Submitted ${payload.category} request for verification.`;

  const initialRevision: VerificationRevision = {
    id: revId,
    requestId: reqId,
    version: 1,
    action: actionType,
    actorId: actor.id,
    actorName: actor.fullName,
    timestamp: now,
    comments: comment,
    statusAfter: targetStatus,
    snapshot,
  };

  const initialAction: VerificationAction = {
    id: `va-${Date.now()}`,
    requestId: reqId,
    revisionId: revId,
    actionType,
    actorId: actor.id,
    actorName: actor.fullName,
    newVerifierId: verifier?.id,
    newVerifierName: verifier?.fullName,
    statusAfter: targetStatus,
    comments: comment,
    createdAt: now,
  };

  const savedRequest: VerificationRequest = {
    id: reqId,
    referenceNumber: refNum,
    category: payload.category,
    status: targetStatus,
    vehicleRegistrationNumber: payload.vehicleRegistrationNumber,
    chassisNumber: payload.chassisNumber,
    transactionReference: payload.transactionReference,
    description: payload.description,
    engineNumber: payload.engineNumber,
    vehicleMakeModel: payload.vehicleMakeModel,
    customsDeclarationRef: payload.customsDeclarationRef,
    currentOwnerName: payload.currentOwnerName,
    incomingOwnerName: payload.incomingOwnerName,
    transferDeedRef: payload.transferDeedRef,
    inspectionBay: payload.inspectionBay,
    odometerKm: payload.odometerKm,
    brakeEmissionsResult: payload.brakeEmissionsResult,
    otherSubjectTitle: payload.otherSubjectTitle,
    requesterId: actor.id,
    requesterName: actor.fullName,
    assignedVerifierId: payload.assignedVerifierId,
    assignedVerifierName: verifier?.fullName ?? 'Unassigned',
    currentRevision: 1,
    submittedAt: now,
    attachments: payload.attachments.map((a) => ({
      ...a,
      requestId: reqId,
      revisionId: a.revisionId ?? revId,
    })),
    revisions: [initialRevision],
    actions: [initialAction],
  };

  const notifications: NotificationItem[] = [];
  if (!payload.asDraft && verifier) {
    const subjectLabel =
      savedRequest.vehicleRegistrationNumber || savedRequest.otherSubjectTitle || 'Record';

    notifications.push({
      id: `notif-sub-${Date.now()}`,
      recipientId: actor.id,
      senderId: actor.id,
      senderName: actor.fullName,
      title: `Request submitted: ${savedRequest.referenceNumber}`,
      message: `Your ${savedRequest.category} (${subjectLabel}) was submitted to ${verifier.fullName} for verification.`,
      requestId: savedRequest.id,
      requestReference: savedRequest.referenceNumber,
      createdAt: now,
      read: false,
      kind: 'submission',
    });

    if (verifier.id !== actor.id) {
      notifications.push({
        id: `notif-asn-${Date.now() + 1}`,
        recipientId: verifier.id,
        senderId: actor.id,
        senderName: actor.fullName,
        title: `New verification assigned: ${savedRequest.referenceNumber}`,
        message: `${actor.fullName} assigned ${savedRequest.category} (${subjectLabel}) for your verification.`,
        requestId: savedRequest.id,
        requestReference: savedRequest.referenceNumber,
        createdAt: now,
        read: false,
        kind: 'assignment',
      });
    }
  }

  const auditLog: ActivityLogEntry | undefined =
    !payload.asDraft && verifier
      ? {
          id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: now,
          actorId: actor.id,
          actorName: actor.fullName,
          actionType: 'Request Submitted',
          entityTable: 'verification_requests',
          entityId: savedRequest.id,
          targetRef: savedRequest.referenceNumber,
          details: `Submitted ${savedRequest.category} verification to ${verifier.fullName}.`,
        }
      : undefined;

  const assignmentAuditLog: ActivityLogEntry | undefined =
    !payload.asDraft && verifier
      ? {
          id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: now,
          actorId: actor.id,
          actorName: actor.fullName,
          actionType: 'Request Assigned',
          entityTable: 'verification_requests',
          entityId: savedRequest.id,
          targetRef: savedRequest.referenceNumber,
          details: `Assigned ${savedRequest.referenceNumber} (${savedRequest.category}) to ${verifier.fullName} for verification.`,
        }
      : undefined;

  return {
    updatedRequests: [savedRequest, ...requests],
    savedRequest,
    notifications,
    auditLog,
    assignmentAuditLog,
  };
}

export function executeApproveVerification(params: {
  requests: VerificationRequest[];
  requestId: string;
  actor: StaffMember | null;
  comment: string;
}):
  | {
      ok: true;
      updatedRequests: VerificationRequest[];
      notification: NotificationItem;
      auditLog: ActivityLogEntry;
    }
  | { ok: false; error: string } {
  const { requests, requestId, actor, comment } = params;
  const target = requests.find((r) => r.id === requestId);
  if (!target) return { ok: false, error: 'Verification request not found.' };

  const perm = canApproveRequest(actor, target);
  if (!perm.allowed || !actor) {
    return { ok: false, error: perm.reason ?? 'Permission denied.' };
  }

  const now = new Date().toISOString();
  const decisionComment =
    comment.trim() || 'Verification details and attachments confirmed as accurate.';
  const nextVersion = target.revisions.length + 1;
  const revId = `rev-${Date.now()}`;
  const actionId = `va-${Date.now()}`;

  const revision: VerificationRevision = {
    id: revId,
    requestId: target.id,
    version: nextVersion,
    action: 'Approved',
    actorId: actor.id,
    actorName: actor.fullName,
    timestamp: now,
    comments: decisionComment,
    statusAfter: 'Approved',
    snapshot: buildSnapshot(target),
  };

  const action: VerificationAction = {
    id: actionId,
    requestId: target.id,
    revisionId: revId,
    actionType: 'Approved',
    actorId: actor.id,
    actorName: actor.fullName,
    statusAfter: 'Approved',
    comments: decisionComment,
    createdAt: now,
  };

  const updatedRequests = requests.map((r) =>
    r.id === requestId
      ? {
          ...r,
          status: 'Approved' as const,
          currentRevision: nextVersion,
          decidedAt: now,
          latestDecisionComments: decisionComment,
          revisions: [...r.revisions, revision],
          actions: [...r.actions, action],
        }
      : r
  );

  return {
    ok: true,
    updatedRequests,
    notification: {
      id: `notif-${Date.now()}`,
      recipientId: target.requesterId,
      senderId: actor.id,
      senderName: actor.fullName,
      title: `Verification approved: ${target.referenceNumber}`,
      message: `${actor.fullName} confirmed and approved ${target.category} (${
        target.vehicleRegistrationNumber || target.referenceNumber
      }).`,
      requestId: target.id,
      requestReference: target.referenceNumber,
      createdAt: now,
      read: false,
      kind: 'approval',
    },
    auditLog: {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      actorId: actor.id,
      actorName: actor.fullName,
      actionType: 'Verification Approved',
      entityTable: 'verification_actions',
      entityId: actionId,
      targetRef: target.referenceNumber,
      details: decisionComment,
    },
  };
}

export function executeRequestCorrection(params: {
  requests: VerificationRequest[];
  requestId: string;
  actor: StaffMember | null;
  comment: string;
}):
  | {
      ok: true;
      updatedRequests: VerificationRequest[];
      notification: NotificationItem;
      auditLog: ActivityLogEntry;
    }
  | { ok: false; error: string } {
  const { requests, requestId, actor, comment } = params;
  const target = requests.find((r) => r.id === requestId);
  if (!target) return { ok: false, error: 'Verification request not found.' };

  const perm = canRequestCorrection(actor, target);
  if (!perm.allowed || !actor) {
    return { ok: false, error: perm.reason ?? 'Permission denied.' };
  }

  const cleanComment = comment.trim();
  if (!cleanComment) {
    return { ok: false, error: 'Please provide clear correction instructions.' };
  }

  const now = new Date().toISOString();
  const nextVersion = target.revisions.length + 1;
  const revId = `rev-${Date.now()}`;
  const actionId = `va-${Date.now()}`;

  const revision: VerificationRevision = {
    id: revId,
    requestId: target.id,
    version: nextVersion,
    action: 'Correction Requested',
    actorId: actor.id,
    actorName: actor.fullName,
    timestamp: now,
    comments: cleanComment,
    statusAfter: 'Correction Required',
    snapshot: buildSnapshot(target),
  };

  const action: VerificationAction = {
    id: actionId,
    requestId: target.id,
    revisionId: revId,
    actionType: 'Correction Requested',
    actorId: actor.id,
    actorName: actor.fullName,
    statusAfter: 'Correction Required',
    comments: cleanComment,
    createdAt: now,
  };

  const updatedRequests = requests.map((r) =>
    r.id === requestId
      ? {
          ...r,
          status: 'Correction Required' as const,
          currentRevision: nextVersion,
          decidedAt: now,
          latestDecisionComments: cleanComment,
          revisions: [...r.revisions, revision],
          actions: [...r.actions, action],
        }
      : r
  );

  return {
    ok: true,
    updatedRequests,
    notification: {
      id: `notif-${Date.now()}`,
      recipientId: target.requesterId,
      senderId: actor.id,
      senderName: actor.fullName,
      title: `Correction requested: ${target.referenceNumber}`,
      message: `${actor.fullName}: ${cleanComment}`,
      requestId: target.id,
      requestReference: target.referenceNumber,
      createdAt: now,
      read: false,
      kind: 'correction',
    },
    auditLog: {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      actorId: actor.id,
      actorName: actor.fullName,
      actionType: 'Correction Requested',
      entityTable: 'verification_actions',
      entityId: actionId,
      targetRef: target.referenceNumber,
      details: cleanComment,
    },
  };
}

export function executeResubmitVerification(params: {
  requests: VerificationRequest[];
  requestId: string;
  actor: StaffMember | null;
  updatedDescription: string;
  updatedVehicleReg?: string;
  updatedChassisNumber?: string;
  updatedTransactionRef?: string;
  newAttachments: VerificationAttachment[];
  resubmitComment: string;
}):
  | {
      ok: true;
      updatedRequests: VerificationRequest[];
      notification: NotificationItem;
      auditLog: ActivityLogEntry;
    }
  | { ok: false; error: string } {
  const {
    requests,
    requestId,
    actor,
    updatedDescription,
    updatedVehicleReg,
    updatedChassisNumber,
    updatedTransactionRef,
    newAttachments,
    resubmitComment,
  } = params;
  const target = requests.find((r) => r.id === requestId);
  if (!target) return { ok: false, error: 'Request not found.' };

  const perm = canResubmitRequest(actor, target);
  if (!perm.allowed || !actor) {
    return { ok: false, error: perm.reason ?? 'Permission denied.' };
  }

  const cleanComment = resubmitComment.trim();
  if (!cleanComment) {
    return { ok: false, error: 'Enter a summary of the corrections made.' };
  }

  const now = new Date().toISOString();
  const nextVersion = target.revisions.length + 1;
  const revId = `rev-${Date.now()}`;
  const actionId = `va-${Date.now()}`;

  const nextDescription = updatedDescription.trim() || target.description;
  const nextVehicleReg =
    updatedVehicleReg !== undefined
      ? updatedVehicleReg.trim()
      : target.vehicleRegistrationNumber;
  const nextChassis =
    updatedChassisNumber !== undefined
      ? updatedChassisNumber.trim().toUpperCase()
      : target.chassisNumber;
  const nextTxnRef =
    updatedTransactionRef !== undefined
      ? updatedTransactionRef.trim()
      : target.transactionReference;

  const updatedSnapshot = buildSnapshot({
    ...target,
    description: nextDescription,
    vehicleRegistrationNumber: nextVehicleReg,
    chassisNumber: nextChassis,
    transactionReference: nextTxnRef,
  });

  const revision: VerificationRevision = {
    id: revId,
    requestId: target.id,
    version: nextVersion,
    action: 'Resubmitted',
    actorId: actor.id,
    actorName: actor.fullName,
    timestamp: now,
    comments: cleanComment,
    statusAfter: 'Pending Verification',
    snapshot: updatedSnapshot,
  };

  const action: VerificationAction = {
    id: actionId,
    requestId: target.id,
    revisionId: revId,
    actionType: 'Resubmitted',
    actorId: actor.id,
    actorName: actor.fullName,
    statusAfter: 'Pending Verification',
    comments: cleanComment,
    createdAt: now,
  };

  const updatedRequests = requests.map((r) =>
    r.id === requestId
      ? {
          ...r,
          status: 'Pending Verification' as const,
          currentRevision: nextVersion,
          description: nextDescription,
          vehicleRegistrationNumber: nextVehicleReg,
          chassisNumber: nextChassis,
          transactionReference: nextTxnRef,
          attachments: [
            ...r.attachments,
            ...newAttachments.map((a) => ({
              ...a,
              requestId: r.id,
              revisionId: revId,
            })),
          ],
          revisions: [...r.revisions, revision],
          actions: [...r.actions, action],
        }
      : r
  );

  return {
    ok: true,
    updatedRequests,
    notification: {
      id: `notif-${Date.now()}`,
      recipientId: target.assignedVerifierId,
      senderId: actor.id,
      senderName: actor.fullName,
      title: `Resubmitted for verification: ${target.referenceNumber}`,
      message: `${actor.fullName} updated and resubmitted ${target.referenceNumber}: ${cleanComment}`,
      requestId: target.id,
      requestReference: target.referenceNumber,
      createdAt: now,
      read: false,
      kind: 'assignment',
    },
    auditLog: {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      actorId: actor.id,
      actorName: actor.fullName,
      actionType: 'Request Resubmitted',
      entityTable: 'verification_actions',
      entityId: actionId,
      targetRef: target.referenceNumber,
      details: cleanComment,
    },
  };
}

export function executeReassignVerification(params: {
  requests: VerificationRequest[];
  staff: StaffMember[];
  requestId: string;
  newVerifierId: string;
  actor: StaffMember | null;
  reason: string;
}):
  | {
      ok: true;
      updatedRequests: VerificationRequest[];
      notifications: NotificationItem[];
      auditLog: ActivityLogEntry;
    }
  | { ok: false; error: string } {
  const { requests, staff, requestId, newVerifierId, actor, reason } = params;
  const target = requests.find((r) => r.id === requestId);
  if (!target) return { ok: false, error: 'Verification request not found.' };

  const perm = canReassignRequest(actor, target);
  if (!perm.allowed || !actor) {
    return { ok: false, error: perm.reason ?? 'Permission denied.' };
  }

  const newVerifier = staff.find((s) => s.id === newVerifierId && s.accountStatus === 'Active');
  if (!newVerifier) {
    return { ok: false, error: 'Selected verifier not found or is suspended.' };
  }
  if (target.assignedVerifierId === newVerifierId) {
    return { ok: false, error: 'Select a different verifier to reassign.' };
  }
  const cleanReason = reason.trim();
  if (!cleanReason) {
    return { ok: false, error: 'Provide an administrative reason for reassignment.' };
  }

  const now = new Date().toISOString();
  const nextVersion = target.revisions.length + 1;
  const revId = `rev-${Date.now()}`;
  const actionId = `va-${Date.now()}`;
  const message = `Reassigned from ${target.assignedVerifierName} to ${newVerifier.fullName}. Reason: ${cleanReason}`;

  const revision: VerificationRevision = {
    id: revId,
    requestId: target.id,
    version: nextVersion,
    action: 'Reassigned',
    actorId: actor.id,
    actorName: actor.fullName,
    timestamp: now,
    previousVerifierId: target.assignedVerifierId,
    previousVerifierName: target.assignedVerifierName,
    newVerifierId: newVerifier.id,
    newVerifierName: newVerifier.fullName,
    comments: message,
    statusAfter: target.status,
    snapshot: buildSnapshot(target),
  };

  const action: VerificationAction = {
    id: actionId,
    requestId: target.id,
    revisionId: revId,
    actionType: 'Reassigned',
    actorId: actor.id,
    actorName: actor.fullName,
    previousVerifierId: target.assignedVerifierId,
    previousVerifierName: target.assignedVerifierName,
    newVerifierId: newVerifier.id,
    newVerifierName: newVerifier.fullName,
    statusAfter: target.status,
    comments: message,
    createdAt: now,
  };

  const updatedRequests = requests.map((r) =>
    r.id === requestId
      ? {
          ...r,
          assignedVerifierId: newVerifier.id,
          assignedVerifierName: newVerifier.fullName,
          currentRevision: nextVersion,
          revisions: [...r.revisions, revision],
          actions: [...r.actions, action],
        }
      : r
  );

  const reassignmentNotifications: NotificationItem[] = [
    {
      id: `notif-reasn-${Date.now()}`,
      recipientId: newVerifier.id,
      senderId: actor.id,
      senderName: actor.fullName,
      title: `Reassigned verification: ${target.referenceNumber}`,
      message: `Centre Administration reassigned ${target.referenceNumber} to you. Note: ${cleanReason}`,
      requestId: target.id,
      requestReference: target.referenceNumber,
      createdAt: now,
      read: false,
      kind: 'reassignment',
    },
  ];

  if (target.assignedVerifierId && target.assignedVerifierId !== actor.id) {
    reassignmentNotifications.push({
      id: `notif-reasn-prev-${Date.now() + 1}`,
      recipientId: target.assignedVerifierId,
      senderId: actor.id,
      senderName: actor.fullName,
      title: `Request reassigned: ${target.referenceNumber}`,
      message: `${target.referenceNumber} was reassigned to ${newVerifier.fullName}. Note: ${cleanReason}`,
      requestId: target.id,
      requestReference: target.referenceNumber,
      createdAt: now,
      read: false,
      kind: 'reassignment',
    });
  }

  return {
    ok: true,
    updatedRequests,
    notifications: reassignmentNotifications,
    auditLog: {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      actorId: actor.id,
      actorName: actor.fullName,
      actionType: 'Request Reassigned',
      entityTable: 'verification_actions',
      entityId: actionId,
      targetRef: target.referenceNumber,
      details: message,
    },
  };
}

export function executeAddVerificationComment(params: {
  requests: VerificationRequest[];
  requestId: string;
  actor: StaffMember | null;
  comment: string;
}):
  | {
      ok: true;
      updatedRequests: VerificationRequest[];
      notification: NotificationItem;
      auditLog: ActivityLogEntry;
    }
  | { ok: false; error: string } {
  const { requests, requestId, actor, comment } = params;
  const target = requests.find((r) => r.id === requestId);
  if (!target) return { ok: false, error: 'Verification request not found.' };

  const perm = canAddVerificationComment(actor, target);
  if (!perm.allowed || !actor) {
    return { ok: false, error: perm.reason ?? 'Permission denied.' };
  }

  const cleanComment = comment.trim();
  if (!cleanComment) {
    return { ok: false, error: 'Enter a verification comment before saving.' };
  }

  const now = new Date().toISOString();
  const nextVersion = target.revisions.length + 1;
  const revId = `rev-${Date.now()}`;
  const actionId = `va-${Date.now()}`;

  const revision: VerificationRevision = {
    id: revId,
    requestId: target.id,
    version: nextVersion,
    action: 'Verification Comment',
    actorId: actor.id,
    actorName: actor.fullName,
    timestamp: now,
    comments: cleanComment,
    statusAfter: target.status,
    snapshot: buildSnapshot(target),
  };

  const action: VerificationAction = {
    id: actionId,
    requestId: target.id,
    revisionId: revId,
    actionType: 'Verification Comment',
    actorId: actor.id,
    actorName: actor.fullName,
    statusAfter: target.status,
    comments: cleanComment,
    createdAt: now,
  };

  const updatedRequests = requests.map((r) =>
    r.id === requestId
      ? {
          ...r,
          currentRevision: nextVersion,
          revisions: [...r.revisions, revision],
          actions: [...r.actions, action],
        }
      : r
  );

  return {
    ok: true,
    updatedRequests,
    notification: {
      id: `notif-${Date.now()}`,
      recipientId: target.requesterId,
      senderId: actor.id,
      senderName: actor.fullName,
      title: `Verifier comment added: ${target.referenceNumber}`,
      message: `${actor.fullName}: ${cleanComment}`,
      requestId: target.id,
      requestReference: target.referenceNumber,
      createdAt: now,
      read: false,
      kind: 'assignment',
    },
    auditLog: {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      actorId: actor.id,
      actorName: actor.fullName,
      actionType: 'Verification Comment',
      entityTable: 'verification_actions',
      entityId: actionId,
      targetRef: target.referenceNumber,
      details: cleanComment,
    },
  };
}

