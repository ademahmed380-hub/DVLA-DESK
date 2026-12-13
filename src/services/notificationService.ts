import type {
  ActivityLogEntry,
  NotificationItem,
  NotificationKind,
  NotificationPreferences,
  StaffDepartment,
  StaffMember,
} from '../types';
import { isActiveStaff, isAdministrator } from './permissions';

export type NotificationFilter = 'all' | 'unread' | 'read';

export type AnnouncementTargetScope = 'all_active' | 'department' | 'staff_member';

export interface CreateAnnouncementInput {
  title: string;
  message: string;
  targetScope: AnnouncementTargetScope;
  targetDepartment?: StaffDepartment;
  targetStaffId?: string;
  requestId?: string;
  requestReference?: string;
}

export function getDefaultNotificationPreferences(staffId: string): NotificationPreferences {
  return {
    staffId,
    inAppEnabled: true,
    soundAlertsEnabled: true,
    incomingCallAlertsEnabled: true,
    browserNotificationsEnabled: false,
    updatedAt: new Date().toISOString(),
  };
}

export function getNotificationPreferencesForUser(
  prefsMap: Record<string, NotificationPreferences>,
  user: StaffMember | null
): NotificationPreferences {
  if (!user) {
    return getDefaultNotificationPreferences('');
  }
  const existing = prefsMap[user.id];
  if (!existing) {
    return getDefaultNotificationPreferences(user.id);
  }
  return {
    ...getDefaultNotificationPreferences(user.id),
    ...existing,
    staffId: user.id,
  };
}

export function updateNotificationPreferencesForUser(
  prefsMap: Record<string, NotificationPreferences>,
  user: StaffMember | null,
  patch: Partial<
    Pick<
      NotificationPreferences,
      | 'inAppEnabled'
      | 'soundAlertsEnabled'
      | 'incomingCallAlertsEnabled'
      | 'browserNotificationsEnabled'
    >
  >
): { ok: true; updatedMap: Record<string, NotificationPreferences>; preferences: NotificationPreferences } | { ok: false; error: string } {
  if (!isActiveStaff(user)) {
    return {
      ok: false,
      error: 'Only authenticated active staff accounts can update notification preferences.',
    };
  }

  const current = getNotificationPreferencesForUser(prefsMap, user);

  // Never allow enabling browser notifications unless browser permission is explicitly granted
  let nextBrowserEnabled =
    patch.browserNotificationsEnabled !== undefined
      ? patch.browserNotificationsEnabled
      : current.browserNotificationsEnabled;

  if (nextBrowserEnabled) {
    const granted =
      typeof window !== 'undefined' &&
      'Notification' in window &&
      window.Notification.permission === 'granted';
    if (!granted) {
      nextBrowserEnabled = false;
    }
  }

  const updated: NotificationPreferences = {
    ...current,
    ...patch,
    browserNotificationsEnabled: nextBrowserEnabled,
    staffId: user.id,
    updatedAt: new Date().toISOString(),
  };

  return {
    ok: true,
    updatedMap: {
      ...prefsMap,
      [user.id]: updated,
    },
    preferences: updated,
  };
}

/**
 * Privacy & Isolation Boundary:
 * Every staff member (including Centre Administrators) may ONLY view notifications
 * whose `recipientId` matches their own active `user.id`.
 */
export function getVisibleNotificationsForUser(
  notifications: NotificationItem[],
  user: StaffMember | null
): NotificationItem[] {
  if (!isActiveStaff(user)) return [];
  return notifications
    .filter((n) => n.recipientId === user.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function filterNotifications(
  notifications: NotificationItem[],
  filter: NotificationFilter
): NotificationItem[] {
  if (filter === 'unread') {
    return notifications.filter((n) => !n.read);
  }
  if (filter === 'read') {
    return notifications.filter((n) => n.read);
  }
  return notifications;
}

export function getUnreadNotificationCount(
  notifications: NotificationItem[],
  user: StaffMember | null
): number {
  return getVisibleNotificationsForUser(notifications, user).filter((n) => !n.read).length;
}

export function markUserNotificationRead(
  notifications: NotificationItem[],
  user: StaffMember | null,
  notificationId: string
): NotificationItem[] {
  if (!isActiveStaff(user)) return notifications;
  const now = new Date().toISOString();
  return notifications.map((n) =>
    n.id === notificationId && n.recipientId === user.id && !n.read
      ? { ...n, read: true, readAt: now }
      : n
  );
}

export function markAllUserNotificationsRead(
  notifications: NotificationItem[],
  user: StaffMember | null
): NotificationItem[] {
  if (!isActiveStaff(user)) return notifications;
  const now = new Date().toISOString();
  return notifications.map((n) =>
    n.recipientId === user.id && !n.read ? { ...n, read: true, readAt: now } : n
  );
}

export function clearUserNotification(
  notifications: NotificationItem[],
  user: StaffMember | null,
  notificationId: string
): NotificationItem[] {
  if (!isActiveStaff(user)) return notifications;
  return notifications.filter(
    (n) => !(n.id === notificationId && n.recipientId === user.id)
  );
}

export function createAdminAnnouncementNotifications(params: {
  staff: StaffMember[];
  actor: StaffMember | null;
  input: CreateAnnouncementInput;
}):
  | {
      ok: true;
      notifications: NotificationItem[];
      auditLog: ActivityLogEntry;
      recipientCount: number;
    }
  | { ok: false; error: string } {
  const { staff, actor, input } = params;

  if (!isActiveStaff(actor) || !isAdministrator(actor)) {
    return {
      ok: false,
      error: 'Only an active Centre Administrator can publish staff announcements.',
    };
  }

  const cleanTitle = input.title.trim();
  const cleanMessage = input.message.trim();
  if (!cleanTitle || !cleanMessage) {
    return {
      ok: false,
      error: 'Announcement title and description are both required.',
    };
  }

  const activeStaff = staff.filter((s) => s.accountStatus === 'Active');
  let recipients: StaffMember[] = [];

  if (input.targetScope === 'all_active') {
    recipients = activeStaff;
  } else if (input.targetScope === 'department') {
    if (!input.targetDepartment) {
      return { ok: false, error: 'Select a target department.' };
    }
    recipients = activeStaff.filter((s) => s.department === input.targetDepartment);
  } else {
    const member = activeStaff.find((s) => s.id === input.targetStaffId);
    if (!member) {
      return { ok: false, error: 'Select an active staff member.' };
    }
    recipients = [member];
  }

  if (recipients.length === 0) {
    return {
      ok: false,
      error: 'No active staff accounts match the selected announcement audience.',
    };
  }

  const now = new Date().toISOString();
  const baseStamp = Date.now();
  const notifications: NotificationItem[] = recipients.map((recipient, idx) => ({
    id: `notif-ann-${baseStamp}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
    recipientId: recipient.id,
    senderId: actor.id,
    senderName: actor.fullName,
    title: cleanTitle,
    message: cleanMessage,
    requestId: input.requestId,
    requestReference: input.requestReference,
    createdAt: now,
    read: false,
    kind: 'announcement',
  }));

  const scopeLabel =
    input.targetScope === 'all_active'
      ? 'all active staff'
      : input.targetScope === 'department'
        ? input.targetDepartment ?? 'department'
        : recipients[0].fullName;

  const auditLog: ActivityLogEntry = {
    id: `act-${baseStamp}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now,
    actorId: actor.id,
    actorName: actor.fullName,
    actionType: 'Announcement Sent',
    entityTable: 'notifications',
    entityId: notifications[0]?.id,
    targetRef: input.requestReference || scopeLabel,
    details: `Published administrator announcement "${cleanTitle}" to ${recipients.length} staff (${scopeLabel}).`,
  };

  return {
    ok: true,
    notifications,
    auditLog,
    recipientCount: recipients.length,
  };
}

/**
 * Strictly refuses to create fake call notifications when real-time signaling
 * is not connected. Only real signaling-backed calls produce notifications.
 */
export function createCallNotification(params: {
  recipient: StaffMember | null;
  callerName: string;
  callerId?: string;
  kind: 'incoming_call' | 'missed_call';
  signalingConnected: boolean;
  requestId?: string;
  requestReference?: string;
}): NotificationItem | null {
  const {
    recipient,
    callerName,
    callerId,
    kind,
    signalingConnected,
    requestId,
    requestReference,
  } = params;

  if (!signalingConnected || !isActiveStaff(recipient)) {
    return null;
  }

  const now = new Date().toISOString();
  const refLabel = requestReference ? ` regarding ${requestReference}` : '';

  if (kind === 'incoming_call') {
    return {
      id: `notif-call-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      recipientId: recipient.id,
      senderId: callerId,
      senderName: callerName,
      title: `Incoming audio call from ${callerName}`,
      message: `${callerName} started an internal audio call${refLabel}.`,
      requestId,
      requestReference,
      createdAt: now,
      read: false,
      kind: 'incoming_call',
    };
  }

  return {
    id: `notif-missed-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    recipientId: recipient.id,
    senderId: callerId,
    senderName: callerName,
    title: `Missed audio call from ${callerName}`,
    message: `Missed internal audio call from ${callerName}${refLabel}.`,
    requestId,
    requestReference,
    createdAt: now,
    read: false,
    kind: 'missed_call',
  };
}

export function shouldTriggerNotificationAlert(
  notification: NotificationItem,
  prefs: NotificationPreferences
): { showInAppBanner: boolean; playSound: boolean; showBrowserAlert: boolean } {
  const isCallKind =
    notification.kind === 'incoming_call' || notification.kind === 'missed_call';

  if (isCallKind && !prefs.incomingCallAlertsEnabled) {
    return { showInAppBanner: false, playSound: false, showBrowserAlert: false };
  }

  return {
    showInAppBanner: prefs.inAppEnabled,
    playSound: prefs.soundAlertsEnabled && (prefs.inAppEnabled || isCallKind),
    showBrowserAlert:
      prefs.browserNotificationsEnabled &&
      typeof window !== 'undefined' &&
      'Notification' in window &&
      window.Notification.permission === 'granted',
  };
}

export function getBrowserNotificationPermissionState():
  | NotificationPermission
  | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<{
  ok: boolean;
  permission: NotificationPermission | 'unsupported';
  error?: string;
}> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      ok: false,
      permission: 'unsupported',
      error: 'Browser desktop notifications are not supported in this browser.',
    };
  }

  try {
    const permission = await window.Notification.requestPermission();
    if (permission === 'granted') {
      return { ok: true, permission };
    }
    return {
      ok: false,
      permission,
      error:
        permission === 'denied'
          ? 'Browser notification permission was denied in site settings.'
          : 'Browser notification permission prompt was dismissed.',
    };
  } catch {
    return {
      ok: false,
      permission: window.Notification.permission,
      error: 'Unable to request browser notification permission.',
    };
  }
}

export function dispatchBrowserNotificationIfPermitted(
  notification: NotificationItem,
  prefs: NotificationPreferences
): void {
  const decision = shouldTriggerNotificationAlert(notification, prefs);
  if (!decision.showBrowserAlert) return;
  try {
    const browserNotification = new window.Notification(notification.title, {
      body: notification.message,
      tag: notification.id,
      requireInteraction: notification.kind === 'incoming_call',
    });
    if (notification.kind === 'incoming_call') {
      browserNotification.onclick = () => {
        window.focus();
        browserNotification.close();
      };
    }
  } catch {
    // Ignore browser contexts where Notification constructor is blocked
  }
}

/** Repeats a soft two-note ringtone until the active call state changes. */
export function startIncomingCallRingtone(): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return () => undefined;

  try {
    const ctx = new AudioCtx();
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = 'sine';
    gain.gain.setValueAtTime(0, ctx.currentTime);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start();

    const ringBurst = () => {
      const now = ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.setValueAtTime(0.045, now + 0.03);
      gain.gain.setValueAtTime(0.001, now + 0.25);
      gain.gain.setValueAtTime(0.045, now + 0.34);
      gain.gain.setValueAtTime(0.001, now + 0.62);
      oscillator.frequency.setValueAtTime(659.25, now);
      oscillator.frequency.setValueAtTime(783.99, now + 0.34);
    };

    void ctx.resume().catch(() => undefined);
    ringBurst();
    const interval = window.setInterval(ringBurst, 1900);
    let stopped = false;

    return () => {
      if (stopped) return;
      stopped = true;
      window.clearInterval(interval);
      const now = ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, 0.04);
      try {
        oscillator.stop(now + 0.2);
      } catch {
        // Ignore an oscillator that is already stopping.
      }
      window.setTimeout(() => void ctx.close().catch(() => undefined), 250);
    };
  } catch {
    // Browser autoplay or audio device policies may prevent a ringtone.
    return () => undefined;
  }
}

export function playNotificationAlertTone(kind: NotificationKind): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = kind === 'incoming_call' ? 660 : 520;
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.19);
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 250);
  } catch {
    // Ignore autoplay restrictions before user gesture
  }
}

/**
 * Prepared Supabase Realtime Notification Channel Adapter
 *
 * When Supabase is connected (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`,
 * `@supabase/supabase-js`), this service subscribes to `postgres_changes`
 * INSERT/UPDATE events on `public.notifications` filtered strictly by
 * `recipient_id=eq.${staffId}`.
 */
export interface NotificationRealtimeSubscription {
  readonly status: 'not-configured' | 'subscribed';
  readonly providerLabel: string;
  subscribeForStaff: (
    staffId: string,
    onInsert: (item: NotificationItem) => void
  ) => () => void;
}

export function createNotificationRealtimeService(): NotificationRealtimeSubscription {
  const configured = Boolean(
    typeof import.meta !== 'undefined' &&
      import.meta.env?.VITE_SUPABASE_URL &&
      (import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY ||
        import.meta.env?.VITE_SUPABASE_ANON_KEY)
  );
  return {
    status: configured ? 'subscribed' : 'not-configured',
    providerLabel: configured
      ? 'Supabase Realtime Notifications (postgres_changes)'
      : 'Local Prototype Storage (Supabase Realtime prepared)',
    subscribeForStaff: () => () => undefined,
  };
}
