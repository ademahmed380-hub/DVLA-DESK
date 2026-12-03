import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRightLeft,
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Megaphone,
  PhoneIncoming,
  PhoneMissed,
  Settings,
  SlidersHorizontal,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { canAccessAdministration } from '../services/permissions';
import {
  filterNotifications,
  getBrowserNotificationPermissionState,
  type NotificationFilter,
} from '../services/notificationService';
import type { NotificationItem, NotificationKind } from '../types';
import { formatDateTime } from './StatusIndicator';

function getNotificationKindMeta(kind: NotificationKind): {
  label: string;
  badgeClass: string;
  icon: React.ReactNode;
} {
  switch (kind) {
    case 'assignment':
      return {
        label: 'Assigned',
        badgeClass: 'bg-slate-100 text-[#0C2340] border-slate-200',
        icon: <ClipboardCheck className="w-3.5 h-3.5 text-[#0C2340]" aria-hidden="true" />,
      };
    case 'submission':
      return {
        label: 'Submitted',
        badgeClass: 'bg-blue-50 text-[#0C2340] border-blue-200',
        icon: <FileText className="w-3.5 h-3.5 text-[#0C2340]" aria-hidden="true" />,
      };
    case 'approval':
      return {
        label: 'Approved',
        badgeClass: 'bg-emerald-50 text-[#006B3F] border-emerald-200',
        icon: <CheckCircle2 className="w-3.5 h-3.5 text-[#006B3F]" aria-hidden="true" />,
      };
    case 'correction':
      return {
        label: 'Correction',
        badgeClass: 'bg-red-50 text-[#CE1126] border-red-200',
        icon: <AlertTriangle className="w-3.5 h-3.5 text-[#CE1126]" aria-hidden="true" />,
      };
    case 'reassignment':
      return {
        label: 'Reassigned',
        badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
        icon: <ArrowRightLeft className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />,
      };
    case 'incoming_call':
      return {
        label: 'Incoming Call',
        badgeClass: 'bg-emerald-50 text-[#006B3F] border-emerald-200',
        icon: <PhoneIncoming className="w-3.5 h-3.5 text-[#006B3F]" aria-hidden="true" />,
      };
    case 'missed_call':
      return {
        label: 'Missed Call',
        badgeClass: 'bg-red-50 text-[#CE1126] border-red-200',
        icon: <PhoneMissed className="w-3.5 h-3.5 text-[#CE1126]" aria-hidden="true" />,
      };
    case 'announcement':
    default:
      return {
        label: 'Announcement',
        badgeClass: 'bg-amber-50 text-[#0C2340] border-amber-300',
        icon: <Megaphone className="w-3.5 h-3.5 text-[#0C2340]" aria-hidden="true" />,
      };
  }
}

export const NotificationCenter: React.FC = () => {
  const {
    currentUser,
    supabaseConfigured,
    requests,
    notifications,
    unreadNotificationCount,
    notificationPreferences,
    notificationRealtimeLabel,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotification,
    updateNotificationPreferences,
    enableBrowserNotifications,
    setCallCenterOpen,
  } = useApp();

  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<'inbox' | 'preferences'>('inbox');
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [browserPermStatus, setBrowserPermStatus] = useState(() =>
    getBrowserNotificationPermissionState()
  );
  const [browserPermMessage, setBrowserPermMessage] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (open) {
      setBrowserPermStatus(getBrowserNotificationPermissionState());
    }
  }, [open]);

  const readCount = useMemo(
    () => notifications.filter((n) => n.read).length,
    [notifications]
  );

  const filteredNotifications = useMemo(
    () => filterNotifications(notifications, filter),
    [notifications, filter]
  );

  const isAdmin = canAccessAdministration(currentUser);

  const handleOpenNotificationTarget = (item: NotificationItem) => {
    if (!item.read) {
      void markNotificationRead(item.id);
    }
    if (item.requestId) {
      const matched = requests.find((r) => r.id === item.requestId);
      setOpen(false);
      if (matched?.status === 'Draft') {
        navigate(`/requests/new?draft=${item.requestId}`);
      } else {
        navigate(`/requests/${item.requestId}`);
      }
      return;
    }
    if (item.kind === 'incoming_call' || item.kind === 'missed_call') {
      setOpen(false);
      setCallCenterOpen(true);
    }
  };

  const handleBrowserToggle = async () => {
    setBrowserPermMessage(null);
    if (notificationPreferences.browserNotificationsEnabled) {
      await updateNotificationPreferences({ browserNotificationsEnabled: false });
      return;
    }
    const res = await enableBrowserNotifications();
    setBrowserPermStatus(res.permission);
    if (!res.ok) {
      setBrowserPermMessage(
        res.error ?? 'Browser notification permission was not granted.'
      );
    } else {
      setBrowserPermMessage('Browser notifications enabled after explicit permission.');
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="relative p-2 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
        aria-label={`Notifications (${unreadNotificationCount} unread)`}
        aria-expanded={open}
      >
        <Bell className="w-4 h-4" aria-hidden="true" />
        {unreadNotificationCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-[#CE1126] text-white text-[10px] font-semibold rounded-full flex items-center justify-center tabular-nums">
            {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-16 sm:top-auto sm:mt-2 sm:w-[440px] bg-white border border-slate-200 rounded-md shadow-xl z-40 overflow-hidden flex flex-col max-h-[82vh]"
          role="dialog"
          aria-label="Staff Notification Panel"
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-[#0C2340] text-white">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold truncate">
                  {view === 'inbox' ? 'Staff Notifications' : 'Notification Preferences'}
                </span>
                <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-white/15 text-white rounded tabular-nums">
                  {unreadNotificationCount} unread
                </span>
              </div>
              <p className="text-[11px] text-slate-300 truncate mt-0.5">
                {currentUser?.fullName} · {supabaseConfigured ? 'Supabase private inbox' : 'Private account inbox'}
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {view === 'inbox' && unreadNotificationCount > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllNotificationsRead()}
                  className="px-2 py-1 text-[11px] font-medium bg-white/10 hover:bg-white/20 text-white rounded transition-colors whitespace-nowrap"
                >
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  setView((prev) => (prev === 'inbox' ? 'preferences' : 'inbox'))
                }
                className={`p-1.5 rounded transition-colors ${
                  view === 'preferences'
                    ? 'bg-white text-[#0C2340]'
                    : 'text-slate-200 hover:bg-white/15 hover:text-white'
                }`}
                aria-label={
                  view === 'inbox'
                    ? 'Open notification preferences'
                    : 'Back to notifications'
                }
                title={
                  view === 'inbox' ? 'Notification Preferences' : 'Back to Notifications'
                }
              >
                <Settings className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Storage Notice */}
          <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 flex items-center justify-between gap-2">
            <span className="truncate">
              {supabaseConfigured ? (
                <>
                  <strong>Supabase Realtime Active:</strong> Private RLS-scoped inbox synced across
                  sessions.
                </>
              ) : (
                <>
                  <strong>Local Prototype Storage:</strong> Stored per account in this browser only
                  (not secure shared storage).
                </>
              )}
            </span>
          </div>

          {view === 'inbox' ? (
            <>
              {/* Filter Bar */}
              <div className="px-4 py-2 border-b border-slate-200 bg-white flex items-center justify-between gap-2">
                <div
                  className="inline-flex items-center p-0.5 bg-slate-100 rounded border border-slate-200"
                  role="tablist"
                  aria-label="Filter notifications"
                >
                  {(
                    [
                      { key: 'all', label: `All (${notifications.length})` },
                      { key: 'unread', label: `Unread (${unreadNotificationCount})` },
                      { key: 'read', label: `Read (${readCount})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={filter === tab.key}
                      onClick={() => setFilter(tab.key)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap tabular-nums ${
                        filter === tab.key
                          ? 'bg-white text-[#0C2340] shadow-xs font-semibold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {!notificationPreferences.inAppEnabled && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-amber-800 font-medium">
                    <BellOff className="w-3 h-3" aria-hidden="true" />
                    <span>Banners off</span>
                  </span>
                )}
              </div>

              {/* Notifications List */}
              <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
                {filteredNotifications.length === 0 ? (
                  <div className="p-8 text-center space-y-1">
                    <p className="text-xs font-semibold text-slate-700">
                      {filter === 'unread'
                        ? 'No unread notifications'
                        : filter === 'read'
                          ? 'No read notifications'
                          : 'No notifications for your desk'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {filter === 'all'
                        ? 'Verification assignments, decisions, announcements, and connected call alerts appear here.'
                        : 'Switch filter tabs to view other items.'}
                    </p>
                  </div>
                ) : (
                  filteredNotifications.map((n) => {
                    const meta = getNotificationKindMeta(n.kind);
                    const matchedReq = n.requestId
                      ? requests.find((r) => r.id === n.requestId)
                      : undefined;
                    const refCode = n.requestReference ?? matchedReq?.referenceNumber;
                    const isClickable =
                      Boolean(n.requestId) ||
                      n.kind === 'incoming_call' ||
                      n.kind === 'missed_call';

                    return (
                      <div
                        key={n.id}
                        className={`px-4 py-3 transition-colors border-l-4 ${
                          n.read
                            ? 'bg-white border-l-transparent hover:bg-slate-50'
                            : 'bg-blue-50/50 border-l-[#0C2340] hover:bg-blue-50/80'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <div className="mt-0.5 shrink-0">{meta.icon}</div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className={`px-1.5 py-0.5 text-[10px] font-semibold border rounded whitespace-nowrap ${meta.badgeClass}`}
                                >
                                  {meta.label}
                                </span>
                                {refCode && (
                                  <span className="text-[11px] font-mono font-semibold text-[#0C2340] whitespace-nowrap">
                                    {refCode}
                                  </span>
                                )}
                              </div>

                              <span
                                className={`text-[10px] font-semibold whitespace-nowrap shrink-0 ${
                                  n.read ? 'text-slate-400' : 'text-[#CE1126]'
                                }`}
                              >
                                {n.read ? 'Read' : 'Unread'}
                              </span>
                            </div>

                            {isClickable ? (
                              <button
                                type="button"
                                onClick={() => handleOpenNotificationTarget(n)}
                                className="mt-1 text-left block w-full group"
                              >
                                <p className="text-xs font-semibold text-slate-900 group-hover:text-[#0C2340] group-hover:underline">
                                  {n.title}
                                </p>
                                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                                  {n.message}
                                </p>
                              </button>
                            ) : (
                              <div className="mt-1">
                                <p className="text-xs font-semibold text-slate-900">{n.title}</p>
                                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                                  {n.message}
                                </p>
                              </div>
                            )}

                            <div className="mt-2 flex items-center justify-between gap-2">
                              <span className="text-[11px] text-slate-400 tabular-nums">
                                {formatDateTime(n.createdAt)}
                              </span>

                              <div className="flex items-center gap-2 shrink-0">
                                {!n.read && (
                                  <button
                                    type="button"
                                    onClick={() => void markNotificationRead(n.id)}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-[#0C2340] bg-white border border-slate-300 rounded hover:bg-slate-100 transition-colors whitespace-nowrap"
                                  >
                                    <Check className="w-3 h-3" aria-hidden="true" />
                                    <span>Mark as read</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => void clearNotification(n.id)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-500 hover:text-[#CE1126] hover:bg-red-50 rounded transition-colors whitespace-nowrap"
                                  aria-label={`Clear notification: ${n.title}`}
                                >
                                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                                  <span>Clear</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Footer */}
              <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setView('preferences')}
                  className="inline-flex items-center gap-1.5 font-semibold text-[#0C2340] hover:underline"
                >
                  <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
                  <span>Alert Preferences</span>
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      navigate('/admin?tab=announcements');
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-[#0C2340] hover:underline"
                  >
                    <Megaphone className="w-3 h-3" aria-hidden="true" />
                    <span>Post Announcement</span>
                  </button>
                )}
              </div>
            </>
          ) : (
            /* Notification Preferences View */
            <div className="p-4 overflow-y-auto space-y-4">
              <div className="space-y-3">
                {/* In-app notifications */}
                <label className="flex items-start justify-between gap-3 p-3 bg-slate-50 border border-slate-200 rounded-md cursor-pointer">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      <Bell className="w-3.5 h-3.5 text-[#0C2340]" aria-hidden="true" />
                      <span>In-app notifications</span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Show live alert banners at the top of your workspace when new notifications
                      arrive.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={notificationPreferences.inAppEnabled}
                    onChange={(e) =>
                      void updateNotificationPreferences({ inAppEnabled: e.target.checked })
                    }
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-[#0C2340] focus:ring-[#0C2340]"
                  />
                </label>

                {/* Sound alerts */}
                <label className="flex items-start justify-between gap-3 p-3 bg-slate-50 border border-slate-200 rounded-md cursor-pointer">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      {notificationPreferences.soundAlertsEnabled ? (
                        <Volume2 className="w-3.5 h-3.5 text-[#0C2340]" aria-hidden="true" />
                      ) : (
                        <VolumeX className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                      )}
                      <span>Sound alerts</span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Play a brief audio tone when a new notification arrives for your account.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={notificationPreferences.soundAlertsEnabled}
                    onChange={(e) =>
                      void updateNotificationPreferences({ soundAlertsEnabled: e.target.checked })
                    }
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-[#0C2340] focus:ring-[#0C2340]"
                  />
                </label>

                {/* Incoming call alerts */}
                <label className="flex items-start justify-between gap-3 p-3 bg-slate-50 border border-slate-200 rounded-md cursor-pointer">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      <PhoneIncoming className="w-3.5 h-3.5 text-[#006B3F]" aria-hidden="true" />
                      <span>Incoming call alerts</span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Trigger notifications and call tones for incoming and missed audio calls when
                      real-time signaling is connected.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={notificationPreferences.incomingCallAlertsEnabled}
                    onChange={(e) =>
                      void updateNotificationPreferences({
                        incomingCallAlertsEnabled: e.target.checked,
                      })
                    }
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-[#0C2340] focus:ring-[#0C2340]"
                  />
                </label>

                {/* Browser desktop notifications (explicit permission only) */}
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-slate-900">
                        Browser desktop notifications (Optional)
                      </p>
                      <p className="text-[11px] text-slate-600">
                        Permission status:{' '}
                        <span className="font-mono font-semibold text-slate-800">
                          {browserPermStatus}
                        </span>
                        . Never enabled without your explicit browser permission.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={browserPermStatus === 'unsupported'}
                      onClick={() => void handleBrowserToggle()}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded border whitespace-nowrap shrink-0 ${
                        browserPermStatus === 'unsupported'
                          ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                          : notificationPreferences.browserNotificationsEnabled
                            ? 'bg-[#006B3F] text-white border-[#006B3F]'
                            : 'bg-white text-[#0C2340] border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {notificationPreferences.browserNotificationsEnabled
                        ? 'Enabled (Turn Off)'
                        : 'Request & Enable'}
                    </button>
                  </div>
                  {browserPermMessage && (
                    <p className="text-[11px] text-slate-700 bg-white border border-slate-200 rounded px-2.5 py-1.5">
                      {browserPermMessage}
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <span className="truncate">{notificationRealtimeLabel}</span>
                <button
                  type="button"
                  onClick={() => setView('inbox')}
                  className="font-semibold text-[#0C2340] hover:underline whitespace-nowrap shrink-0"
                >
                  Back to Inbox
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
