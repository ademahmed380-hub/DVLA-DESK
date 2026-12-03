import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, ExternalLink, Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { filterVisibleRequests, isAdministrator } from '../services/permissions';
import type { RequestCategory, RequestStatus } from '../types';
import { RequestStatusLabel, formatDateTime } from '../components/StatusIndicator';

type HistoryStatusFilter =
  | 'All'
  | 'Pending'
  | 'Approved'
  | 'Correction Requested'
  | 'Completed'
  | 'Draft';

const STATUS_FILTERS: Array<{ value: HistoryStatusFilter; label: string }> = [
  { value: 'All', label: 'All' },
  { value: 'Pending', label: 'Pending' },
  { value: 'Approved', label: 'Approved' },
  { value: 'Correction Requested', label: 'Correction Requested' },
  { value: 'Completed', label: 'Completed' },
  { value: 'Draft', label: 'Draft' },
];

const CATEGORY_FILTERS: Array<'All' | RequestCategory> = [
  'All',
  'Vehicle Registration',
  'Ownership Transfer',
  'Roadworthy',
  'Other',
];

function matchesHistoryStatus(status: RequestStatus, filter: HistoryStatusFilter): boolean {
  switch (filter) {
    case 'All':
      return true;
    case 'Pending':
      return status === 'Pending Verification';
    case 'Approved':
      return status === 'Approved';
    case 'Correction Requested':
      return status === 'Correction Required';
    case 'Completed':
      return status === 'Approved';
    case 'Draft':
      return status === 'Draft';
  }
}

export const VerificationHistoryPage: React.FC = () => {
  const { requests, currentUser, supabaseConfigured } = useApp();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<HistoryStatusFilter>('All');
  const [categoryFilter, setCategoryFilter] = useState<'All' | RequestCategory>('All');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const visibleRequests = useMemo(
    () => filterVisibleRequests(currentUser, requests),
    [currentUser, requests]
  );

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleRequests.filter((req) => {
      if (!matchesHistoryStatus(req.status, statusFilter)) return false;
      if (categoryFilter !== 'All' && req.category !== categoryFilter) return false;
      if (!q) return true;

      const revisionMatch = req.revisions.some(
        (rev) =>
          rev.comments.toLowerCase().includes(q) ||
          (rev.snapshot?.vehicleRegistrationNumber ?? '').toLowerCase().includes(q) ||
          (rev.snapshot?.chassisNumber ?? '').toLowerCase().includes(q)
      );

      return (
        req.referenceNumber.toLowerCase().includes(q) ||
        req.vehicleRegistrationNumber.toLowerCase().includes(q) ||
        req.chassisNumber.toLowerCase().includes(q) ||
        req.transactionReference.toLowerCase().includes(q) ||
        req.requesterName.toLowerCase().includes(q) ||
        req.assignedVerifierName.toLowerCase().includes(q) ||
        (req.latestDecisionComments ?? '').toLowerCase().includes(q) ||
        revisionMatch
      );
    });
  }, [visibleRequests, searchQuery, statusFilter, categoryFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pb-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Dome Ultra DVLA Centre ·{' '}
            {isAdministrator(currentUser)
              ? 'All Centre Verification Records'
              : 'Requests Submitted By or Assigned to You'}{' '}
            ({supabaseConfigured ? 'Supabase PostgreSQL' : 'DEMO DATA · Local prototype storage'})
          </p>
          <h1 className="text-2xl font-bold text-slate-900 mt-0.5">
            Verification History
          </h1>
        </div>
        <Link
          to="/requests/new"
          className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold bg-[#0C2340] text-white rounded-md hover:bg-[#143661] transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          New Verification Request
        </Link>
      </div>

      {/* Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-md p-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search reference, reg number, chassis, staff, or decision comments..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'All' | RequestCategory)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
            >
              {CATEGORY_FILTERS.map((cat) => (
                <option key={cat} value={cat}>
                  Category: {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as HistoryStatusFilter)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
            >
              {STATUS_FILTERS.map((st) => (
                <option key={st.value} value={st.value}>
                  Status: {st.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Quick Segmented Status Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
          {STATUS_FILTERS.map((st) => {
            const count = visibleRequests.filter((r) => matchesHistoryStatus(r.status, st.value)).length;
            const active = statusFilter === st.value;
            return (
              <button
                key={st.value}
                type="button"
                onClick={() => setStatusFilter(st.value)}
                className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0C2340] text-white border-[#0C2340]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {st.label} <span className="tabular-nums opacity-80">({count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* History Table */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-3 px-4 font-semibold whitespace-nowrap">Reference</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">Category</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">Requester</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">Assigned Verifier</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">Date Submitted</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">Date Decided</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">Status</th>
                <th className="py-3 px-4 font-semibold min-w-[220px]">Decision Comments</th>
                <th className="py-3 px-4 font-semibold text-right whitespace-nowrap">
                  Revisions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredRequests.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 px-4 text-center text-sm text-slate-500">
                    No verification history records match the active filters.
                  </td>
                </tr>
              ) : (
                filteredRequests.map((req) => {
                  const isExpanded = expandedId === req.id;
                  return (
                    <React.Fragment key={req.id}>
                      <tr className="hover:bg-slate-50 align-top">
                        <td className="py-3 px-4 font-mono font-semibold text-[#0C2340] whitespace-nowrap">
                          <Link to={`/requests/${req.id}`} className="hover:underline">
                            {req.referenceNumber}
                          </Link>
                        </td>
                        <td className="py-3 px-4 text-slate-900 whitespace-nowrap">
                          <div>{req.category}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {req.vehicleRegistrationNumber || '—'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                          {req.requesterName}
                        </td>
                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                          {req.assignedVerifierName}
                        </td>
                        <td className="py-3 px-4 text-slate-600 tabular-nums whitespace-nowrap">
                          {formatDateTime(req.submittedAt)}
                        </td>
                        <td className="py-3 px-4 text-slate-600 tabular-nums whitespace-nowrap">
                          {formatDateTime(req.decidedAt)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <RequestStatusLabel status={req.status} />
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          {req.latestDecisionComments ? (
                            <p className="line-clamp-2">{req.latestDecisionComments}</p>
                          ) : (
                            <span className="text-slate-400">Awaiting decision</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setExpandedId(isExpanded ? null : req.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded hover:bg-slate-200"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              <span className="tabular-nums">
                                {req.revisions.length} rev
                              </span>
                            </button>
                            <Link
                              to={
                                req.status === 'Draft'
                                  ? `/requests/new?draft=${req.id}`
                                  : `/requests/${req.id}`
                              }
                              className="p-1.5 text-[#0C2340] hover:bg-slate-100 rounded"
                              title="Open full request"
                              aria-label={`Open ${req.referenceNumber}`}
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </Link>
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={9} className="px-6 py-4 border-t border-slate-200">
                            <div className="space-y-2">
                              <p className="text-xs font-semibold text-slate-900">
                                Full Revision & Decision Audit Trail ({req.referenceNumber})
                              </p>
                              <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-md">
                                {req.revisions.map((rev) => (
                                  <div
                                    key={rev.id}
                                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs"
                                  >
                                    <div className="space-y-1">
                                      <div>
                                        <span className="font-semibold text-[#0C2340]">
                                          v{rev.version} · {rev.action}
                                        </span>{' '}
                                        <span className="text-slate-600">by {rev.actorName}</span>
                                      </div>
                                      <p className="text-slate-700">{rev.comments}</p>
                                      {rev.snapshot && (
                                        <p className="text-[11px] font-mono text-slate-500">
                                          Snapshot · Reg:{' '}
                                          {rev.snapshot.vehicleRegistrationNumber || '—'} · VIN:{' '}
                                          {rev.snapshot.chassisNumber || '—'} · Txn:{' '}
                                          {rev.snapshot.transactionReference || '—'}
                                          {rev.snapshot.engineNumber
                                            ? ` · Engine: ${rev.snapshot.engineNumber}`
                                            : ''}
                                        </p>
                                      )}
                                    </div>
                                    <div className="text-left sm:text-right shrink-0">
                                      <div className="font-medium text-slate-700">
                                        {rev.statusAfter}
                                      </div>
                                      <div className="text-[11px] text-slate-500 tabular-nums">
                                        {formatDateTime(rev.timestamp)}
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 text-xs text-slate-600 flex items-center justify-between">
          <span>
            Showing {filteredRequests.length} of {visibleRequests.length} accessible verification
            records
          </span>
          <span>
            {supabaseConfigured
              ? 'Previous submissions, revisions & decisions persisted in Supabase PostgreSQL'
              : 'Previous submissions & decisions preserved in local prototype storage'}
          </span>
        </div>
      </div>
    </div>
  );
};
