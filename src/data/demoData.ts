import type {
  ActivityLogEntry,
  CallHistoryItem,
  Department,
  NotificationItem,
  StaffMember,
  VerificationRequest,
} from '../types';

export const DEMO_DEPARTMENTS: Department[] = [
  {
    id: 'dept-road',
    code: 'ROAD',
    name: 'Roadworthiness Unit',
    officeName: 'Dome Ultra DVLA Centre',
    createdAt: '2026-01-10T08:00:00Z',
  },
  {
    id: 'dept-insp',
    code: 'INSP',
    name: 'Vehicle Inspection',
    officeName: 'Dome Ultra DVLA Centre',
    createdAt: '2026-01-10T08:00:00Z',
  },
  {
    id: 'dept-vireg',
    code: 'VIREG',
    name: 'Vehicle Inspection & Registration',
    officeName: 'Dome Ultra DVLA Centre',
    createdAt: '2026-01-10T08:00:00Z',
  },
  {
    id: 'dept-regc',
    code: 'RECP',
    name: 'Reception',
    officeName: 'Dome Ultra DVLA Centre',
    createdAt: '2026-01-10T08:00:00Z',
  },
  {
    id: 'dept-licr',
    code: 'LICR',
    name: 'Licensing & Records',
    officeName: 'Dome Ultra DVLA Centre',
    createdAt: '2026-01-10T08:00:00Z',
  },
  {
    id: 'dept-bio',
    code: 'BIO',
    name: 'Biometric Capture Unit',
    officeName: 'Dome Ultra DVLA Centre',
    createdAt: '2026-01-10T08:00:00Z',
  },
  {
    id: 'dept-pext',
    code: 'PEXT',
    name: 'Physical Examination & Eye Test',
    officeName: 'Dome Ultra DVLA Centre',
    createdAt: '2026-01-10T08:00:00Z',
  },
  {
    id: 'dept-fin',
    code: 'FIN',
    name: 'Finance & Accounts',
    officeName: 'Dome Ultra DVLA Centre',
    createdAt: '2026-01-10T08:00:00Z',
  },
  {
    id: 'dept-hr',
    code: 'HR',
    name: 'Human Resource',
    officeName: 'Dome Ultra DVLA Centre',
    createdAt: '2026-01-10T08:00:00Z',
  },
];

export const DEMO_STAFF_MEMBERS: StaffMember[] = [];
export const DEMO_VERIFICATION_REQUESTS: VerificationRequest[] = [];
export const DEMO_NOTIFICATIONS: NotificationItem[] = [];
export const DEMO_ACTIVITY_LOGS: ActivityLogEntry[] = [];
export const DEMO_CALL_HISTORY: CallHistoryItem[] = [];

// IDs from the retired sample fixtures, used only to remove them from saved browser state.
export const LEGACY_DEMO_STAFF_IDS = new Set(
  [
    ...Array.from({ length: 12 }, (_, index) => `staff-${String(index + 1).padStart(2, '0')}`),
    'staff-local-admin',
  ]
);
export const LEGACY_DEMO_REQUEST_IDS = new Set(
  Array.from({ length: 6 }, (_, index) => `req-${String(index + 1).padStart(3, '0')}`)
);
export const LEGACY_DEMO_NOTIFICATION_IDS = new Set(
  Array.from({ length: 8 }, (_, index) => `notif-${String(index + 1).padStart(2, '0')}`)
);
export const LEGACY_DEMO_ACTIVITY_IDS = new Set(
  Array.from({ length: 5 }, (_, index) => `act-${String(index + 1).padStart(2, '0')}`)
);
export const LEGACY_DEMO_CALL_IDS = new Set(
  Array.from({ length: 2 }, (_, index) => `call-${String(index + 1).padStart(2, '0')}`)
);
