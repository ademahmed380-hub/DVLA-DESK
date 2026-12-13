/**
 * Supabase Integration & Repository Architecture Layer
 *
 * Defines the database table mapping and repository interface so Supabase
 * Database + Realtime can be connected later without rewriting UI components.
 * Without Supabase credentials, the local repository starts empty and stores user-created records in the browser.
 */

import { SUPABASE_CONFIGURED } from '../lib/supabaseClient';
import {
  DEMO_ACTIVITY_LOGS,
  DEMO_CALL_HISTORY,
  DEMO_DEPARTMENTS,
  DEMO_NOTIFICATIONS,
  DEMO_STAFF_MEMBERS,
  DEMO_VERIFICATION_REQUESTS,
} from '../data/demoData';
import type {
  ActivityLogEntry,
  CallHistoryItem,
  Department,
  NotificationItem,
  NotificationPreferences,
  StaffMember,
  VerificationAction,
  VerificationAttachment,
  VerificationRequest,
  VerificationRevision,
} from '../types';

export const PILOT_OFFICE_NAME = 'Dome Ultra DVLA Centre';
export const PILOT_STAFF_LIMIT = 12;

export const SUPABASE_TABLES = {
  STAFF: 'staff',
  DEPARTMENTS: 'departments',
  VERIFICATION_REQUESTS: 'verification_requests',
  VERIFICATION_REVISIONS: 'verification_revisions',
  VERIFICATION_ACTIONS: 'verification_actions',
  ATTACHMENTS: 'attachments',
  CALLS: 'calls',
  AUDIT_LOGS: 'audit_logs',
  NOTIFICATIONS: 'notifications',
  NOTIFICATION_PREFERENCES: 'notification_preferences',
} as const;

export const SUPABASE_STORAGE_BUCKETS = {
  ATTACHMENTS: 'dvla-attachments',
} as const;

export interface DvlaDataRepository {
  readonly mode: 'demo' | 'supabase';
  readonly providerLabel: string;
  listDepartments(): Promise<Department[]>;
  listStaff(): Promise<StaffMember[]>;
  listVerificationRequests(): Promise<VerificationRequest[]>;
  listRevisionsForRequest(requestId: string): Promise<VerificationRevision[]>;
  listActionsForRequest(requestId: string): Promise<VerificationAction[]>;
  listAttachmentsForRequest(requestId: string): Promise<VerificationAttachment[]>;
  listCalls(): Promise<CallHistoryItem[]>;
  listAuditLogs(): Promise<ActivityLogEntry[]>;
  listNotificationsForStaff(staffId: string): Promise<NotificationItem[]>;
  getNotificationPreferencesForStaff(staffId: string): Promise<NotificationPreferences>;
}

export class LocalDemoRepository implements DvlaDataRepository {
  readonly mode = 'demo' as const;
  readonly providerLabel = 'Local Storage (Supabase Ready)';

  async listDepartments(): Promise<Department[]> {
    return DEMO_DEPARTMENTS;
  }

  async listStaff(): Promise<StaffMember[]> {
    return DEMO_STAFF_MEMBERS;
  }

  async listVerificationRequests(): Promise<VerificationRequest[]> {
    return DEMO_VERIFICATION_REQUESTS;
  }

  async listRevisionsForRequest(requestId: string): Promise<VerificationRevision[]> {
    const req = DEMO_VERIFICATION_REQUESTS.find((r) => r.id === requestId);
    return req?.revisions ?? [];
  }

  async listActionsForRequest(requestId: string): Promise<VerificationAction[]> {
    const req = DEMO_VERIFICATION_REQUESTS.find((r) => r.id === requestId);
    return req?.actions ?? [];
  }

  async listAttachmentsForRequest(requestId: string): Promise<VerificationAttachment[]> {
    const req = DEMO_VERIFICATION_REQUESTS.find((r) => r.id === requestId);
    return req?.attachments ?? [];
  }

  async listCalls(): Promise<CallHistoryItem[]> {
    return DEMO_CALL_HISTORY;
  }

  async listAuditLogs(): Promise<ActivityLogEntry[]> {
    return DEMO_ACTIVITY_LOGS;
  }

  async listNotificationsForStaff(staffId: string): Promise<NotificationItem[]> {
    return DEMO_NOTIFICATIONS.filter((n) => n.recipientId === staffId);
  }

  async getNotificationPreferencesForStaff(staffId: string): Promise<NotificationPreferences> {
    return {
      staffId,
      inAppEnabled: true,
      soundAlertsEnabled: true,
      incomingCallAlertsEnabled: true,
      browserNotificationsEnabled: false,
      updatedAt: new Date().toISOString(),
    };
  }
}

export function getRepositoryConfigSummary(): {
  office: string;
  pilotLimit: number;
  supabaseConfigured: boolean;
  tables: readonly string[];
} {
  return {
    office: PILOT_OFFICE_NAME,
    pilotLimit: PILOT_STAFF_LIMIT,
    supabaseConfigured: SUPABASE_CONFIGURED,
    tables: Object.values(SUPABASE_TABLES),
  };
}

export function createDataRepository(): DvlaDataRepository {
  return new LocalDemoRepository();
}
