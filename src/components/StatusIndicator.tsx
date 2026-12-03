import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileEdit,
  MinusCircle,
  Radio,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { AccountStatus, RequestStatus, StaffPresence } from '../types';

export const RequestStatusLabel: React.FC<{ status: RequestStatus }> = ({ status }) => {
  switch (status) {
    case 'Approved':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#006B3F] whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Approved</span>
        </span>
      );
    case 'Pending Verification':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Pending Verification</span>
        </span>
      );
    case 'Correction Required':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#CE1126] whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Correction Required</span>
        </span>
      );
    case 'Draft':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
          <FileEdit className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Draft</span>
        </span>
      );
  }
};

export const PresenceStatusLabel: React.FC<{ presence: StaffPresence }> = ({ presence }) => {
  switch (presence) {
    case 'Online':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#006B3F] whitespace-nowrap">
          <Radio className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>Online</span>
        </span>
      );
    case 'Busy':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#CE1126] whitespace-nowrap">
          <MinusCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>Busy</span>
        </span>
      );
    case 'Away':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
          <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>Away</span>
        </span>
      );
    case 'Offline':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 whitespace-nowrap">
          <MinusCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>Offline</span>
        </span>
      );
  }
};

export const AccountStatusLabel: React.FC<{ status: AccountStatus }> = ({ status }) => {
  if (status === 'Active') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#006B3F] whitespace-nowrap">
        <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Active</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#CE1126] whitespace-nowrap">
      <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Suspended</span>
    </span>
  );
};

export function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatDateOnly(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatTimeOnly(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

export function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
