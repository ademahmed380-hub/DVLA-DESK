import {
  DEMO_STAFF_MEMBERS,
  LEGACY_DEMO_STAFF_IDS,
  LEGACY_DEMO_REQUEST_IDS,
} from '../data/demoData';
import type { StaffMember, VerificationRequest } from '../types';
import { loadLocalDemoState } from './localPersistence';
import { submitVerificationRequestInSupabase } from './supabaseBackendService';

const SEEDED_DEMO_STAFF_IDS = new Set([
  ...LEGACY_DEMO_STAFF_IDS,
  ...DEMO_STAFF_MEMBERS.map((staff) => staff.id),
]);
const SEEDED_DEMO_REQUEST_IDS = LEGACY_DEMO_REQUEST_IDS;

export interface LocalPrototypeInventory {
  hasPersistedStorage: boolean;
  seededDemoStaffCount: number;
  customLocalStaff: StaffMember[];
  seededDemoRequestCount: number;
  userCreatedRequests: VerificationRequest[];
}

export function isSeededDemoRequest(requestId: string): boolean {
  return SEEDED_DEMO_REQUEST_IDS.has(requestId);
}

export function isSeededDemoStaff(staffId: string): boolean {
  return SEEDED_DEMO_STAFF_IDS.has(staffId);
}

/**
 * Inspects browser localStorage prototype records and strictly separates
 * pre-seeded sample fixtures from user-created records so sample demo
 * data is NEVER auto-uploaded into production Supabase tables.
 */
export function inspectLocalPrototypeInventory(): LocalPrototypeInventory {
  const hasRawStorage =
    typeof window !== 'undefined' &&
    Boolean(window.localStorage?.getItem('dvla_desk_pilot_state_v1'));

  const localState = loadLocalDemoState();
  const customLocalStaff = localState.staff.filter((s) => !SEEDED_DEMO_STAFF_IDS.has(s.id));
  const userCreatedRequests = localState.requests.filter(
    (r) => !SEEDED_DEMO_REQUEST_IDS.has(r.id)
  );

  return {
    hasPersistedStorage: hasRawStorage,
    seededDemoStaffCount: localState.staff.length - customLocalStaff.length,
    customLocalStaff,
    seededDemoRequestCount: localState.requests.length - userCreatedRequests.length,
    userCreatedRequests,
  };
}

export function buildLocalPrototypeExportPayload(): string {
  const inventory = inspectLocalPrototypeInventory();
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      source: 'DVLA Desk Local Prototype Storage',
      note: 'Contains user-created verification requests and custom staff entries separated from seeded sample demo records.',
      userCreatedRequests: inventory.userCreatedRequests,
      customLocalStaff: inventory.customLocalStaff,
    },
    null,
    2
  );
}

/**
 * Safe opt-in migration of a single user-created local prototype request
 * into live Supabase PostgreSQL via `rpc_submit_verification_request`.
 * Sample demo requests (`req-001`..`req-006`) are explicitly rejected.
 */
export async function migrateUserCreatedRequestToSupabase(params: {
  actor: StaffMember;
  localRequest: VerificationRequest;
  targetVerifierId: string;
}): Promise<
  | { ok: true; newRequestId: string; newReferenceNumber: string }
  | { ok: false; error: string }
> {
  const { actor, localRequest, targetVerifierId } = params;

  if (isSeededDemoRequest(localRequest.id)) {
    return {
      ok: false,
      error:
        'Refused to migrate seeded sample demo request. Only user-created local records can be imported into production.',
    };
  }

  if (!targetVerifierId) {
    return { ok: false, error: 'Select an active production verifier before importing.' };
  }

  const res = await submitVerificationRequestInSupabase({
    actor,
    payload: {
      category: localRequest.category,
      vehicleRegistrationNumber: localRequest.vehicleRegistrationNumber,
      chassisNumber: localRequest.chassisNumber,
      transactionReference: localRequest.transactionReference,
      description: `${localRequest.description}\n\n[Imported from local prototype ref: ${localRequest.referenceNumber}]`,
      engineNumber: localRequest.engineNumber,
      vehicleMakeModel: localRequest.vehicleMakeModel,
      customsDeclarationRef: localRequest.customsDeclarationRef,
      currentOwnerName: localRequest.currentOwnerName,
      incomingOwnerName: localRequest.incomingOwnerName,
      transferDeedRef: localRequest.transferDeedRef,
      inspectionBay: localRequest.inspectionBay,
      odometerKm: localRequest.odometerKm,
      brakeEmissionsResult: localRequest.brakeEmissionsResult,
      otherSubjectTitle: localRequest.otherSubjectTitle,
      assignedVerifierId: targetVerifierId,
      attachments: [],
      asDraft: localRequest.status === 'Draft',
    },
    stagedFiles: [],
  });

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  return {
    ok: true,
    newRequestId: res.requestId,
    newReferenceNumber: res.referenceNumber,
  };
}
