import type {
  AccountStatus,
  ActivityLogEntry,
  Department,
  StaffDepartment,
  StaffMember,
  StaffPresence,
  StaffRole,
} from '../types';
import { isActiveStaff, isAdministrator } from './permissions';
import { PILOT_STAFF_LIMIT } from './supabasePrepared';

export interface AddStaffInput {
  fullName: string;
  username: string;
  email: string;
  role: StaffRole;
  jobTitle?: string;
  department: StaffDepartment;
  extension: string;
  presence?: StaffPresence;
  initialPassword?: string;
}

export function resolveDepartmentId(
  departments: Department[],
  departmentName: StaffDepartment
): string {
  return (
    departments.find((d) => d.name === departmentName)?.id ??
    departments[0]?.id ??
    'dept-regc'
  );
}

export function executeAddStaffMember(params: {
  staff: StaffMember[];
  departments: Department[];
  actor: StaffMember | null;
  input: AddStaffInput;
}):
  | { ok: true; updatedStaff: StaffMember[]; auditLog: ActivityLogEntry }
  | { ok: false; error: string } {
  const { staff, departments, actor, input } = params;

  if (!isActiveStaff(actor) || !isAdministrator(actor)) {
    return { ok: false, error: 'Only a Centre Administrator can add staff accounts.' };
  }

  if (staff.length >= PILOT_STAFF_LIMIT) {
    return {
      ok: false,
      error: `Pilot limit reached (${PILOT_STAFF_LIMIT} of ${PILOT_STAFF_LIMIT} staff accounts). Remove an inactive seat before adding a new account.`,
    };
  }

  const normalizedName = input.fullName.trim();
  const normalizedEmail = input.email.trim().toLowerCase();
  const normalizedUsername = input.username.trim().toLowerCase();

  if (!normalizedName || !normalizedEmail || !normalizedUsername) {
    return { ok: false, error: 'Full name, username, and email address are required.' };
  }

  const duplicate = staff.some(
    (s) =>
      s.email.toLowerCase() === normalizedEmail ||
      s.username.toLowerCase() === normalizedUsername
  );
  if (duplicate) {
    return {
      ok: false,
      error: 'A staff account with that email or username already exists.',
    };
  }

  const newId = `staff-${Date.now()}`;
  const now = new Date().toISOString();
  const newMember: StaffMember = {
    id: newId,
    departmentId: resolveDepartmentId(departments, input.department),
    fullName: normalizedName,
    username: normalizedUsername,
    email: normalizedEmail,
    role: input.role,
    department: input.department,
    presence: input.presence ?? 'Online',
    accountStatus: 'Active',
    extension: input.extension.trim() || '115',
    avatarColor: '#0C2340',
    createdAt: now,
  };

  return {
    ok: true,
    updatedStaff: [...staff, newMember],
    auditLog: {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      actorId: actor.id,
      actorName: actor.fullName,
      actionType: 'Staff Added',
      entityTable: 'staff',
      entityId: newId,
      targetRef: newMember.username,
      details: `Added ${newMember.fullName} (${newMember.role}, ${newMember.department}).`,
    },
  };
}

export function executeUpdateStaffMember(params: {
  staff: StaffMember[];
  departments: Department[];
  actor: StaffMember | null;
  targetId: string;
  updates: Partial<
    Pick<
      StaffMember,
      'fullName' | 'username' | 'email' | 'role' | 'department' | 'extension' | 'presence'
    >
  >;
}):
  | { ok: true; updatedStaff: StaffMember[]; auditLogs: ActivityLogEntry[] }
  | { ok: false; error: string } {
  const { staff, departments, actor, targetId, updates } = params;

  if (!isActiveStaff(actor) || !isAdministrator(actor)) {
    return { ok: false, error: 'Only a Centre Administrator can edit staff profiles or roles.' };
  }

  const target = staff.find((s) => s.id === targetId);
  if (!target) {
    return { ok: false, error: 'Staff member not found.' };
  }

  const nextFullName = updates.fullName !== undefined ? updates.fullName.trim() : target.fullName;
  const nextUsername =
    updates.username !== undefined ? updates.username.trim().toLowerCase() : target.username;
  const nextEmail = updates.email !== undefined ? updates.email.trim().toLowerCase() : target.email;

  if (!nextFullName || !nextUsername || !nextEmail) {
    return { ok: false, error: 'Full name, username, and email address cannot be empty.' };
  }

  const duplicate = staff.some(
    (s) =>
      s.id !== targetId &&
      (s.email.toLowerCase() === nextEmail || s.username.toLowerCase() === nextUsername)
  );
  if (duplicate) {
    return {
      ok: false,
      error: 'Another staff account already uses that email or username.',
    };
  }

  const nextDepartment = updates.department ?? target.department;
  const nextDepartmentId = resolveDepartmentId(departments, nextDepartment);
  const nextRole = updates.role ?? target.role;
  const nextExtension =
    updates.extension !== undefined ? updates.extension.trim() : target.extension;
  const nextPresence = updates.presence ?? target.presence;

  const updatedStaff = staff.map((member) =>
    member.id === targetId
      ? {
          ...member,
          fullName: nextFullName,
          username: nextUsername,
          email: nextEmail,
          role: nextRole,
          department: nextDepartment,
          departmentId: nextDepartmentId,
          extension: nextExtension,
          presence: nextPresence,
        }
      : member
  );

  const now = new Date().toISOString();
  const auditLogs: ActivityLogEntry[] = [];

  if (nextRole !== target.role) {
    auditLogs.push({
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      actorId: actor.id,
      actorName: actor.fullName,
      actionType: 'Role Changed',
      entityTable: 'staff',
      entityId: targetId,
      targetRef: nextUsername,
      details: `Changed role for ${nextFullName} from ${target.role} to ${nextRole}.`,
    });
  }

  const changedProfileFields: string[] = [];
  if (nextFullName !== target.fullName) changedProfileFields.push(`name (${nextFullName})`);
  if (nextEmail !== target.email) changedProfileFields.push(`email (${nextEmail})`);
  if (nextUsername !== target.username) changedProfileFields.push(`username (${nextUsername})`);
  if (nextDepartment !== target.department) changedProfileFields.push(`department (${nextDepartment})`);
  if (nextExtension !== target.extension) changedProfileFields.push(`ext (${nextExtension})`);
  if (nextPresence !== target.presence) changedProfileFields.push(`presence (${nextPresence})`);

  if (changedProfileFields.length > 0 || auditLogs.length === 0) {
    auditLogs.push({
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      actorId: actor.id,
      actorName: actor.fullName,
      actionType: 'Staff Updated',
      entityTable: 'staff',
      entityId: targetId,
      targetRef: nextUsername,
      details:
        changedProfileFields.length > 0
          ? `Updated ${nextFullName}: ${changedProfileFields.join(', ')}.`
          : `Saved profile details for ${nextFullName}.`,
    });
  }

  return {
    ok: true,
    updatedStaff,
    auditLogs,
  };
}

export function executeUpdateOwnPresence(params: {
  staff: StaffMember[];
  actor: StaffMember | null;
  presence: StaffPresence;
}):
  | { ok: true; updatedStaff: StaffMember[] }
  | { ok: false; error: string } {
  const { staff, actor, presence } = params;
  if (!isActiveStaff(actor)) {
    return { ok: false, error: 'Active staff account required to update availability.' };
  }
  return {
    ok: true,
    updatedStaff: staff.map((m) => (m.id === actor.id ? { ...m, presence } : m)),
  };
}

export function executeToggleStaffStatus(params: {
  staff: StaffMember[];
  actor: StaffMember | null;
  targetId: string;
}):
  | { ok: true; updatedStaff: StaffMember[]; auditLog: ActivityLogEntry }
  | { ok: false; error: string } {
  const { staff, actor, targetId } = params;
  if (!isActiveStaff(actor) || !isAdministrator(actor)) {
    return { ok: false, error: 'Only a Centre Administrator can change account status.' };
  }
  const target = staff.find((s) => s.id === targetId);
  if (!target) return { ok: false, error: 'Staff member not found.' };
  if (target.id === actor.id) {
    return { ok: false, error: 'You cannot suspend your own signed-in administrator account.' };
  }

  const nextStatus: AccountStatus =
    target.accountStatus === 'Active' ? 'Suspended' : 'Active';
  const updatedStaff = staff.map((m) =>
    m.id === targetId
      ? {
          ...m,
          accountStatus: nextStatus,
          presence: nextStatus === 'Suspended' ? ('Offline' as const) : ('Online' as const),
        }
      : m
  );

  return {
    ok: true,
    updatedStaff,
    auditLog: {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      actorId: actor.id,
      actorName: actor.fullName,
      actionType: 'Account Status Changed',
      entityTable: 'staff',
      entityId: targetId,
      targetRef: target.username,
      details: `${nextStatus === 'Suspended' ? 'Suspended' : 'Activated'} account for ${target.fullName}.`,
    },
  };
}

export function executeRemoveStaffMember(params: {
  staff: StaffMember[];
  actor: StaffMember | null;
  targetId: string;
}):
  | { ok: true; updatedStaff: StaffMember[]; auditLog: ActivityLogEntry }
  | { ok: false; error: string } {
  const { staff, actor, targetId } = params;
  if (!isActiveStaff(actor) || !isAdministrator(actor)) {
    return { ok: false, error: 'Only a Centre Administrator can remove staff seats.' };
  }
  if (actor.id === targetId) {
    return { ok: false, error: 'You cannot remove your own currently signed-in account.' };
  }
  const target = staff.find((s) => s.id === targetId);
  if (!target) return { ok: false, error: 'Staff member not found.' };

  return {
    ok: true,
    updatedStaff: staff.filter((s) => s.id !== targetId),
    auditLog: {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      actorId: actor.id,
      actorName: actor.fullName,
      actionType: 'Account Status Changed',
      entityTable: 'staff',
      entityId: targetId,
      targetRef: target.username,
      details: `Removed demo staff seat for ${target.fullName}.`,
    },
  };
}
