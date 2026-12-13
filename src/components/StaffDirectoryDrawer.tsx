import React, { useMemo, useState } from 'react';
import { Check, Copy, Mail, Phone, Search, Users, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { StaffDepartment, StaffPresence } from '../types';
import { StaffAvatar } from './StaffAvatar';
import { PresenceStatusLabel } from './StatusIndicator';

const DEPARTMENTS: Array<'All' | StaffDepartment> = [
  'All',
  'Roadworthiness Unit',
  'Administrator',
  'Vehicle Inspection & Registration',
  'Reception',
  'Licensing & Records',
  'Biometric Capture Unit',
  'Physical Examination & Eye Test',
  'Finance & Accounts',
  'Human Resource',
];

const PRESENCE_FILTERS: Array<'All' | StaffPresence> = [
  'All',
  'Online',
  'Busy',
  'Away',
  'Offline',
];

export const StaffDirectoryDrawer: React.FC = () => {
  const {
    staff,
    currentUser,
    supabaseConfigured,
    isDirectoryOpen,
    setDirectoryOpen,
    startOutgoingCall,
    pilotLimit,
  } = useApp();

  const [query, setQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState<'All' | StaffDepartment>('All');
  const [presenceFilter, setPresenceFilter] = useState<'All' | StaffPresence>('All');
  const [contactMemberId, setContactMemberId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredStaff = useMemo(() => {
    const q = query.trim().toLowerCase();
    return staff.filter((member) => {
      if (departmentFilter !== 'All' && member.department !== departmentFilter) {
        return false;
      }
      if (presenceFilter !== 'All' && member.presence !== presenceFilter) {
        return false;
      }
      if (!q) return true;
      return (
        member.fullName.toLowerCase().includes(q) ||
        member.department.toLowerCase().includes(q) ||
        member.role.toLowerCase().includes(q) ||
        member.username.toLowerCase().includes(q) ||
        member.email.toLowerCase().includes(q)
      );
    });
  }, [staff, query, departmentFilter, presenceFilter]);

  const handleCopyEmail = (id: string, email: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(email);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2000);
    }
  };

  if (!isDirectoryOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="staff-directory-title"
    >
      <div className="w-full max-w-2xl bg-white h-full flex flex-col border-l border-slate-200 shadow-xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-green-900/30 flex items-center justify-between gap-4 bg-gradient-to-r from-[#064b2c] via-[#08783e] to-[#078840] text-white">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#FCD116] shrink-0" aria-hidden="true" />
              <h2 id="staff-directory-title" className="text-base font-semibold truncate">
                Staff Directory — Dome Ultra DVLA Centre
              </h2>
            </div>
            <p className="text-xs text-slate-300 mt-0.5 tabular-nums">
              {supabaseConfigured ? 'Live Staff Directory' : 'Local Staff Directory'} · {staff.length} of{' '}
              {pilotLimit} pilot staff seats
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDirectoryOpen(false)}
            className="p-2 rounded-md text-slate-200 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close staff directory"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search, Department & Availability Filter */}
        <div className="p-4 border-b border-slate-200 bg-slate-50 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-8 relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search staff by name, role, department, or email..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#08783e] focus:border-[#08783e]"
              />
            </div>
            <div className="sm:col-span-4">
              <select
                aria-label="Filter by availability"
                value={presenceFilter}
                onChange={(e) => setPresenceFilter(e.target.value as 'All' | StaffPresence)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#08783e]"
              >
                {PRESENCE_FILTERS.map((p) => (
                  <option key={p} value={p}>
                    Availability: {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {DEPARTMENTS.map((dept) => (
              <button
                key={dept}
                type="button"
                onClick={() => setDepartmentFilter(dept)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  departmentFilter === dept
                    ? 'bg-[#08783e] text-white border-[#08783e]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-green-50 hover:border-green-300'
                }`}
              >
                {dept}
              </button>
            ))}
          </div>
        </div>

        {/* Directory List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
          {filteredStaff.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No staff members match your search criteria.
            </div>
          ) : (
            filteredStaff.map((member) => {
              const isSelf = currentUser?.id === member.id;
              const isSuspended = member.accountStatus === 'Suspended';
              const isContactOpen = contactMemberId === member.id;

              return (
                <div key={member.id} className="px-5 py-3.5 hover:bg-slate-50/70 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <StaffAvatar
                        name={member.fullName}
                        color={member.avatarColor}
                        avatarUrl={member.avatarUrl}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {member.fullName}
                          {isSelf ? ' (You)' : ''}
                        </p>
                        <p className="text-xs text-slate-600 truncate">
                          {member.role} · {member.department} · Ext.{' '}
                          <span className="font-mono tabular-nums">{member.extension}</span>
                        </p>
                        <div className="mt-1 flex items-center gap-3">
                          <PresenceStatusLabel presence={member.presence} />
                          {isSuspended && (
                            <span className="text-xs font-medium text-[#CE1126]">
                              Account Suspended
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setContactMemberId(isContactOpen ? null : member.id)
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                          isContactOpen
                            ? 'bg-[#08783e] text-white border-[#08783e]'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Contact</span>
                      </button>

                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => {
                          setDirectoryOpen(false);
                          void startOutgoingCall(member);
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                          isSelf
                            ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                            : isSuspended || member.presence === 'Offline'
                              ? 'bg-slate-50 text-slate-500 border-slate-300 hover:bg-slate-100'
                              : 'bg-white text-[#08783e] border-green-700 hover:bg-[#08783e] hover:text-white hover:border-[#08783e]'
                        }`}
                        title={
                          isSelf
                            ? 'Cannot call your own desk'
                            : isSuspended
                              ? 'Account suspended (click to inspect unavailable status)'
                              : member.presence === 'Offline'
                                ? 'Colleague is Offline (click to verify unavailable handling)'
                                : `Start WebRTC audio call with ${member.fullName}`
                        }
                      >
                        <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Audio Call</span>
                      </button>
                    </div>
                  </div>

                  {isContactOpen && (
                    <div className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-md flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      <div className="space-y-0.5 min-w-0">
                        <p className="font-semibold text-slate-900">
                          Desk Contact Details · Ext.{' '}
                          <span className="font-mono">{member.extension}</span>
                        </p>
                        <p className="text-slate-600 font-mono truncate">{member.email}</p>
                        <p className="text-[11px] text-slate-500">
                          Username: <span className="font-mono">{member.username}</span> ·{' '}
                          {member.department}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopyEmail(member.id, member.email)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white text-slate-700 border border-slate-300 rounded hover:bg-slate-100"
                        >
                          {copiedId === member.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#006B3F]" aria-hidden="true" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Copy Email</span>
                            </>
                          )}
                        </button>
                        <a
                          href={`mailto:${member.email}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-[#08783e] text-white rounded hover:bg-[#006B3F]"
                        >
                          <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Email Desk</span>
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer note */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 text-xs text-slate-600">
          {supabaseConfigured ? (
            <>
              <strong>WebRTC Audio Calling:</strong> Microphone capture, Supabase Realtime
              Broadcast signaling, and browser screen sharing are active.
            </>
          ) : (
            <>
              <strong>WebRTC Audio Calling:</strong> Microphone capture, peer offer creation, and
              screen sharing are active; multi-device peer discovery awaits Supabase Realtime
              signaling.
            </>
          )}
        </div>
      </div>
    </div>
  );
};
