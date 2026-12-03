import {
  DEMO_ACTIVITY_LOGS,
  DEMO_CALL_HISTORY,
  DEMO_NOTIFICATIONS,
  DEMO_STAFF_MEMBERS,
  DEMO_VERIFICATION_REQUESTS,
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
    requests: DEMO_VERIFICATION_REQUESTS,
    notifications: DEMO_NOTIFICATIONS,
    notificationPreferencesByStaff: {},
    activityLogs: DEMO_ACTIVITY_LOGS,
    callHistory: DEMO_CALL_HISTORY,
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
    return {
      version: 1,
      updatedAt: parsed.updatedAt ?? new Date().toISOString(),
      staff: parsed.staff,
      requests: parsed.requests,
      notifications: parsed.notifications,
      notificationPreferencesByStaff:
        parsed.notificationPreferencesByStaff &&
        typeof parsed.notificationPreferencesByStaff === 'object'
          ? parsed.notificationPreferencesByStaff
          : {},
      activityLogs: parsed.activityLogs,
      callHistory: parsed.callHistory,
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
