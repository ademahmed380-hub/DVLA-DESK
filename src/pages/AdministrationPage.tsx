import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRightLeft,
  CheckCircle2,
  Database,
  Download,
  Edit3,
  KeyRound,
  Megaphone,
  Plus,
  Search,
  Shield,
  ShieldAlert,
  Trash2,
  UploadCloud,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  PERMISSION_ARCHITECTURE_BOUNDARY,
  canAccessAdministration,
  normalizeStaffRole,
} from '../services/permissions';
import {
  buildLocalPrototypeExportPayload,
  inspectLocalPrototypeInventory,
  migrateUserCreatedRequestToSupabase,
} from '../services/demoMigrationService';
import type { AnnouncementTargetScope } from '../services/notificationService';
import type {
  AccountStatus,
  ActivityLogEntry,
  StaffDepartment,
  StaffMember,
  StaffPresence,
  StaffRole,
} from '../types';
import {
  AccountStatusLabel,
  PresenceStatusLabel,
  RequestStatusLabel,
  formatDateTime,
} from '../components/StatusIndicator';
import { StaffAvatar } from '../components/StaffAvatar';

const ROLES: StaffRole[] = [
  'Centre Administrator',
  'Senior Verifier',
  'Technical Inspector',
  'Desk Officer',
];

const PRESENCES: StaffPresence[] = ['Online', 'Busy', 'Away', 'Offline'];

const LOG_ACTION_TYPES: Array<'All' | ActivityLogEntry['actionType']> = [
  'All',
  'Staff Added',
  'Staff Updated',
  'Role Changed',
  'Account Status Changed',
  'Announcement Sent',
  'Request Submitted',
  'Request Assigned',
  'Request Reassigned',
  'Verification Approved',
  'Correction Requested',
  'Verification Comment',
  'Request Resubmitted',
  'Local Sign In',
  'Demo Sign In',
];

export const AdministrationPage: React.FC = () => {
  const {
    currentUser,
    supabaseConfigured,
    departments,
    staff,
    pilotLimit,
    requests,
    activityLogs,
    addStaffMember,
    updateStaffMember,
    toggleStaffAccountStatus,
    removeStaffMember,
    sendStaffPasswordReset,
    reassignRequest,
    publishAnnouncement,
    refreshWorkspace,
  } = useApp();

  const [searchParams, setSearchParams] = useSearchParams();
  const initialTabParam = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<
    'staff' | 'reassignments' | 'announcements' | 'logs' | 'migration'
  >(
    initialTabParam === 'announcements' ||
      initialTabParam === 'reassignments' ||
      initialTabParam === 'logs' ||
      initialTabParam === 'migration'
      ? initialTabParam
      : 'staff'
  );

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (
      tabParam === 'staff' ||
      tabParam === 'reassignments' ||
      tabParam === 'announcements' ||
      tabParam === 'logs' ||
      tabParam === 'migration'
    ) {
      setActiveTab(tabParam);
    }
  }, [searchParams]);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Staff search & filters
  const [staffSearch, setStaffSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'All' | StaffRole>('All');
  const [deptFilter, setDeptFilter] = useState<'All' | StaffDepartment>('All');
  const [presenceFilter, setPresenceFilter] = useState<'All' | StaffPresence>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | AccountStatus>('All');

  // Add/Edit staff modal state
  const [staffModalMode, setStaffModalMode] = useState<'add' | 'edit' | null>(null);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<StaffRole>('Desk Officer');
  const [department, setDepartment] = useState<StaffDepartment>(
    'Reception'
  );
  const [extension, setExtension] = useState('115');
  const [presence, setPresence] = useState<StaffPresence>('Online');
  const [initialPassword, setInitialPassword] = useState('');

  // Reassignment state
  const [selectedRequestId, setSelectedRequestId] = useState('');
  const [newVerifierId, setNewVerifierId] = useState('');
  const [reassignReason, setReassignReason] = useState('');

  // Administrator announcement state
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementMessage, setAnnouncementMessage] = useState('');
  const [announcementScope, setAnnouncementScope] =
    useState<AnnouncementTargetScope>('all_active');
  const [announcementDept, setAnnouncementDept] = useState<StaffDepartment>(
    'Reception'
  );
  const [announcementStaffId, setAnnouncementStaffId] = useState('');
  const [announcementRequestId, setAnnouncementRequestId] = useState('');

  // Activity log filter
  const [logSearch, setLogSearch] = useState('');
  const [logActionFilter, setLogActionFilter] = useState<'All' | ActivityLogEntry['actionType']>('All');

  // Local prototype migration inspector
  const localInventory = useMemo(() => inspectLocalPrototypeInventory(), []);
  const [migrationVerifierId, setMigrationVerifierId] = useState('');

  const filteredStaff = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return staff.filter((member) => {
      if (
        roleFilter !== 'All' &&
        member.role !== roleFilter &&
        normalizeStaffRole(member.canonicalRole ?? member.role) !== normalizeStaffRole(roleFilter)
      ) {
        return false;
      }
      if (deptFilter !== 'All' && member.department !== deptFilter) return false;
      if (presenceFilter !== 'All' && member.presence !== presenceFilter) return false;
      if (statusFilter !== 'All' && member.accountStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        member.fullName.toLowerCase().includes(q) ||
        member.username.toLowerCase().includes(q) ||
        member.email.toLowerCase().includes(q) ||
        member.department.toLowerCase().includes(q) ||
        member.role.toLowerCase().includes(q) ||
        member.extension.toLowerCase().includes(q)
      );
    });
  }, [staff, staffSearch, roleFilter, deptFilter, presenceFilter, statusFilter]);

  const reassignableRequests = useMemo(
    () =>
      requests.filter(
        (r) => r.status === 'Pending Verification' || r.status === 'Correction Required'
      ),
    [requests]
  );

  const activeStaffPool = useMemo(
    () => staff.filter((s) => s.accountStatus === 'Active'),
    [staff]
  );

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return activityLogs.filter((l) => {
      if (logActionFilter !== 'All' && l.actionType !== logActionFilter) return false;
      if (!q) return true;
      return (
        l.actorName.toLowerCase().includes(q) ||
        l.actionType.toLowerCase().includes(q) ||
        l.targetRef.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q)
      );
    });
  }, [activityLogs, logSearch, logActionFilter]);

  if (!currentUser || !canAccessAdministration(currentUser)) {
    return (
      <div className="max-w-2xl mx-auto bg-white border border-slate-200 rounded-md p-8 text-center space-y-3">
        <ShieldAlert className="w-8 h-8 text-[#CE1126] mx-auto" aria-hidden="true" />
        <h1 className="text-lg font-bold text-slate-900">Administrator Access Required</h1>
        <p className="text-sm text-slate-600">
          This section is restricted to active Centre Administrator accounts at Dome Ultra DVLA
          Centre. Standard staff accounts cannot manage staff roles, reassign requests, or view the
          centre audit log.
        </p>
      </div>
    );
  }

  const openAddModal = () => {
    setFeedback(null);
    setModalError(null);
    setStaffModalMode('add');
    setEditingMemberId(null);
    setFullName('');
    setUsername('');
    setEmail('');
    setRole('Desk Officer');
    setDepartment('Reception');
    setExtension(String(101 + staff.length));
    setPresence(supabaseConfigured ? 'Offline' : 'Online');
    setInitialPassword('');
  };

  const openEditModal = (member: StaffMember) => {
    setFeedback(null);
    setModalError(null);
    setStaffModalMode('edit');
    setEditingMemberId(member.id);
    setFullName(member.fullName);
    setUsername(member.username);
    setEmail(member.email);
    setRole(member.role);
    setDepartment(member.department);
    setExtension(member.extension);
    setPresence(member.presence);
    setInitialPassword('');
  };

  const handleStaffModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!fullName.trim() || !username.trim() || !email.trim()) {
      setModalError('Full name, username, and email address are required.');
      return;
    }

    setSubmitting(true);
    try {
      if (staffModalMode === 'add') {
        const res = await addStaffMember({
          fullName,
          username,
          email,
          role,
          jobTitle: role,
          department,
          extension,
          presence,
          initialPassword: initialPassword.trim() || undefined,
        });
        if (!res.ok) {
          setModalError(res.error ?? 'Could not add staff account.');
          return;
        }
        setFeedback({
          type: 'ok',
          text: res.invited
            ? `Created staff profile and emailed Supabase Auth invitation to ${email.trim()}.`
            : `Added staff account for ${fullName.trim()}.`,
        });
        setStaffModalMode(null);
      } else if (staffModalMode === 'edit' && editingMemberId) {
        const res = await updateStaffMember(editingMemberId, {
          fullName: fullName.trim(),
          username: username.trim().toLowerCase(),
          email: email.trim().toLowerCase(),
          role,
          department,
          extension: extension.trim(),
          presence,
        });
        if (!res.ok) {
          setModalError(res.error ?? 'Could not update staff account.');
          return;
        }
        setFeedback({ type: 'ok', text: `Updated staff details for ${fullName.trim()}.` });
        setStaffModalMode(null);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleReassignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await reassignRequest(selectedRequestId, newVerifierId, reassignReason);
      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error ?? 'Unable to reassign request.' });
        return;
      }
      setFeedback({
        type: 'ok',
        text: 'Verification request reassigned and recorded in revision and audit history.',
      });
      setSelectedRequestId('');
      setNewVerifierId('');
      setReassignReason('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAnnouncementSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const linkedRequest = announcementRequestId
      ? requests.find((r) => r.id === announcementRequestId)
      : undefined;

    setSubmitting(true);
    try {
      const res = await publishAnnouncement({
        title: announcementTitle,
        message: announcementMessage,
        targetScope: announcementScope,
        targetDepartment: announcementScope === 'department' ? announcementDept : undefined,
        targetStaffId: announcementScope === 'staff_member' ? announcementStaffId : undefined,
        requestId: linkedRequest?.id,
        requestReference: linkedRequest?.referenceNumber,
      });

      if (!res.ok) {
        setFeedback({ type: 'err', text: res.error ?? 'Unable to publish announcement.' });
        return;
      }

      setFeedback({
        type: 'ok',
        text: `Important administrator announcement sent to ${res.recipientCount} active staff account(s).`,
      });
      setAnnouncementTitle('');
      setAnnouncementMessage('');
      setAnnouncementRequestId('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportLocalBackup = () => {
    const json = buildLocalPrototypeExportPayload();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `dvla-desk-local-prototype-backup-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pb-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Dome Ultra DVLA Centre ·{' '}
            {supabaseConfigured
              ? 'Staff Management & Centre Administration (Supabase PostgreSQL)'
              : 'Staff Management & Centre Administration (Local Storage)'}
          </p>
          <h1 className="text-2xl font-bold text-slate-900 mt-0.5">
            Staff Management & Administration
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-medium text-slate-600 tabular-nums">
            Pilot Capacity:{' '}
            <strong className="text-[#0C2340]">
              {staff.length} / {pilotLimit}
            </strong>{' '}
            seats
          </span>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0C2340] rounded-md hover:bg-[#143661] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add Staff Member</span>
          </button>
        </div>
      </div>

      {/* Security Enforcement Notice */}
      <div className="p-4 bg-slate-100 border border-slate-200 rounded-md flex items-start gap-3 text-xs text-slate-700">
        <Shield className="w-4 h-4 text-[#0C2340] shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-semibold text-slate-900">
            {supabaseConfigured
              ? 'Server-Enforced PostgreSQL RLS & Edge Function RBAC Active'
              : 'Frontend Prototype RBAC vs. Prepared Server-Enforced Permissions'}
          </p>
          <p>
            <strong>UI Layer:</strong> {PERMISSION_ARCHITECTURE_BOUNDARY.frontendScope}
          </p>
          <p className="text-slate-600">
            <strong>Backend Enforcement:</strong> {PERMISSION_ARCHITECTURE_BOUNDARY.serverScope}
          </p>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-md border flex items-start gap-2.5 text-xs ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-[#006B3F]'
              : 'bg-red-50 border-red-200 text-[#CE1126]'
          }`}
          role="status"
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="inline-flex flex-wrap items-center p-1 bg-slate-100 rounded-md border border-slate-200">
        <button
          type="button"
          onClick={() => {
            setActiveTab('staff');
            setSearchParams({});
          }}
          className={`px-4 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
            activeTab === 'staff'
              ? 'bg-white text-[#0C2340] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Staff Management ({staff.length}/{pilotLimit})
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('reassignments');
            setSearchParams({ tab: 'reassignments' });
          }}
          className={`px-4 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
            activeTab === 'reassignments'
              ? 'bg-white text-[#0C2340] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Assign & Reassign Requests
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('announcements');
            setSearchParams({ tab: 'announcements' });
          }}
          className={`px-4 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
            activeTab === 'announcements'
              ? 'bg-white text-[#0C2340] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Centre Announcements
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('logs');
            setSearchParams({ tab: 'logs' });
          }}
          className={`px-4 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
            activeTab === 'logs'
              ? 'bg-white text-[#0C2340] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Audit Logs ({activityLogs.length})
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('migration');
            setSearchParams({ tab: 'migration' });
          }}
          className={`px-4 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
            activeTab === 'migration'
              ? 'bg-white text-[#0C2340] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Local Data & Migration
        </button>
      </div>

      {/* Tab 1: Staff Management */}
      {activeTab === 'staff' && (
        <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="p-4 border-b border-slate-200 bg-slate-50 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
              <span>
                Dome Ultra office pilot is capped at <strong>{pilotLimit}</strong> staff accounts.
                {supabaseConfigured
                  ? ' Staff provisioning and suspension run server-side via the admin-manage-staff Edge Function.'
                  : ' Suspend or remove a demo seat to test adding a new account.'}
              </span>
              <span className="tabular-nums font-medium text-slate-700">
                Showing {filteredStaff.length} of {staff.length} staff
              </span>
            </div>

            {/* Staff Search & Filter Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <div className="lg:col-span-4 relative">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={staffSearch}
                  onChange={(e) => setStaffSearch(e.target.value)}
                  placeholder="Search name, username, email, ext..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
                />
              </div>

              <div className="lg:col-span-2">
                <select
                  aria-label="Filter staff by role"
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as 'All' | StaffRole)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                >
                  <option value="All">Role: All</option>
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <select
                  aria-label="Filter staff by department"
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value as 'All' | StaffDepartment)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                >
                  <option value="All">Dept: All</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <select
                  aria-label="Filter staff by availability"
                  value={presenceFilter}
                  onChange={(e) => setPresenceFilter(e.target.value as 'All' | StaffPresence)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                >
                  <option value="All">Status: All Presence</option>
                  {PRESENCES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <select
                  aria-label="Filter staff by account status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'All' | AccountStatus)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                >
                  <option value="All">Account: All</option>
                  <option value="Active">Active</option>
                  <option value="Suspended">Suspended</option>
                </select>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-3 px-4 font-semibold">Staff Member</th>
                  <th className="py-3 px-4 font-semibold">Username / Ext.</th>
                  <th className="py-3 px-4 font-semibold">Department</th>
                  <th className="py-3 px-4 font-semibold">Role</th>
                  <th className="py-3 px-4 font-semibold">Presence</th>
                  <th className="py-3 px-4 font-semibold">Account Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredStaff.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 px-4 text-center text-sm text-slate-500">
                      No staff accounts match the active search or filter criteria.
                    </td>
                  </tr>
                ) : (
                  filteredStaff.map((member) => {
                    const isSelf = member.id === currentUser.id;
                    const canonical = normalizeStaffRole(member.canonicalRole ?? member.role);
                    return (
                      <tr key={member.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <StaffAvatar
                              name={member.fullName}
                              color={member.avatarColor}
                              avatarUrl={member.avatarUrl}
                              size="sm"
                            />
                            <div>
                              <div className="font-semibold text-slate-900">
                                {member.fullName}
                                {isSelf ? ' (You)' : ''}
                              </div>
                              <div className="text-[11px] text-slate-500">{member.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                          {member.username} · Ext. {member.extension}
                        </td>
                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                          {member.department}
                        </td>
                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                          <div>{member.role}</div>
                          <div className="text-[10px] font-mono text-slate-400">{canonical}</div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <PresenceStatusLabel presence={member.presence} />
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <AccountStatusLabel status={member.accountStatus} />
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(member)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100"
                            >
                              <Edit3 className="w-3 h-3" aria-hidden="true" />
                              <span>Edit</span>
                            </button>

                            {supabaseConfigured && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await sendStaffPasswordReset(member.id);
                                  setFeedback(
                                    res.ok
                                      ? {
                                          type: 'ok',
                                          text: `Password reset email dispatched to ${member.email}.`,
                                        }
                                      : {
                                          type: 'err',
                                          text: res.error ?? 'Unable to dispatch password reset.',
                                        }
                                  );
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0C2340] bg-white border border-slate-300 rounded hover:bg-slate-100"
                                title="Send Supabase password reset email"
                              >
                                <KeyRound className="w-3 h-3" aria-hidden="true" />
                                <span>Reset PW</span>
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isSelf}
                              onClick={async () => {
                                const res = await toggleStaffAccountStatus(member.id);
                                if (!res.ok) {
                                  setFeedback({
                                    type: 'err',
                                    text: res.error ?? 'Unable to update account status.',
                                  });
                                  return;
                                }
                                setFeedback({
                                  type: 'ok',
                                  text: `${
                                    member.accountStatus === 'Active' ? 'Suspended' : 'Activated'
                                  } account for ${member.fullName}.`,
                                });
                              }}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border ${
                                isSelf
                                  ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                  : member.accountStatus === 'Active'
                                    ? 'bg-white text-[#CE1126] border-red-200 hover:bg-red-50'
                                    : 'bg-white text-[#006B3F] border-emerald-200 hover:bg-emerald-50'
                              }`}
                            >
                              {member.accountStatus === 'Active' ? (
                                <>
                                  <UserX className="w-3 h-3" aria-hidden="true" />
                                  <span>Suspend</span>
                                </>
                              ) : (
                                <>
                                  <UserCheck className="w-3 h-3" aria-hidden="true" />
                                  <span>Activate</span>
                                </>
                              )}
                            </button>

                            {!isSelf && !supabaseConfigured && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await removeStaffMember(member.id);
                                  if (!res.ok) {
                                    setFeedback({
                                      type: 'err',
                                      text: res.error ?? 'Unable to remove staff seat.',
                                    });
                                    return;
                                  }
                                  setFeedback({
                                    type: 'ok',
                                    text: `Removed demo seat for ${member.fullName}.`,
                                  });
                                }}
                                className="p-1.5 text-slate-400 hover:text-[#CE1126] rounded"
                                title="Remove demo seat"
                                aria-label={`Remove ${member.fullName}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Tab 2: Request Assignment & Reassignment */}
      {activeTab === 'reassignments' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={(e) => void handleReassignSubmit(e)}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-md p-5 space-y-4"
          >
            <div className="pb-3 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                Reassign Verification Request
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Every reassignment is permanently logged in the revision history and audit log.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Select Active Request *
              </label>
              <select
                value={selectedRequestId}
                onChange={(e) => setSelectedRequestId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                required
              >
                <option value="">Choose a request...</option>
                {reassignableRequests.map((req) => (
                  <option key={req.id} value={req.id}>
                    {req.referenceNumber} · {req.category} (Current: {req.assignedVerifierName})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Assign to New Verifier *
              </label>
              <select
                value={newVerifierId}
                onChange={(e) => setNewVerifierId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                required
              >
                <option value="">Select verifier...</option>
                {activeStaffPool.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.fullName} — {member.role} ({member.department})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Administrative Reason for Audit Trail *
              </label>
              <textarea
                rows={3}
                value={reassignReason}
                onChange={(e) => setReassignReason(e.target.value)}
                placeholder="e.g. Primary verifier on field inspection duty; reassigned to Senior Verifier."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                required
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0C2340] rounded-md hover:bg-[#143661] disabled:opacity-60"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{submitting ? 'Recording...' : 'Record Reassignment'}</span>
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Active Queue Assignments ({reassignableRequests.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-4 font-semibold">Reference</th>
                    <th className="py-2.5 px-4 font-semibold">Category</th>
                    <th className="py-2.5 px-4 font-semibold">Current Verifier</th>
                    <th className="py-2.5 px-4 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {reassignableRequests.map((req) => (
                    <tr key={req.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono font-semibold text-[#0C2340]">
                        {req.referenceNumber}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">{req.category}</td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        {req.assignedVerifierName}
                      </td>
                      <td className="py-2.5 px-4">
                        <RequestStatusLabel status={req.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Important Administrator Announcements */}
      {activeTab === 'announcements' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={(e) => void handleAnnouncementSubmit(e)}
            className="lg:col-span-6 bg-white border border-slate-200 rounded-md p-5 space-y-4"
          >
            <div className="pb-3 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                Publish Important Administrator Announcement
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Delivers individual notifications to active Dome Ultra staff accounts and records
                an entry in the centre audit log.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Announcement Title *
              </label>
              <input
                type="text"
                value={announcementTitle}
                onChange={(e) => setAnnouncementTitle(e.target.value)}
                placeholder="e.g. Updated Customs Form Verification Procedure"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Target Audience *
              </label>
              <select
                value={announcementScope}
                onChange={(e) =>
                  setAnnouncementScope(e.target.value as AnnouncementTargetScope)
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              >
                <option value="all_active">
                  All Active Staff ({activeStaffPool.length} accounts)
                </option>
                <option value="department">Specific Department</option>
                <option value="staff_member">Individual Staff Member</option>
              </select>
            </div>

            {announcementScope === 'department' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Select Department *
                </label>
                <select
                  value={announcementDept}
                  onChange={(e) => setAnnouncementDept(e.target.value as StaffDepartment)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {announcementScope === 'staff_member' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Select Staff Member *
                </label>
                <select
                  value={announcementStaffId}
                  onChange={(e) => setAnnouncementStaffId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                  required
                >
                  <option value="">Choose active staff member...</option>
                  {activeStaffPool.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.fullName} — {member.department}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Link Related Verification Request (Optional)
              </label>
              <select
                value={announcementRequestId}
                onChange={(e) => setAnnouncementRequestId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              >
                <option value="">None — General Centre Directive</option>
                {requests
                  .filter((r) => r.status !== 'Draft')
                  .map((req) => (
                    <option key={req.id} value={req.id}>
                      {req.referenceNumber} · {req.category} (
                      {req.vehicleRegistrationNumber || req.otherSubjectTitle || req.status})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Announcement Message *
              </label>
              <textarea
                rows={4}
                value={announcementMessage}
                onChange={(e) => setAnnouncementMessage(e.target.value)}
                placeholder="Enter clear operational guidance for Dome Ultra staff..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
                required
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0C2340] rounded-md hover:bg-[#143661] disabled:opacity-60"
            >
              <Megaphone className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{submitting ? 'Sending...' : 'Send Staff Announcement'}</span>
            </button>
          </form>

          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Recent Published Announcements
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Audit record of centre-wide and targeted announcements
              </p>
            </div>
            <div className="divide-y divide-slate-200">
              {activityLogs.filter((l) => l.actionType === 'Announcement Sent').length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No administrator announcements have been sent in this session yet.
                </div>
              ) : (
                activityLogs
                  .filter((l) => l.actionType === 'Announcement Sent')
                  .map((log) => (
                    <div key={log.id} className="px-5 py-3.5 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900">{log.actorName}</span>
                        <span className="font-mono text-[11px] text-[#0C2340]">
                          {log.targetRef}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700">{log.details}</p>
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        {formatDateTime(log.timestamp)}
                      </p>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Activity & Audit Logs */}
      {activeTab === 'logs' && (
        <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Centre Audit & Activity Logs
              </h2>
              <p className="text-[11px] text-slate-500">
                Immutable trail of staff management, assignments, reassignments, and verification
                decisions.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <select
                aria-label="Filter audit logs by action type"
                value={logActionFilter}
                onChange={(e) =>
                  setLogActionFilter(e.target.value as 'All' | ActivityLogEntry['actionType'])
                }
                className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
              >
                {LOG_ACTION_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type === 'All' ? 'Action: All' : type}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Filter activity logs..."
                className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md w-full sm:w-64"
              />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-3 px-4 font-semibold">Timestamp</th>
                  <th className="py-3 px-4 font-semibold">Staff Member</th>
                  <th className="py-3 px-4 font-semibold">Action</th>
                  <th className="py-3 px-4 font-semibold">Target</th>
                  <th className="py-3 px-4 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-4 text-center text-sm text-slate-500">
                      No audit log entries match the active filters.
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDateTime(log.timestamp)}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {log.actorName}
                      </td>
                      <td className="py-3 px-4 font-semibold text-[#0C2340] whitespace-nowrap">
                        {log.actionType}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                        {log.targetRef}
                      </td>
                      <td className="py-3 px-4 text-slate-700">{log.details}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Tab 5: Local Data Separation & Safe Migration */}
      {activeTab === 'migration' && (
        <section className="bg-white border border-slate-200 rounded-md p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Database className="w-4 h-4 text-[#0C2340]" aria-hidden="true" />
                <span>Local Data Export & Opt-In Migration</span>
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Sample records and demo accounts have been removed. Export or selectively migrate
                user-created local records below.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportLocalBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0C2340] bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export Local Prototype JSON</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-md">
              <p className="text-slate-500">Sample Requests Present</p>
              <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                {localInventory.seededDemoRequestCount}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Excluded from production sync
              </p>
            </div>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-md">
              <p className="text-slate-500">User-Created Local Requests</p>
              <p className="text-xl font-bold text-[#0C2340] mt-1 tabular-nums">
                {localInventory.userCreatedRequests.length}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Created manually in browser storage
              </p>
            </div>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-md">
              <p className="text-slate-500">Custom Local Staff Entries</p>
              <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                {localInventory.customLocalStaff.length}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Provision real Auth users in Staff tab
              </p>
            </div>
          </div>

          {localInventory.userCreatedRequests.length === 0 ? (
            <div className="p-6 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-600 text-center">
              No user-created local prototype verification requests were found in this browser.
            </div>
          ) : (
            <div className="space-y-3">
              {supabaseConfigured && (
                <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 bg-slate-50 border border-slate-200 rounded-md text-xs">
                  <label className="font-semibold text-slate-700 whitespace-nowrap">
                    Assign Imported Requests To Verifier:
                  </label>
                  <select
                    value={migrationVerifierId}
                    onChange={(e) => setMigrationVerifierId(e.target.value)}
                    className="px-3 py-1.5 bg-white border border-slate-300 rounded-md"
                  >
                    <option value="">Select active production verifier...</option>
                    {activeStaffPool.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName} — {m.department}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                {localInventory.userCreatedRequests.map((localReq) => (
                  <div
                    key={localReq.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <p className="font-mono font-semibold text-[#0C2340]">
                        {localReq.referenceNumber} · {localReq.category}
                      </p>
                      <p className="text-slate-700 mt-0.5">
                        Reg: {localReq.vehicleRegistrationNumber || '—'} · VIN:{' '}
                        {localReq.chassisNumber || '—'} · Status: {localReq.status}
                      </p>
                    </div>
                    {supabaseConfigured ? (
                      <button
                        type="button"
                        onClick={async () => {
                          setFeedback(null);
                          const res = await migrateUserCreatedRequestToSupabase({
                            actor: currentUser,
                            localRequest: localReq,
                            targetVerifierId: migrationVerifierId,
                          });
                          if (!res.ok) {
                            setFeedback({ type: 'err', text: res.error });
                            return;
                          }
                          await refreshWorkspace();
                          setFeedback({
                            type: 'ok',
                            text: `Imported ${localReq.referenceNumber} into PostgreSQL as ${res.newReferenceNumber}.`,
                          });
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0C2340] rounded hover:bg-[#143661] whitespace-nowrap"
                      >
                        <UploadCloud className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Import to Supabase</span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-500">
                        Connect Supabase to import
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Add / Edit Staff Modal */}
      {staffModalMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 border-t-2 border-t-[#FCD116] rounded-lg shadow-xl overflow-hidden">
            <div className="px-5 py-4 bg-gradient-to-r from-[#064b2c] via-[#08783e] to-[#078840] text-white flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <UserCheck className="w-4 h-4 text-[#FCD116]" aria-hidden="true" />
                {staffModalMode === 'add' ? 'Add Pilot Staff Account' : 'Edit Staff Details'}
              </h3>
              <button
                type="button"
                onClick={() => setStaffModalMode(null)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleStaffModalSubmit(e)} className="p-5 space-y-4">
              {modalError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded text-xs text-[#CE1126]">
                  {modalError}
                </div>
              )}

              {staffModalMode === 'add' && staff.length >= pilotLimit && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded text-xs text-amber-900">
                  Pilot limit reached ({staff.length}/{pilotLimit} accounts). Close this modal and
                  free capacity before adding a new staff member.
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Kweku Mensah"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Username *
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. k.mensah"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Extension
                  </label>
                  <input
                    type="text"
                    value={extension}
                    onChange={(e) => setExtension(e.target.value)}
                    placeholder="113"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Staff Email *
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="k.mensah@dome-ultra.internal"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  required
                />
              </div>

              {staffModalMode === 'add' && supabaseConfigured && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Initial Temporary Password (Optional)
                  </label>
                  <input
                    type="password"
                    value={initialPassword}
                    onChange={(e) => setInitialPassword(e.target.value)}
                    placeholder="Leave blank to email Supabase Auth invite"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    minLength={8}
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Min 8 characters if specified; otherwise an email invitation link is sent.
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Role
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as StaffRole)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r} ({normalizeStaffRole(r)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Department
                  </label>
                  <select
                    value={department}
                    onChange={(e) => setDepartment(e.target.value as StaffDepartment)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={d.name}>
                        {d.name} ({d.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Availability Status
                </label>
                <select
                  value={presence}
                  onChange={(e) => setPresence(e.target.value as StaffPresence)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                >
                  {PRESENCES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setStaffModalMode(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#08783e] rounded-md hover:bg-[#006B3F] disabled:opacity-60"
                >
                  {submitting
                    ? 'Saving...'
                    : staffModalMode === 'add'
                      ? 'Create Account'
                      : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
