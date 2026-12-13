import { SUPABASE_CONFIGURED } from '../lib/supabaseClient';
import type {
  CanonicalStaffRole,
  EffectivePermissionRole,
  StaffMember,
  StaffRole,
  VerificationRequest,
} from '../types';

/**
 * Role-Based Access Control (RBAC) for DVLA Desk — Dome Ultra Pilot
 *
 * Canonical database roles: 'administrator', 'staff', 'verifier'.
 *
 * SECURITY BOUNDARY:
 * - When Supabase is configured (`SUPABASE_CONFIGURED === true`), authoritative access
 *   enforcement lives in PostgreSQL Row-Level Security (RLS), `SECURITY DEFINER` workflow
 *   RPCs, storage bucket policies (`dvla-attachments`), and the `admin-manage-staff`
 *   Edge Function verifying `auth.uid()` and `public.staff`.
 * - When Supabase credentials are absent (`SUPABASE_CONFIGURED === false`), the app runs
 *   in Local Prototype Demo Mode where checks evaluate in browser memory for demonstration only.
 */

export const PERMISSION_ARCHITECTURE_BOUNDARY = {
  mode: SUPABASE_CONFIGURED ? ('supabase-rls' as const) : ('frontend-prototype' as const),
  frontendScope:
    'UI visibility and form validation guards in permissions.ts & service-layer helpers.',
  serverScope: SUPABASE_CONFIGURED
    ? 'Active PostgreSQL RLS policies, SECURITY DEFINER workflow RPCs, private Storage RLS, and admin-manage-staff Edge Function.'
    : 'Supabase RLS migrations and Edge Function prepared in /supabase/migrations/ & /supabase/functions/ (awaiting VITE_SUPABASE_URL & VITE_SUPABASE_PUBLISHABLE_KEY).',
  plannedServerPolicies: [
    'staff: SELECT for active authenticated staff; self-update restricted to presence/profile_image via privilege-escalation trigger; admin writes via Edge Function.',
    'verification_requests: SELECT all for administrator; SELECT scoped to requester_id or assigned_verifier_id for staff/verifier; mutations via atomic RPCs.',
    'verification_actions & verification_revisions: Append-only via workflow RPCs; UPDATE/DELETE blocked by database triggers; Approved/Correction/Comment restricted to assigned_verifier_id.',
    'notifications: Strictly scoped to recipient_id = auth.uid(); no user (including administrator) can read another user’s inbox.',
    'attachments & dvla-attachments storage: Private bucket with signed URLs; access strictly matches can_access_request(request_id).',
    'audit_logs: Immutable append-only ledger readable only by administrator.',
  ],
};

export function normalizeStaffRole(
  role: StaffRole | string | undefined | null
): CanonicalStaffRole {
  if (!role) return 'staff';
  const lowered = String(role).trim().toLowerCase();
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

export function formatStaffRoleLabel(
  role: StaffRole | string | undefined | null,
  jobTitle?: string
): string {
  if (jobTitle && jobTitle.trim()) return jobTitle.trim();
  switch (role) {
    case 'administrator':
      return 'Centre Administrator';
    case 'verifier':
      return 'Verifier';
    case 'staff':
      return 'Staff Officer';
    default:
      return role ? String(role) : 'Staff Officer';
  }
}

export function isActiveStaff(user: StaffMember | null): user is StaffMember {
  return Boolean(user && user.accountStatus === 'Active');
}

export function isAdministrator(user: StaffMember | null): boolean {
  return (
    isActiveStaff(user) &&
    normalizeStaffRole(user.canonicalRole ?? user.role) === 'administrator'
  );
}

export function isVerifierRole(user: StaffMember | null): boolean {
  return (
    isActiveStaff(user) &&
    normalizeStaffRole(user.canonicalRole ?? user.role) === 'verifier'
  );
}

export function isAssignedVerifier(
  user: StaffMember | null,
  request: VerificationRequest
): boolean {
  return isActiveStaff(user) && request.assignedVerifierId === user.id;
}

export function isRequester(
  user: StaffMember | null,
  request: VerificationRequest
): boolean {
  return isActiveStaff(user) && request.requesterId === user.id;
}

export function canAccessAdministration(user: StaffMember | null): boolean {
  return isAdministrator(user);
}

export function canManageStaff(user: StaffMember | null): boolean {
  return isAdministrator(user);
}

export function canViewAuditLogs(user: StaffMember | null): boolean {
  return isAdministrator(user);
}

export function canCreateVerificationRequest(user: StaffMember | null): boolean {
  return isActiveStaff(user);
}

/**
 * Visibility rule:
 * - Administrators can view all verification records in the centre.
 * - Staff / Verifiers can view requests they submitted or requests assigned to them.
 */
export function canViewVerificationRequest(
  user: StaffMember | null,
  request: VerificationRequest
): { allowed: boolean; reason?: string } {
  if (!isActiveStaff(user)) {
    return { allowed: false, reason: 'Active staff account required.' };
  }
  if (
    isAdministrator(user) ||
    isRequester(user, request) ||
    isAssignedVerifier(user, request)
  ) {
    return { allowed: true };
  }
  return {
    allowed: false,
    reason:
      'Access restricted: standard staff accounts can only view requests they submitted or are assigned to verify. Centre Administrators can view all records.',
  };
}

export function filterVisibleRequests(
  user: StaffMember | null,
  requests: VerificationRequest[]
): VerificationRequest[] {
  if (!isActiveStaff(user)) return [];
  if (isAdministrator(user)) return requests;
  return requests.filter(
    (req) => req.requesterId === user.id || req.assignedVerifierId === user.id
  );
}

export function canEditDraft(
  user: StaffMember | null,
  request: VerificationRequest
): boolean {
  if (!isActiveStaff(user) || request.status !== 'Draft') return false;
  return isRequester(user, request) || isAdministrator(user);
}

/**
 * Default rule: ONLY the assigned verifier may approve a pending verification request.
 * Administrators must explicitly reassign the request first if someone else must verify it.
 */
export function canApproveRequest(
  user: StaffMember | null,
  request: VerificationRequest
): { allowed: boolean; reason?: string } {
  if (!isActiveStaff(user)) {
    return { allowed: false, reason: 'Active staff session required.' };
  }
  if (request.status !== 'Pending Verification') {
    return {
      allowed: false,
      reason: 'Only requests in Pending Verification status can be approved.',
    };
  }
  if (!isAssignedVerifier(user, request)) {
    return {
      allowed: false,
      reason: `Only the assigned verifier (${request.assignedVerifierName}) is permitted to approve this request by default. An administrator may reassign it with an audit note.`,
    };
  }
  return { allowed: true };
}

export function canRequestCorrection(
  user: StaffMember | null,
  request: VerificationRequest
): { allowed: boolean; reason?: string } {
  if (!isActiveStaff(user)) {
    return { allowed: false, reason: 'Active staff session required.' };
  }
  if (request.status !== 'Pending Verification') {
    return {
      allowed: false,
      reason: 'Corrections can only be requested while verification is pending.',
    };
  }
  if (!isAssignedVerifier(user, request)) {
    return {
      allowed: false,
      reason: `Only the assigned verifier (${request.assignedVerifierName}) can request corrections.`,
    };
  }
  return { allowed: true };
}

export function canAddVerificationComment(
  user: StaffMember | null,
  request: VerificationRequest
): { allowed: boolean; reason?: string } {
  if (!isActiveStaff(user)) {
    return { allowed: false, reason: 'Active staff session required.' };
  }
  if (request.status === 'Draft') {
    return {
      allowed: false,
      reason: 'Verification comments cannot be added to unsubmitted drafts.',
    };
  }
  if (!isAssignedVerifier(user, request)) {
    return {
      allowed: false,
      reason: `Only the assigned verifier (${request.assignedVerifierName}) can record official verification comments.`,
    };
  }
  return { allowed: true };
}

export function canResubmitRequest(
  user: StaffMember | null,
  request: VerificationRequest
): { allowed: boolean; reason?: string } {
  if (!isActiveStaff(user)) {
    return { allowed: false, reason: 'Active staff session required.' };
  }
  if (request.status !== 'Correction Required') {
    return {
      allowed: false,
      reason: 'Only requests marked Correction Required can be resubmitted.',
    };
  }
  if (!isRequester(user, request) && !isAdministrator(user)) {
    return {
      allowed: false,
      reason: `Only the submitting officer (${request.requesterName}) or Centre Administration can resubmit corrections.`,
    };
  }
  return { allowed: true };
}

export function canReassignRequest(
  user: StaffMember | null,
  request: VerificationRequest
): { allowed: boolean; reason?: string } {
  if (!isAdministrator(user)) {
    return {
      allowed: false,
      reason: 'Only a Centre Administrator can reassign verification requests.',
    };
  }
  if (request.status === 'Approved' || request.status === 'Draft') {
    return {
      allowed: false,
      reason: `Requests with status "${request.status}" cannot be reassigned.`,
    };
  }
  return { allowed: true };
}

export function getEffectivePermissionRole(
  user: StaffMember | null,
  request: VerificationRequest
): EffectivePermissionRole {
  if (!user) return 'Staff Member';
  if (isAssignedVerifier(user, request)) return 'Assigned Verifier';
  if (isAdministrator(user)) return 'Administrator';
  if (isRequester(user, request)) return 'Requester';
  return 'Staff Member';
}

export function canInitiateAudioCall(
  caller: StaffMember | null,
  target: StaffMember | null
): { allowed: boolean; reason?: string } {
  if (!isActiveStaff(caller)) {
    return {
      allowed: false,
      reason: 'Only authenticated, active Dome Ultra staff accounts can place audio calls.',
    };
  }
  if (!target) {
    return { allowed: false, reason: 'Selected colleague was not found.' };
  }
  if (caller.id === target.id) {
    return { allowed: false, reason: 'You cannot place a call to your own desk.' };
  }
  if (target.accountStatus !== 'Active') {
    return {
      allowed: false,
      reason: `User unavailable: ${target.fullName}'s account is suspended.`,
    };
  }
  if (target.presence === 'Offline') {
    return {
      allowed: false,
      reason: `User unavailable: ${target.fullName} is currently Offline.`,
    };
  }
  return { allowed: true };
}

export function canAcceptOrRejectCall(user: StaffMember | null): {
  allowed: boolean;
  reason?: string;
} {
  if (!isActiveStaff(user)) {
    return {
      allowed: false,
      reason: 'Only authenticated, active staff accounts can respond to incoming calls.',
    };
  }
  return { allowed: true };
}
