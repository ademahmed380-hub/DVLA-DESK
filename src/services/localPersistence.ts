import {
  LEGACY_DEMO_ACTIVITY_IDS,
  LEGACY_DEMO_CALL_IDS,
  LEGACY_DEMO_NOTIFICATION_IDS,
  LEGACY_DEMO_STAFF_IDS,
  LEGACY_DEMO_REQUEST_IDS,
  DEMO_STAFF_MEMBERS,
} from '../data/demoData';
import type {
  ActivityLogEntry,
  CallHistoryItem,
  NotificationItem,
  NotificationPreferences,
  StaffMember,
  VerificationRequest,
} from '../types';

const STORAGE_KEY = 'dvla_desk_pilot_state_v1';

export interface PersistedDemoState {
  version: 1;
  updatedAt: string;
  staff: StaffMember[];
  requests: VerificationRequest[];
  notifications: NotificationItem[];
  notificationPreferencesByStaff: Record<string, NotificationPreferences>;
  activityLogs: ActivityLogEntry[];
  callHistory: CallHistoryItem[];
}

export function getDefaultDemoState(): PersistedDemoState {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    staff: DEMO_STAFF_MEMBERS,
    requests: [],
    notifications: [],
    notificationPreferencesByStaff: {},
    activityLogs: [],
    callHistory: [],
  };
}

export function loadLocalDemoState(): PersistedDemoState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return getDefaultDemoState();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultDemoState();
    const parsed = JSON.parse(raw) as Partial<PersistedDemoState>;
    if (
      parsed.version !== 1 ||
      !Array.isArray(parsed.staff) ||
      !Array.isArray(parsed.requests) ||
      !Array.isArray(parsed.notifications) ||
      !Array.isArray(parsed.activityLogs) ||
      !Array.isArray(parsed.callHistory)
    ) {
      return getDefaultDemoState();
    }
    const staff = parsed.staff.filter((member) => !LEGACY_DEMO_STAFF_IDS.has(member.id));
    if (LEGACY_DEMO_STAFF_IDS.has(window.localStorage.getItem('dvla_desk_demo_user_id') ?? '')) {
      window.localStorage.removeItem('dvla_desk_demo_user_id');
    }

    const savedPreferences =
      parsed.notificationPreferencesByStaff &&
      typeof parsed.notificationPreferencesByStaff === 'object'
        ? parsed.notificationPreferencesByStaff
        : {};

    return {
      version: 1,
      updatedAt: parsed.updatedAt ?? new Date().toISOString(),
      staff,
      requests: parsed.requests.filter((request) => !LEGACY_DEMO_REQUEST_IDS.has(request.id)),
      notifications: parsed.notifications.filter(
        (notification) => !LEGACY_DEMO_NOTIFICATION_IDS.has(notification.id)
      ),
      notificationPreferencesByStaff: Object.fromEntries(
        Object.entries(savedPreferences).filter(
          ([staffId]) => !LEGACY_DEMO_STAFF_IDS.has(staffId)
        )
      ),
      activityLogs: parsed.activityLogs.filter((entry) => !LEGACY_DEMO_ACTIVITY_IDS.has(entry.id)),
      callHistory: parsed.callHistory.filter((call) => !LEGACY_DEMO_CALL_IDS.has(call.id)),
    };
  } catch {
    return getDefaultDemoState();
  }
}

export function saveLocalDemoState(
  state: Omit<PersistedDemoState, 'version' | 'updatedAt'>
): boolean {
  if (typeof window === 'undefined' || !window.localStorage) {
    return false;
  }

  const payload: PersistedDemoState = {
    version: 1,
    updatedAt: new Date().toISOString(),
    ...state,
  };

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    // Fallback if large base64 DataURLs exceed browser localStorage quota (~5MB)
    try {
      const strippedRequests = payload.requests.map((req) => ({
        ...req,
        attachments: req.attachments.map((att) =>
          att.previewUrl && att.previewUrl.startsWith('data:')
            ? { ...att, previewUrl: undefined }
            : att
        ),
      }));
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ ...payload, requests: strippedRequests })
      );
      return true;
    } catch {
      return false;
    }
  }
}

export function clearLocalDemoState(): PersistedDemoState {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(STORAGE_KEY);
  }
  return getDefaultDemoState();
}
