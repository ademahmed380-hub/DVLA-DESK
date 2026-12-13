import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ClipboardList,
  FileClock,
  Info,
  Phone,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { filterVisibleRequests, isAdministrator } from '../services/permissions';
import { StaffAvatar } from '../components/StaffAvatar';
import {
  PresenceStatusLabel,
  RequestStatusLabel,
  formatDateTime,
} from '../components/StatusIndicator';

export const DashboardPage: React.FC = () => {
  const {
    currentUser,
    supabaseConfigured,
    requests,
    staff,
    activityLogs,
    pilotLimit,
    setDirectoryOpen,
    startOutgoingCall,
  } = useApp();

  const navigate = useNavigate();
  const location = useLocation();
  const [queueFilter, setQueueFilter] = useState<'pending' | 'mine' | 'drafts'>('pending');

  useEffect(() => {
    if (location.hash !== '#verification-queue') return;
    setQueueFilter('pending');
    requestAnimationFrame(() => {
      document.getElementById('verification-queue')?.scrollIntoView({ behavior: 'smooth' });
    });
  }, [location.hash]);

  const visibleRequests = useMemo(
    () => filterVisibleRequests(currentUser, requests),
    [currentUser, requests]
  );

  const visibleRequestRefs = useMemo(
    () => new Set(visibleRequests.map((r) => r.referenceNumber)),
    [visibleRequests]
  );

  const visibleActivityLogs = useMemo(() => {
    if (isAdministrator(currentUser)) return activityLogs;
    return activityLogs.filter(
      (act) =>
        act.actorId === currentUser?.id ||
        visibleRequestRefs.has(act.targetRef)
    );
  }, [activityLogs, currentUser, visibleRequestRefs]);

  const counts = useMemo(() => {
    const pending = visibleRequests.filter((r) => r.status === 'Pending Verification').length;
    const approved = visibleRequests.filter((r) => r.status === 'Approved').length;
    const correction = visibleRequests.filter((r) => r.status === 'Correction Required').length;
    const activeOnline = staff.filter(
      (s) => s.accountStatus === 'Active' && s.presence === 'Online'
    ).length;
    return { pending, approved, correction, activeOnline };
  }, [visibleRequests, staff]);

  const queueItems = useMemo(() => {
    if (queueFilter === 'drafts') {
      return visibleRequests.filter((r) => r.status === 'Draft');
    }
    if (queueFilter === 'mine' && currentUser) {
      return visibleRequests.filter(
        (r) =>
          r.assignedVerifierId === currentUser.id &&
          (r.status === 'Pending Verification' || r.status === 'Correction Required')
      );
    }
    return visibleRequests.filter(
      (r) => r.status === 'Pending Verification' || r.status === 'Correction Required'
    );
  }, [visibleRequests, queueFilter, currentUser]);

  const featuredStaff = useMemo(() => {
    return staff
      .filter((s) => s.id !== currentUser?.id && s.accountStatus === 'Active')
      .slice(0, 5);
  }, [staff, currentUser]);

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#17251f] via-[#08783e] to-[#08a447] px-6 py-6 sm:px-8 sm:py-7 text-white shadow-sm">
        <div className="absolute -right-10 -top-20 h-56 w-56 rounded-full bg-white/10" aria-hidden="true" />
        <div className="absolute right-24 -bottom-28 h-48 w-48 rounded-full bg-white/5" aria-hidden="true" />
        <div className="relative z-10 max-w-4xl">
          <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-green-100">
            <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
            Verification Dashboard
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
            Verification Queue Summary
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/80">
            Review vehicle verification requests and continue work from the workspace navigation.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-medium">
              Dome Ultra DVLA Centre
            </span>
            <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-medium">
              {currentUser?.fullName}
            </span>
            <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-medium">
              {counts.pending + counts.correction} active reviews
            </span>
            {!supabaseConfigured && (
              <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-medium">
                Local demo workspace
              </span>
            )}
          </div>
        </div>
      </section>

      <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white/75 px-4 py-3 text-center text-xs text-slate-600 shadow-sm">
        <Info className="h-4 w-4 shrink-0 text-[#08783e]" aria-hidden="true" />
        <p>
          Use the navigation to start a request or jump to pending reviews.
        </p>
      </div>

      <section aria-labelledby="verification-actions-heading">
        <div className="mb-3">
          <h2 id="verification-actions-heading" className="text-base font-semibold text-slate-900">
            Verification Actions
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Review your centre activity or contact colleagues.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Link
            to="/history"
            className="group flex min-h-40 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-green-200 hover:shadow-md"
          >
            <span className="mb-3 flex h-9 w-9 items-center justify-center rounded-full bg-green-100 text-[#08783e]">
              <FileClock className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-sm font-semibold text-slate-900">Verification History</span>
            <span className="mt-1 flex-1 text-xs leading-relaxed text-slate-500">
              Find completed verifications and review their decision history.
            </span>
            <span className="mt-4 inline-flex items-center gap-2 rounded-md bg-[#138b3d] px-3 py-2 text-xs font-semibold text-white transition group-hover:bg-[#08783e]">
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              Open History
            </span>
          </Link>

          <button
            type="button"
            onClick={() => setDirectoryOpen(true)}
            className="group flex min-h-40 flex-col rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-green-200 hover:shadow-md"
          >
            <span className="mb-3 flex h-9 w-9 items-center justify-center rounded-full bg-green-100 text-[#08783e]">
              <Users className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-sm font-semibold text-slate-900">Office Colleagues</span>
            <span className="mt-1 flex-1 text-xs leading-relaxed text-slate-500">
              Check staff availability and contact your centre colleagues.
            </span>
            <span className="mt-4 inline-flex items-center gap-2 rounded-md bg-[#138b3d] px-3 py-2 text-xs font-semibold text-white transition group-hover:bg-[#08783e]">
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              Open Directory
            </span>
          </button>
        </div>
      </section>

      <section aria-label="Verification Summary Metrics">
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
            <p className="text-[11px] font-medium text-slate-500">Pending Verification</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">{counts.pending}</p>
            <p className="text-[11px] text-amber-700">Awaiting verifier decision</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
            <p className="text-[11px] font-medium text-slate-500">Approved Requests</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">{counts.approved}</p>
            <p className="text-[11px] text-[#006B3F]">Confirmed in verification log</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
            <p className="text-[11px] font-medium text-slate-500">Requiring Correction</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">{counts.correction}</p>
            <p className="text-[11px] text-[#CE1126]">Returned to requester</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
            <p className="text-[11px] font-medium text-slate-500">Centre Staff Online</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {counts.activeOnline}
              <span className="text-sm font-normal text-slate-400">/{pilotLimit}</span>
            </p>
            <p className="text-[11px] text-slate-600">Dome Ultra pilot roster</p>
          </div>
        </div>
      </section>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Pending Verification Queue Table */}
        <section id="verification-queue" className="scroll-mt-20 xl:col-span-8 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Verification Queue
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isAdministrator(currentUser)
                  ? `All centre verification handoffs and drafts (${
                      supabaseConfigured ? 'PostgreSQL RLS' : 'Local browser persistence'
                    })`
                  : `Requests submitted by or assigned to you (${
                      supabaseConfigured ? 'PostgreSQL RLS' : 'Local browser persistence'
                    })`}
              </p>
            </div>

            <div className="inline-flex items-center p-1 bg-slate-100 rounded-md border border-slate-200 self-start">
              <button
                type="button"
                onClick={() => setQueueFilter('pending')}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  queueFilter === 'pending'
                    ? 'bg-white text-[#0C2340] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Active
              </button>
              <button
                type="button"
                onClick={() => setQueueFilter('mine')}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  queueFilter === 'mine'
                    ? 'bg-white text-[#0C2340] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Assigned to Me
              </button>
              <button
                type="button"
                onClick={() => setQueueFilter('drafts')}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  queueFilter === 'drafts'
                    ? 'bg-white text-[#0C2340] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Drafts
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-3 px-4 font-semibold whitespace-nowrap">Reference</th>
                  <th className="py-3 px-4 font-semibold whitespace-nowrap">Category & Vehicle</th>
                  <th className="py-3 px-4 font-semibold whitespace-nowrap">Requester</th>
                  <th className="py-3 px-4 font-semibold whitespace-nowrap">Assigned Verifier</th>
                  <th className="py-3 px-4 font-semibold whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 font-semibold whitespace-nowrap text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {queueItems.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 px-4 text-center text-sm text-slate-500">
                      No requests found in this queue view.
                    </td>
                  </tr>
                ) : (
                  queueItems.map((req) => (
                    <tr
                      key={req.id}
                      onClick={() =>
                        navigate(
                          req.status === 'Draft'
                            ? `/requests/new?draft=${req.id}`
                            : `/requests/${req.id}`
                        )
                      }
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-[#0C2340] whitespace-nowrap">
                        {req.referenceNumber}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{req.category}</div>
                        <div className="text-slate-500 font-mono truncate max-w-[200px]">
                          {req.vehicleRegistrationNumber || req.otherSubjectTitle || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        {req.requesterName}
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        {req.assignedVerifierName}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <RequestStatusLabel status={req.status} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0C2340] hover:underline">
                          <span>{req.status === 'Draft' ? 'Resume' : 'Review'}</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
            <span>Showing {queueItems.length} queue items</span>
            <Link to="/history" className="font-semibold text-[#0C2340] hover:underline">
              View Full Verification History
            </Link>
          </div>
        </section>

        {/* Right Rail: Staff Directory Preview & Recent Verification Activity */}
        <div className="xl:col-span-4 space-y-6">
          {/* Quick Staff Directory */}
          <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Office Colleagues</h2>
                <p className="text-xs text-slate-500">Dome Ultra Desk · 12-Staff Roster</p>
              </div>
              <button
                type="button"
                onClick={() => setDirectoryOpen(true)}
                className="text-xs font-semibold text-[#0C2340] hover:underline whitespace-nowrap"
              >
                View All ({staff.length})
              </button>
            </div>
            <div className="divide-y divide-slate-200">
              {featuredStaff.map((member) => (
                <div
                  key={member.id}
                  className="px-5 py-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <StaffAvatar
                      name={member.fullName}
                      color={member.avatarColor}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {member.fullName}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {member.department}
                      </p>
                      <div className="mt-0.5">
                        <PresenceStatusLabel presence={member.presence} />
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void startOutgoingCall(member)}
                    className={`p-2 rounded-md border transition-colors shrink-0 ${
                      member.presence === 'Offline'
                        ? 'border-slate-200 text-slate-400 hover:bg-slate-100'
                        : 'border-slate-300 text-[#0C2340] hover:bg-[#0C2340] hover:text-white'
                    }`}
                    aria-label={`Audio call ${member.fullName}`}
                    title={
                      member.presence === 'Offline'
                        ? `${member.fullName} is Offline (click to verify unavailable status)`
                        : `Start WebRTC audio call with ${member.fullName}`
                    }
                  >
                    <Phone className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Recent Verification Activity */}
          <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                Recent Verification Activity
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Click an entry to open the verification record
              </p>
            </div>
            <div className="divide-y divide-slate-200 max-h-[340px] overflow-y-auto">
              {visibleActivityLogs.slice(0, 6).map((act) => {
                const matchedRequest =
                  (act.entityTable === 'verification_requests' && act.entityId
                    ? visibleRequests.find((r) => r.id === act.entityId)
                    : undefined) ??
                  visibleRequests.find((r) => r.referenceNumber === act.targetRef);

                if (matchedRequest) {
                  const targetPath =
                    matchedRequest.status === 'Draft'
                      ? `/requests/new?draft=${matchedRequest.id}`
                      : `/requests/${matchedRequest.id}`;
                  return (
                    <Link
                      key={act.id}
                      to={targetPath}
                      className="block px-5 py-3 space-y-1 hover:bg-slate-50 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900">{act.actionType}</span>
                        <span className="font-mono text-[#0C2340] font-semibold hover:underline">
                          {act.targetRef}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">{act.details}</p>
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        {act.actorName} · {formatDateTime(act.timestamp)}
                      </p>
                    </Link>
                  );
                }

                return (
                  <div key={act.id} className="px-5 py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900">{act.actionType}</span>
                      <span className="font-mono text-[#0C2340] font-medium">
                        {act.targetRef}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">{act.details}</p>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      {act.actorName} · {formatDateTime(act.timestamp)}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
