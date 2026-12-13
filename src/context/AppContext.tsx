import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DEMO_DEPARTMENTS,
} from '../data/demoData';
import {
  SUPABASE_CONFIGURED,
  getSupabaseClient,
  getSupabaseConnectionSummary,
} from '../lib/supabaseClient';
import {
  clearLocalDemoState,
  loadLocalDemoState,
  saveLocalDemoState,
} from '../services/localPersistence';
import {
  canAcceptOrRejectCall,
  canInitiateAudioCall,
  isAdministrator,
  normalizeStaffRole,
} from '../services/permissions';
import { createCallSignalingService } from '../services/signalingService';
import { getSignedAttachmentUrl } from '../services/storageService';
import {
  fetchStaffMemberByAuthId,
  restoreSupabaseAuthSession,
  sendSupabasePasswordResetEmail,
  signInWithSupabasePassword,
  signOutFromSupabase,
} from '../services/supabaseAuthService';
import {
  addVerificationCommentInSupabase,
  approveVerificationInSupabase,
  deleteNotificationInSupabase,
  hydrateSupabaseWorkspace,
  insertCallRecordInSupabase,
  invokeAdminManageStaffEdgeFunction,
  mapUiRoleToCanonicalRole,
  markAllNotificationsReadInSupabase,
  markNotificationReadInSupabase,
  publishAnnouncementInSupabase,
  reassignVerificationInSupabase,
  requestCorrectionInSupabase,
  resubmitVerificationInSupabase,
  saveNotificationPreferencesInSupabase,
  submitVerificationRequestInSupabase,
  subscribeToSupabaseWorkspaceRealtime,
  updateOwnPresenceInSupabase,
} from '../services/supabaseBackendService';
import {
  acquireMicrophoneStream,
  acquireScreenShareStream,
  startWebRTCLoopbackPair,
  WebRTCAudioSession,
} from '../services/webrtcService';
import { PILOT_STAFF_LIMIT } from '../services/supabasePrepared';
import {
  executeAddStaffMember,
  executeRemoveStaffMember,
  executeToggleStaffStatus,
  executeUpdateOwnPresence,
  executeUpdateStaffMember,
  resolveDepartmentId,
  type AddStaffInput,
} from '../services/staffService';
import {
  buildSavedOrSubmittedRequest,
  executeAddVerificationComment,
  executeApproveVerification,
  executeReassignVerification,
  executeRequestCorrection,
  executeResubmitVerification,
  generateNextReferenceNumber as generateRefFromRequests,
  type CreateRequestInput,
} from '../services/verificationService';
import {
  clearUserNotification,
  createAdminAnnouncementNotifications,
  createCallNotification,
  createNotificationRealtimeService,
  dispatchBrowserNotificationIfPermitted,
  getNotificationPreferencesForUser,
  getUnreadNotificationCount,
  getVisibleNotificationsForUser,
  markAllUserNotificationsRead,
  markUserNotificationRead,
  playNotificationAlertTone,
  requestBrowserNotificationPermission,
  startIncomingCallRingtone,
  shouldTriggerNotificationAlert,
  updateNotificationPreferencesForUser,
  type CreateAnnouncementInput,
} from '../services/notificationService';
import type {
  ActiveCallState,
  ActivityLogEntry,
  CallHistoryItem,
  CallStatus,
  Department,
  NotificationItem,
  NotificationPreferences,
  StaffMember,
  StaffPresence,
  VerificationAttachment,
  VerificationRequest,
} from '../types';

export interface SaveRequestOptions {
  stagedFiles?: File[];
}

interface AppContextValue {
  currentUser: StaffMember | null;
  authLoading: boolean;
  workspaceLoading: boolean;
  workspaceError: string | null;
  isOnline: boolean;
  simulatedOffline: boolean;
  toggleSimulatedOffline: () => void;

  supabaseConfigured: boolean;
  backendMode: 'demo' | 'supabase';
  repositoryMode: 'demo' | 'supabase';
  repositoryLabel: string;
  backendStatusMessage: string;

  login: (
    identifier: string,
    password: string,
    remember: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  loginDemo: (
    identifier: string,
    password: string,
    remember: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  requestPasswordReset: (email: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  refreshWorkspace: () => Promise<void>;

  departments: Department[];
  staff: StaffMember[];
  pilotLimit: number;

  addStaffMember: (
    input: AddStaffInput
  ) => Promise<{ ok: boolean; error?: string; invited?: boolean }>;
  updateStaffMember: (
    id: string,
    updates: Partial<
      Pick<
        StaffMember,
        'fullName' | 'username' | 'email' | 'role' | 'department' | 'extension' | 'presence'
      >
    >
  ) => Promise<{ ok: boolean; error?: string }>;
  updateOwnPresence: (presence: StaffPresence) => Promise<{ ok: boolean; error?: string }>;
  toggleStaffAccountStatus: (id: string) => Promise<{ ok: boolean; error?: string }>;
  removeStaffMember: (id: string) => Promise<{ ok: boolean; error?: string }>;
  sendStaffPasswordReset: (id: string) => Promise<{ ok: boolean; error?: string }>;

  requests: VerificationRequest[];
  generateNextReferenceNumber: () => string;
  saveOrSubmitRequest: (
    payload: CreateRequestInput,
    options?: SaveRequestOptions
  ) => Promise<
    | { ok: true; savedRequest?: VerificationRequest; requestId: string; referenceNumber: string }
    | { ok: false; error: string }
  >;
  approveRequest: (
    requestId: string,
    comment: string
  ) => Promise<{ ok: boolean; error?: string }>;
  requestCorrection: (
    requestId: string,
    comment: string
  ) => Promise<{ ok: boolean; error?: string }>;
  addVerificationComment: (
    requestId: string,
    comment: string
  ) => Promise<{ ok: boolean; error?: string }>;
  resubmitRequest: (
    requestId: string,
    updatedDescription: string,
    newAttachments: VerificationAttachment[],
    resubmitComment: string,
    updatedFields?: {
      vehicleRegistrationNumber?: string;
      chassisNumber?: string;
      transactionReference?: string;
    },
    stagedFiles?: File[]
  ) => Promise<{ ok: boolean; error?: string }>;
  reassignRequest: (
    requestId: string,
    newVerifierId: string,
    reason: string
  ) => Promise<{ ok: boolean; error?: string }>;
  getAttachmentSignedUrl: (
    attachment: VerificationAttachment
  ) => Promise<{ ok: true; url: string } | { ok: false; error: string }>;
  resetDemoData: () => void;

  notifications: NotificationItem[];
  unreadNotificationCount: number;
  latestToastNotification: NotificationItem | null;
  dismissToastNotification: () => void;
  notificationPreferences: NotificationPreferences;
  notificationRealtimeLabel: string;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  clearNotification: (id: string) => void;
  updateNotificationPreferences: (
    patch: Partial<
      Pick<
        NotificationPreferences,
        | 'inAppEnabled'
        | 'soundAlertsEnabled'
        | 'incomingCallAlertsEnabled'
        | 'browserNotificationsEnabled'
      >
    >
  ) => Promise<{ ok: boolean; error?: string }>;
  enableBrowserNotifications: () => Promise<{
    ok: boolean;
    permission: NotificationPermission | 'unsupported';
    error?: string;
  }>;
  publishAnnouncement: (input: CreateAnnouncementInput) => Promise<{
    ok: boolean;
    recipientCount?: number;
    error?: string;
  }>;

  activityLogs: ActivityLogEntry[];

  isDirectoryOpen: boolean;
  setDirectoryOpen: (open: boolean) => void;
  isCallCenterOpen: boolean;
  setCallCenterOpen: (open: boolean) => void;
  activeCall: ActiveCallState;
  callHistory: CallHistoryItem[];
  screenStream: MediaStream | null;
  remoteScreenStream: MediaStream | null;
  remoteAudioStream: MediaStream | null;
  startOutgoingCall: (colleague: StaffMember, relatedRequestRef?: string) => Promise<void>;
  simulateIncomingCall: (colleague?: StaffMember, relatedRequestRef?: string) => void;
  acceptIncomingCall: () => Promise<void>;
  rejectIncomingCall: () => void;
  toggleMuteCall: () => void;
  endActiveCall: () => void;
  dismissCallSummary: () => void;
  startWebRTCLoopbackTest: () => Promise<void>;
  startScreenShare: () => Promise<void>;
  stopScreenShare: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const STORAGE_USER_KEY = 'dvla_desk_demo_user_id';

function buildIdleCallState(signalingStatus: ActiveCallState['signalingStatus']): ActiveCallState {
  return {
    status: 'idle',
    mode: 'peer',
    direction: 'Outgoing',
    colleague: null,
    muted: false,
    micStatus: 'idle',
    webrtcConnectionState: 'new',
    signalingStatus,
    elapsedSeconds: 0,
    screenSharing: false,
  };
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const connectionSummary = useMemo(() => getSupabaseConnectionSummary(), []);
  const signalingService = useMemo(() => createCallSignalingService(), []);
  const notificationRealtime = useMemo(() => createNotificationRealtimeService(), []);

  // Only load locally saved records when Supabase is NOT configured.
  const initialDemo = useMemo(
    () => (SUPABASE_CONFIGURED ? null : loadLocalDemoState()),
    []
  );

  const [authLoading, setAuthLoading] = useState<boolean>(SUPABASE_CONFIGURED);
  const [workspaceLoading, setWorkspaceLoading] = useState<boolean>(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  const [departments, setDepartments] = useState<Department[]>(
    SUPABASE_CONFIGURED ? [] : DEMO_DEPARTMENTS
  );
  const [staff, setStaff] = useState<StaffMember[]>(initialDemo?.staff ?? []);
  const [currentUserId, setCurrentUserId] = useState<string | null>(() => {
    if (SUPABASE_CONFIGURED) return null;
    return localStorage.getItem(STORAGE_USER_KEY);
  });
  const [supabaseUser, setSupabaseUser] = useState<StaffMember | null>(null);

  const [requests, setRequests] = useState<VerificationRequest[]>(initialDemo?.requests ?? []);
  const [notifications, setNotifications] = useState<NotificationItem[]>(
    initialDemo?.notifications ?? []
  );
  const [notificationPreferencesByStaff, setNotificationPreferencesByStaff] = useState<
    Record<string, NotificationPreferences>
  >(initialDemo?.notificationPreferencesByStaff ?? {});
  const [latestToastNotification, setLatestToastNotification] = useState<NotificationItem | null>(
    null
  );
  const [activityLogs, setActivityLogs] = useState<ActivityLogEntry[]>(
    initialDemo?.activityLogs ?? []
  );
  const [callHistory, setCallHistory] = useState<CallHistoryItem[]>(
    initialDemo?.callHistory ?? []
  );

  // Persist locally created records only when Supabase is not configured.
  useEffect(() => {
    if (SUPABASE_CONFIGURED) return;
    saveLocalDemoState({
      staff,
      requests,
      notifications,
      notificationPreferencesByStaff,
      activityLogs,
      callHistory,
    });
  }, [
    staff,
    requests,
    notifications,
    notificationPreferencesByStaff,
    activityLogs,
    callHistory,
  ]);

  const currentUser = useMemo(() => {
    if (SUPABASE_CONFIGURED) {
      if (!supabaseUser) return null;
      return staff.find((s) => s.id === supabaseUser.id) ?? supabaseUser;
    }
    return staff.find((s) => s.id === currentUserId) ?? null;
  }, [supabaseUser, staff, currentUserId]);

  const hydrateFromSupabase = useCallback(async (user: StaffMember) => {
    setWorkspaceLoading(true);
    setWorkspaceError(null);
    try {
      const hydrated = await hydrateSupabaseWorkspace(user);
      setDepartments(hydrated.departments);
      setStaff(hydrated.staff);
      setRequests(hydrated.requests);
      setNotifications(hydrated.notifications);
      setNotificationPreferencesByStaff((prev) => ({
        ...prev,
        [user.id]: hydrated.notificationPreferences,
      }));
      setCallHistory(hydrated.callHistory);
      setActivityLogs(hydrated.activityLogs);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'An unexpected backend error occurred.';
      setWorkspaceError(`Workspace sync failed. ${message}`);
    } finally {
      setWorkspaceLoading(false);
    }
  }, []);

  const refreshWorkspace = useCallback(async () => {
    if (!SUPABASE_CONFIGURED || !currentUser) return;
    await hydrateFromSupabase(currentUser);
  }, [currentUser, hydrateFromSupabase]);

  // Restore Supabase Auth session on page refresh & listen for auth changes
  useEffect(() => {
    if (!SUPABASE_CONFIGURED) return;
    const client = getSupabaseClient();
    if (!client) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;

    async function initAuth() {
      setAuthLoading(true);
      const { member } = await restoreSupabaseAuthSession();
      if (!mounted) return;
      if (member) {
        setSupabaseUser(member);
        setCurrentUserId(member.id);
        await hydrateFromSupabase(member);
      } else {
        setSupabaseUser(null);
        setCurrentUserId(null);
      }
      if (mounted) setAuthLoading(false);
    }

    void initAuth();

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'SIGNED_OUT' || !session?.user) {
        setSupabaseUser(null);
        setCurrentUserId(null);
        setRequests([]);
        setNotifications([]);
        setActivityLogs([]);
        setCallHistory([]);
        setStaff([]);
        return;
      }
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        void (async () => {
          const res = await fetchStaffMemberByAuthId(session.user.id);
          if (!mounted) return;
          if (res.ok) {
            setSupabaseUser(res.member);
            setCurrentUserId(res.member.id);
            await hydrateFromSupabase(res.member);
          } else {
            setSupabaseUser(null);
            setCurrentUserId(null);
          }
        })();
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [hydrateFromSupabase]);

  const [browserOnline, setBrowserOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(false);

  const [isDirectoryOpen, setDirectoryOpen] = useState(false);
  const [isCallCenterOpen, setCallCenterOpen] = useState(false);

  const [activeCall, setActiveCall] = useState<ActiveCallState>(() =>
    buildIdleCallState(signalingService.status)
  );

  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [remoteScreenStream, setRemoteScreenStream] = useState<MediaStream | null>(null);
  const [remoteAudioStream, setRemoteAudioStream] = useState<MediaStream | null>(null);

  const screenStreamRef = useRef<MediaStream | null>(null);
  const webrtcSessionRef = useRef<WebRTCAudioSession | null>(null);
  const loopbackCloseRef = useRef<(() => void) | null>(null);
  const activeCallRef = useRef<ActiveCallState>(activeCall);
  activeCallRef.current = activeCall;
  const activeCallIdRef = useRef<string | null>(null);
  const incomingOfferRef = useRef<{
    callId: string;
    fromStaffId: string;
    sdpOffer: RTCSessionDescriptionInit;
  } | null>(null);

  useEffect(() => {
    const handleOnline = () => setBrowserOnline(true);
    const handleOffline = () => setBrowserOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const isOnline = browserOnline && !simulatedOffline;

  const notificationPreferences = useMemo(
    () => getNotificationPreferencesForUser(notificationPreferencesByStaff, currentUser),
    [notificationPreferencesByStaff, currentUser]
  );

  useEffect(() => {
    const shouldRing =
      activeCall.status === 'ringing' &&
      activeCall.direction === 'Incoming' &&
      notificationPreferences.incomingCallAlertsEnabled &&
      notificationPreferences.soundAlertsEnabled;
    if (!shouldRing) return;
    return startIncomingCallRingtone();
  }, [
    activeCall.status,
    activeCall.direction,
    notificationPreferences.incomingCallAlertsEnabled,
    notificationPreferences.soundAlertsEnabled,
  ]);

  const toastTimerRef = useRef<number | null>(null);

  const dismissToastNotification = useCallback(() => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setLatestToastNotification(null);
  }, []);

  const triggerAlertForNotification = useCallback(
    (mine: NotificationItem) => {
      const decision = shouldTriggerNotificationAlert(mine, notificationPreferences);
      if (decision.playSound && mine.kind !== 'incoming_call') {
        playNotificationAlertTone(mine.kind);
      }
      if (decision.showBrowserAlert) {
        dispatchBrowserNotificationIfPermitted(mine, notificationPreferences);
      }
      if (decision.showInAppBanner) {
        setLatestToastNotification(mine);
        if (toastTimerRef.current) {
          window.clearTimeout(toastTimerRef.current);
        }
        toastTimerRef.current = window.setTimeout(() => {
          setLatestToastNotification(null);
          toastTimerRef.current = null;
        }, 6500);
      }
    },
    [notificationPreferences]
  );

  const dispatchNotifications = useCallback(
    (incoming: NotificationItem[]) => {
      if (incoming.length === 0) return;
      setNotifications((prev) => {
        const existingIds = new Set(prev.map((n) => n.id));
        const fresh = incoming.filter((n) => !existingIds.has(n.id));
        return [...fresh, ...prev];
      });

      if (!currentUser) return;
      const mine = incoming.find((item) => item.recipientId === currentUser.id);
      if (!mine) return;
      triggerAlertForNotification(mine);
    },
    [currentUser, triggerAlertForNotification]
  );

  // Supabase Realtime Workspace Subscriptions (Requests, Staff Presence, Private Notifications)
  const staffMapRef = useRef(new Map<string, StaffMember>());
  useEffect(() => {
    staffMapRef.current = new Map(staff.map((s) => [s.id, s]));
  }, [staff]);

  useEffect(() => {
    if (!SUPABASE_CONFIGURED || !currentUser) return;
    let refreshTimer: number | null = null;
    const scheduleWorkspaceRefresh = () => {
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer);
      }
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        void hydrateFromSupabase(currentUser);
      }, 200);
    };

    const unsubscribe = subscribeToSupabaseWorkspaceRealtime({
      staffId: currentUser.id,
      staffLookup: staffMapRef.current,
      onRequestsChanged: scheduleWorkspaceRefresh,
      onStaffChanged: scheduleWorkspaceRefresh,
      onNotificationInserted: (notif) => {
        dispatchNotifications([notif]);
      },
      onNotificationsChanged: scheduleWorkspaceRefresh,
    });
    return () => {
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer);
      }
      unsubscribe();
    };
  }, [currentUser, hydrateFromSupabase, dispatchNotifications]);

  // Connect WebRTC Signaling when Supabase is configured and user is signed in
  useEffect(() => {
    if (!SUPABASE_CONFIGURED || !currentUser) return;
    let active = true;
    void signalingService.connect(currentUser.id).then((res) => {
      if (!active) return;
      setActiveCall((prev) => ({
        ...prev,
        signalingStatus: signalingService.status,
        signalingNotice: res.ok ? signalingService.statusMessage : res.error,
      }));
    });
    return () => {
      active = false;
      signalingService.disconnect();
    };
  }, [currentUser, signalingService]);

  const cleanupWebRTCResources = useCallback(() => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((track) => track.stop());
      screenStreamRef.current = null;
    }
    setScreenStream(null);
    setRemoteScreenStream(null);
    setRemoteAudioStream(null);
    activeCallIdRef.current = null;

    if (loopbackCloseRef.current) {
      loopbackCloseRef.current();
      loopbackCloseRef.current = null;
      webrtcSessionRef.current = null;
    } else if (webrtcSessionRef.current) {
      webrtcSessionRef.current.close();
      webrtcSessionRef.current = null;
    }
  }, []);

  const recordCallHistoryEntry = useCallback(
    (params: {
      colleague: StaffMember;
      direction: 'Outgoing' | 'Incoming';
      outcome: CallStatus;
      durationSeconds: number;
      startedAtMs?: number;
      endedAtMs?: number;
      relatedRequestRef?: string;
      hadScreenShare: boolean;
      failureReason?: string;
    }) => {
      const nowMs = params.endedAtMs ?? Date.now();
      const startIso = new Date(params.startedAtMs ?? nowMs).toISOString();
      const endIso = new Date(nowMs).toISOString();
      const callerId =
        params.direction === 'Outgoing' ? currentUser?.id : params.colleague.id;
      const calleeId =
        params.direction === 'Outgoing' ? params.colleague.id : currentUser?.id;
      const callerName =
        params.direction === 'Outgoing'
          ? currentUser?.fullName ?? 'Current Staff'
          : params.colleague.fullName;
      const receiverName =
        params.direction === 'Outgoing'
          ? params.colleague.fullName
          : currentUser?.fullName ?? 'Current Staff';

      const entry: CallHistoryItem = {
        id: `call-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        callerId,
        callerName,
        calleeId,
        receiverName,
        colleagueId: params.colleague.id,
        colleagueName: params.colleague.fullName,
        colleagueDepartment: params.colleague.department,
        direction: params.direction,
        outcome: params.outcome,
        durationSeconds: params.durationSeconds,
        timestamp: startIso,
        startedAt: startIso,
        endedAt: endIso,
        relatedRequestRef: params.relatedRequestRef,
        hadScreenShare: params.hadScreenShare,
        failureReason: params.failureReason,
      };

      setCallHistory((prev) => [entry, ...prev]);

      if (SUPABASE_CONFIGURED && currentUser && params.direction === 'Outgoing') {
        const matchedReq = params.relatedRequestRef
          ? requests.find((r) => r.referenceNumber === params.relatedRequestRef)
          : undefined;
        void insertCallRecordInSupabase({
          callerId: currentUser.id,
          receiverId: params.colleague.id,
          relatedRequestId: matchedReq?.id,
          callStatus: params.outcome,
          durationSeconds: params.durationSeconds,
          hadScreenShare: params.hadScreenShare,
          failureReason: params.failureReason,
          startedAt: startIso,
          endedAt: endIso,
        });
      }
    },
    [currentUser, requests]
  );

  // Detect network interruption mid-call
  useEffect(() => {
    if (
      !isOnline &&
      (activeCallRef.current.status === 'calling' ||
        activeCallRef.current.status === 'connected' ||
        activeCallRef.current.status === 'ringing')
    ) {
      const snapshot = activeCallRef.current;
      const reason = 'Network interruption: workstation lost network connectivity during the call.';
      cleanupWebRTCResources();
      if (snapshot.colleague) {
        recordCallHistoryEntry({
          colleague: snapshot.colleague,
          direction: snapshot.direction,
          outcome: 'Failed',
          durationSeconds: snapshot.elapsedSeconds,
          startedAtMs: snapshot.startedAt,
          relatedRequestRef: snapshot.relatedRequestRef,
          hadScreenShare: snapshot.screenSharing,
          failureReason: reason,
        });
      }
      setActiveCall((prev) => ({
        ...prev,
        status: 'failed',
        micStatus: 'idle',
        webrtcConnectionState: 'disconnected',
        errorMessage: reason,
        screenSharing: false,
        screenShareStatusMessage: undefined,
        endedAt: Date.now(),
      }));
    }
  }, [isOnline, cleanupWebRTCResources, recordCallHistoryEntry]);

  // Real call timer tick ONLY while WebRTC connection is genuinely 'connected'
  useEffect(() => {
    if (activeCall.status !== 'connected') return;
    const timer = window.setInterval(() => {
      setActiveCall((prev) =>
        prev.status === 'connected'
          ? { ...prev, elapsedSeconds: prev.elapsedSeconds + 1 }
          : prev
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeCall.status]);

  // Cleanup WebRTC streams on unmount
  useEffect(() => {
    return () => {
      cleanupWebRTCResources();
    };
  }, [cleanupWebRTCResources]);

  const stopScreenShare = useCallback(() => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((track) => track.stop());
      screenStreamRef.current = null;
    }
    webrtcSessionRef.current?.detachScreenStream();
    const peerId = activeCallRef.current.colleague?.id;
    const callId = activeCallIdRef.current;
    if (currentUser && peerId && callId && signalingService.status === 'ready' && webrtcSessionRef.current) {
      void signalingService.sendSignal({
        type: 'screen-share-state', callId, fromStaffId: currentUser.id, toStaffId: peerId, sharing: false,
      });
      void webrtcSessionRef.current.createRenegotiationOffer().then((sdpOffer) =>
        signalingService.sendSignal({
          type: 'screen-share-offer', callId, fromStaffId: currentUser.id, toStaffId: peerId, sdpOffer,
        })
      ).catch(() => undefined);
    }
    setScreenStream(null);
    setActiveCall((prev) => ({
      ...prev,
      screenSharing: false,
      screenShareStatusMessage: prev.screenSharing ? 'Screen sharing stopped by user.' : undefined,
      screenShareError: undefined,
    }));
  }, [currentUser, signalingService]);

  const appendActivityLog = useCallback((entry: ActivityLogEntry) => {
    setActivityLogs((prev) => [entry, ...prev]);
  }, []);

  const login = useCallback(
    async (identifier: string, password: string, remember: boolean) => {
      if (SUPABASE_CONFIGURED) {
        const res = await signInWithSupabasePassword(identifier, password);
        if (!res.ok) return { ok: false, error: res.error };
        setSupabaseUser(res.member);
        setCurrentUserId(res.member.id);
        await hydrateFromSupabase(res.member);
        return { ok: true };
      }

      const normalized = identifier.trim().toLowerCase();
      if (!normalized) {
        return { ok: false, error: 'Enter your staff email or username.' };
      }
      if (!password.trim()) {
        return { ok: false, error: 'Enter your password.' };
      }
      const found = staff.find(
        (m) =>
          m.email.toLowerCase() === normalized ||
          m.username.toLowerCase() === normalized
      );
      if (!found) {
        return {
          ok: false,
          error: staff.length === 0
            ? 'No local staff accounts are configured. Connect Supabase and use an administrator-provisioned staff account.'
            : 'No matching staff account found.',
        };
      }
      if (found.accountStatus === 'Suspended') {
        return {
          ok: false,
          error: 'This account is currently suspended by Centre Administration.',
        };
      }
      setCurrentUserId(found.id);
      if (remember) {
        localStorage.setItem(STORAGE_USER_KEY, found.id);
      } else {
        localStorage.removeItem(STORAGE_USER_KEY);
      }

      appendActivityLog({
        id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        actorId: found.id,
        actorName: found.fullName,
        actionType: 'Local Sign In',
        entityTable: 'staff',
        entityId: found.id,
        targetRef: found.username,
        details: `Signed in via local authentication (${found.role}).`,
      });

      return { ok: true };
    },
    [staff, appendActivityLog, hydrateFromSupabase]
  );

  const requestPasswordReset = useCallback(async (email: string) => {
    if (!SUPABASE_CONFIGURED) {
      return {
        ok: false,
        error:
          'Password reset emails require a configured Supabase Auth backend. In demo mode, enter any non-empty password.',
      };
    }
    return sendSupabasePasswordResetEmail(email);
  }, []);

  const logout = useCallback(async () => {
    cleanupWebRTCResources();
    dismissToastNotification();
    setActiveCall(buildIdleCallState(signalingService.status));
    if (SUPABASE_CONFIGURED) {
      await signOutFromSupabase(currentUser?.id);
      setSupabaseUser(null);
      setCurrentUserId(null);
    } else {
      setCurrentUserId(null);
      localStorage.removeItem(STORAGE_USER_KEY);
    }
  }, [cleanupWebRTCResources, dismissToastNotification, signalingService.status, currentUser]);

  const toggleSimulatedOffline = useCallback(() => {
    setSimulatedOffline((prev) => !prev);
  }, []);

  const addStaffMember = useCallback(
    async (input: AddStaffInput) => {
      if (SUPABASE_CONFIGURED) {
        if (!isAdministrator(currentUser)) {
          return { ok: false, error: 'Only an active administrator can add staff accounts.' };
        }
        const departmentId = resolveDepartmentId(departments, input.department);
        const canonicalRole = mapUiRoleToCanonicalRole(input.role);
        const res = await invokeAdminManageStaffEdgeFunction('create_staff', {
          fullName: input.fullName,
          username: input.username,
          email: input.email,
          role: canonicalRole,
          jobTitle: input.jobTitle ?? input.role,
          departmentId,
          extension: input.extension,
          presence: input.presence ?? 'Offline',
          initialPassword: input.initialPassword,
        });
        if (!res.ok) return { ok: false, error: res.error };
        await refreshWorkspace();
        return { ok: true, invited: Boolean(res.data.invited) };
      }

      const res = executeAddStaffMember({
        staff,
        departments,
        actor: currentUser,
        input,
      });
      if (!res.ok) return res;
      setStaff(res.updatedStaff);
      appendActivityLog(res.auditLog);
      return { ok: true };
    },
    [staff, departments, currentUser, appendActivityLog, refreshWorkspace]
  );

  const updateStaffMember = useCallback(
    async (
      id: string,
      updates: Partial<
        Pick<
          StaffMember,
          'fullName' | 'username' | 'email' | 'role' | 'department' | 'extension' | 'presence'
        >
      >
    ) => {
      if (SUPABASE_CONFIGURED) {
        if (!isAdministrator(currentUser)) {
          return { ok: false, error: 'Only an active administrator can edit staff accounts.' };
        }
        const payload: Record<string, unknown> = { targetId: id };
        if (updates.fullName !== undefined) payload.fullName = updates.fullName;
        if (updates.username !== undefined) payload.username = updates.username;
        if (updates.email !== undefined) payload.email = updates.email;
        if (updates.extension !== undefined) payload.extension = updates.extension;
        if (updates.presence !== undefined) payload.presence = updates.presence;
        if (updates.department !== undefined) {
          payload.departmentId = resolveDepartmentId(departments, updates.department);
        }
        if (updates.role !== undefined) {
          payload.role = normalizeStaffRole(updates.role);
          payload.jobTitle = updates.role;
        }
        const res = await invokeAdminManageStaffEdgeFunction('update_staff', payload);
        if (!res.ok) return { ok: false, error: res.error };
        await refreshWorkspace();
        return { ok: true };
      }

      const res = executeUpdateStaffMember({
        staff,
        departments,
        actor: currentUser,
        targetId: id,
        updates,
      });
      if (!res.ok) return res;
      setStaff(res.updatedStaff);
      if (res.auditLogs.length > 0) {
        setActivityLogs((prev) => [...res.auditLogs, ...prev]);
      }
      return { ok: true };
    },
    [staff, departments, currentUser, refreshWorkspace]
  );

  const updateOwnPresence = useCallback(
    async (presence: StaffPresence) => {
      if (SUPABASE_CONFIGURED && currentUser) {
        const res = await updateOwnPresenceInSupabase(currentUser.id, presence);
        if (!res.ok) return res;
        setStaff((prev) => prev.map((m) => (m.id === currentUser.id ? { ...m, presence } : m)));
        return { ok: true };
      }

      const res = executeUpdateOwnPresence({
        staff,
        actor: currentUser,
        presence,
      });
      if (!res.ok) return res;
      setStaff(res.updatedStaff);
      return { ok: true };
    },
    [staff, currentUser]
  );

  const toggleStaffAccountStatus = useCallback(
    async (id: string) => {
      if (SUPABASE_CONFIGURED) {
        if (!isAdministrator(currentUser)) {
          return { ok: false, error: 'Only an active administrator can change account status.' };
        }
        const res = await invokeAdminManageStaffEdgeFunction('toggle_status', { targetId: id });
        if (!res.ok) return { ok: false, error: res.error };
        await refreshWorkspace();
        return { ok: true };
      }

      const res = executeToggleStaffStatus({
        staff,
        actor: currentUser,
        targetId: id,
      });
      if (!res.ok) return res;
      setStaff(res.updatedStaff);
      appendActivityLog(res.auditLog);
      return { ok: true };
    },
    [staff, currentUser, appendActivityLog, refreshWorkspace]
  );

  const sendStaffPasswordReset = useCallback(
    async (id: string) => {
      if (!SUPABASE_CONFIGURED) {
        return {
          ok: false,
          error: 'Password reset dispatch requires Supabase Auth.',
        };
      }
      if (!isAdministrator(currentUser)) {
        return { ok: false, error: 'Only administrators can dispatch staff password resets.' };
      }
      const res = await invokeAdminManageStaffEdgeFunction('send_password_reset', {
        targetId: id,
      });
      if (!res.ok) return { ok: false, error: res.error };
      await refreshWorkspace();
      return { ok: true };
    },
    [currentUser, refreshWorkspace]
  );

  const removeStaffMember = useCallback(
    async (id: string) => {
      if (SUPABASE_CONFIGURED) {
        return {
          ok: false,
          error:
            'Production staff records are never deleted so verification audit trails remain intact. Suspend the account instead.',
        };
      }

      const res = executeRemoveStaffMember({
        staff,
        actor: currentUser,
        targetId: id,
      });
      if (!res.ok) return res;
      setStaff(res.updatedStaff);
      appendActivityLog(res.auditLog);
      return { ok: true };
    },
    [staff, currentUser, appendActivityLog]
  );

  const generateNextReferenceNumber = useCallback(
    () => generateRefFromRequests(requests),
    [requests]
  );

  const saveOrSubmitRequest = useCallback(
    async (payload: CreateRequestInput, options?: SaveRequestOptions) => {
      if (SUPABASE_CONFIGURED) {
        if (!currentUser) {
          return { ok: false as const, error: 'Authenticated staff session required.' };
        }
        const res = await submitVerificationRequestInSupabase({
          actor: currentUser,
          payload,
          stagedFiles: options?.stagedFiles ?? [],
        });
        if (!res.ok) return { ok: false as const, error: res.error };
        await refreshWorkspace();
        return {
          ok: true as const,
          requestId: res.requestId,
          referenceNumber: res.referenceNumber,
        };
      }

      const actor = currentUser ?? staff[0];
      const result = buildSavedOrSubmittedRequest({
        requests,
        staff,
        actor,
        payload,
      });
      setRequests(result.updatedRequests);
      if (result.notifications.length > 0) {
        dispatchNotifications(result.notifications);
      }
      if (result.auditLog) {
        appendActivityLog(result.auditLog);
      }
      if (result.assignmentAuditLog) {
        appendActivityLog(result.assignmentAuditLog);
      }
      return {
        ok: true as const,
        savedRequest: result.savedRequest,
        requestId: result.savedRequest.id,
        referenceNumber: result.savedRequest.referenceNumber,
      };
    },
    [requests, staff, currentUser, appendActivityLog, dispatchNotifications, refreshWorkspace]
  );

  const approveRequest = useCallback(
    async (requestId: string, comment: string) => {
      if (SUPABASE_CONFIGURED) {
        const res = await approveVerificationInSupabase(requestId, comment);
        if (res.ok) await refreshWorkspace();
        return res;
      }

      const result = executeApproveVerification({
        requests,
        requestId,
        actor: currentUser,
        comment,
      });
      if (!result.ok) return result;
      setRequests(result.updatedRequests);
      dispatchNotifications([result.notification]);
      appendActivityLog(result.auditLog);
      return { ok: true };
    },
    [requests, currentUser, appendActivityLog, dispatchNotifications, refreshWorkspace]
  );

  const requestCorrection = useCallback(
    async (requestId: string, comment: string) => {
      if (SUPABASE_CONFIGURED) {
        const res = await requestCorrectionInSupabase(requestId, comment);
        if (res.ok) await refreshWorkspace();
        return res;
      }

      const result = executeRequestCorrection({
        requests,
        requestId,
        actor: currentUser,
        comment,
      });
      if (!result.ok) return result;
      setRequests(result.updatedRequests);
      dispatchNotifications([result.notification]);
      appendActivityLog(result.auditLog);
      return { ok: true };
    },
    [requests, currentUser, appendActivityLog, dispatchNotifications, refreshWorkspace]
  );

  const addVerificationComment = useCallback(
    async (requestId: string, comment: string) => {
      if (SUPABASE_CONFIGURED) {
        const res = await addVerificationCommentInSupabase(requestId, comment);
        if (res.ok) await refreshWorkspace();
        return res;
      }

      const result = executeAddVerificationComment({
        requests,
        requestId,
        actor: currentUser,
        comment,
      });
      if (!result.ok) return result;
      setRequests(result.updatedRequests);
      dispatchNotifications([result.notification]);
      appendActivityLog(result.auditLog);
      return { ok: true };
    },
    [requests, currentUser, appendActivityLog, dispatchNotifications, refreshWorkspace]
  );

  const resubmitRequest = useCallback(
    async (
      requestId: string,
      updatedDescription: string,
      newAttachments: VerificationAttachment[],
      resubmitComment: string,
      updatedFields?: {
        vehicleRegistrationNumber?: string;
        chassisNumber?: string;
        transactionReference?: string;
      },
      stagedFiles?: File[]
    ) => {
      if (SUPABASE_CONFIGURED) {
        if (!currentUser) {
          return { ok: false, error: 'Authenticated staff session required.' };
        }
        const res = await resubmitVerificationInSupabase({
          actor: currentUser,
          requestId,
          updatedDescription,
          resubmitComment,
          updatedFields,
          stagedFiles,
        });
        if (res.ok) await refreshWorkspace();
        return res;
      }

      const result = executeResubmitVerification({
        requests,
        requestId,
        actor: currentUser,
        updatedDescription,
        updatedVehicleReg: updatedFields?.vehicleRegistrationNumber,
        updatedChassisNumber: updatedFields?.chassisNumber,
        updatedTransactionRef: updatedFields?.transactionReference,
        newAttachments,
        resubmitComment,
      });
      if (!result.ok) return result;
      setRequests(result.updatedRequests);
      dispatchNotifications([result.notification]);
      appendActivityLog(result.auditLog);
      return { ok: true };
    },
    [requests, currentUser, appendActivityLog, dispatchNotifications, refreshWorkspace]
  );

  const resetDemoData = useCallback(() => {
    if (SUPABASE_CONFIGURED) return;
    const fresh = clearLocalDemoState();
    dismissToastNotification();
    setStaff(fresh.staff);
    setRequests(fresh.requests);
    setNotifications(fresh.notifications);
    setNotificationPreferencesByStaff(fresh.notificationPreferencesByStaff);
    setActivityLogs(fresh.activityLogs);
    setCallHistory(fresh.callHistory);
  }, [dismissToastNotification]);

  const reassignRequest = useCallback(
    async (requestId: string, newVerifierId: string, reason: string) => {
      if (SUPABASE_CONFIGURED) {
        const res = await reassignVerificationInSupabase(requestId, newVerifierId, reason);
        if (res.ok) await refreshWorkspace();
        return res;
      }

      const result = executeReassignVerification({
        requests,
        staff,
        requestId,
        newVerifierId,
        actor: currentUser,
        reason,
      });
      if (!result.ok) return result;
      setRequests(result.updatedRequests);
      dispatchNotifications(result.notifications);
      appendActivityLog(result.auditLog);
      return { ok: true };
    },
    [requests, staff, currentUser, appendActivityLog, dispatchNotifications, refreshWorkspace]
  );

  const getAttachmentSignedUrl = useCallback(async (attachment: VerificationAttachment) => {
    if (attachment.storagePath && SUPABASE_CONFIGURED) {
      const res = await getSignedAttachmentUrl(attachment.storagePath, 300);
      if (!res.ok) return { ok: false as const, error: res.error };
      return { ok: true as const, url: res.signedUrl };
    }
    if (attachment.previewUrl) {
      return { ok: true as const, url: attachment.previewUrl };
    }
    return {
      ok: false as const,
      error: 'No uploaded file binary is available for this sample attachment.',
    };
  }, []);

  // Strict privacy isolation: staff (including admins) only ever see notifications addressed to them
  const userNotifications = useMemo(
    () => getVisibleNotificationsForUser(notifications, currentUser),
    [notifications, currentUser]
  );

  const unreadNotificationCount = useMemo(
    () => getUnreadNotificationCount(notifications, currentUser),
    [notifications, currentUser]
  );

  const markNotificationRead = useCallback(
    (id: string) => {
      setNotifications((prev) => markUserNotificationRead(prev, currentUser, id));
      if (SUPABASE_CONFIGURED && currentUser) {
        void markNotificationReadInSupabase(id, currentUser.id);
      }
    },
    [currentUser]
  );

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => markAllUserNotificationsRead(prev, currentUser));
    if (SUPABASE_CONFIGURED && currentUser) {
      void markAllNotificationsReadInSupabase(currentUser.id);
    }
  }, [currentUser]);

  const clearNotification = useCallback(
    (id: string) => {
      setNotifications((prev) => clearUserNotification(prev, currentUser, id));
      setLatestToastNotification((prev) => (prev?.id === id ? null : prev));
      if (SUPABASE_CONFIGURED && currentUser) {
        void deleteNotificationInSupabase(id, currentUser.id);
      }
    },
    [currentUser]
  );

  const updateNotificationPreferences = useCallback(
    async (
      patch: Partial<
        Pick<
          NotificationPreferences,
          | 'inAppEnabled'
          | 'soundAlertsEnabled'
          | 'incomingCallAlertsEnabled'
          | 'browserNotificationsEnabled'
        >
      >
    ) => {
      const res = updateNotificationPreferencesForUser(
        notificationPreferencesByStaff,
        currentUser,
        patch
      );
      if (!res.ok) return { ok: false, error: res.error };
      setNotificationPreferencesByStaff(res.updatedMap);
      if (SUPABASE_CONFIGURED) {
        const saveRes = await saveNotificationPreferencesInSupabase(res.preferences);
        if (!saveRes.ok) return saveRes;
      }
      return { ok: true };
    },
    [notificationPreferencesByStaff, currentUser]
  );

  const enableBrowserNotifications = useCallback(async () => {
    const permRes = await requestBrowserNotificationPermission();
    if (!permRes.ok) {
      await updateNotificationPreferences({ browserNotificationsEnabled: false });
      return permRes;
    }
    await updateNotificationPreferences({ browserNotificationsEnabled: true });
    return permRes;
  }, [updateNotificationPreferences]);

  const publishAnnouncement = useCallback(
    async (input: CreateAnnouncementInput) => {
      if (SUPABASE_CONFIGURED) {
        if (!isAdministrator(currentUser)) {
          return { ok: false, error: 'Only an active administrator may publish announcements.' };
        }
        const targetDepartmentId =
          input.targetScope === 'department' && input.targetDepartment
            ? resolveDepartmentId(departments, input.targetDepartment)
            : undefined;
        const res = await publishAnnouncementInSupabase({
          title: input.title,
          message: input.message,
          targetScope: input.targetScope,
          targetDepartmentId,
          targetStaffId: input.targetStaffId,
          relatedRequestId: input.requestId,
        });
        if (res.ok) await refreshWorkspace();
        return res;
      }

      const res = createAdminAnnouncementNotifications({
        staff,
        actor: currentUser,
        input,
      });
      if (!res.ok) return { ok: false, error: res.error };
      dispatchNotifications(res.notifications);
      appendActivityLog(res.auditLog);
      return { ok: true, recipientCount: res.recipientCount };
    },
    [staff, departments, currentUser, dispatchNotifications, appendActivityLog, refreshWorkspace]
  );

  // Subscribe to real-time call signaling events when signaling is ready
  useEffect(() => {
    if (!currentUser) return;
    const unsubscribe = signalingService.subscribe((event) => {
      if (signalingService.status !== 'ready') return;
      if (event.toStaffId !== currentUser.id) return;

      if (event.type === 'call-invite') {
        const caller =
          staffMapRef.current.get(event.fromStaffId) ??
          ({
            id: event.fromStaffId,
            departmentId: '',
            fullName: event.fromStaffName,
            username: event.fromStaffName,
            email: '',
            role: 'staff',
            department: 'Reception',
            presence: 'Online',
            accountStatus: 'Active',
            extension: '100',
            avatarColor: '#0C2340',
          } satisfies StaffMember);

        incomingOfferRef.current = {
          callId: event.callId,
          fromStaffId: event.fromStaffId,
          sdpOffer: event.sdpOffer,
        };
        activeCallIdRef.current = event.callId;

        setCallCenterOpen(true);
        setActiveCall({
          ...buildIdleCallState(signalingService.status),
          status: 'ringing',
          mode: 'peer',
          direction: 'Incoming',
          colleague: caller,
          relatedRequestRef: event.relatedRequestRef,
          startedAt: Date.now(),
          signalingNotice: `Incoming WebRTC audio call from ${event.fromStaffName}.`,
        });

        const notif = createCallNotification({
          recipient: currentUser,
          callerName: event.fromStaffName,
          callerId: event.fromStaffId,
          kind: 'incoming_call',
          signalingConnected: true,
          requestReference: event.relatedRequestRef,
        });
        if (notif) dispatchNotifications([notif]);
      } else if (event.type === 'call-accept' && webrtcSessionRef.current) {
        void webrtcSessionRef.current.acceptAnswer(event.sdpAnswer);
      } else if (event.type === 'screen-share-offer' && webrtcSessionRef.current && activeCallIdRef.current === event.callId) {
        void webrtcSessionRef.current.acceptRenegotiationOffer(event.sdpOffer).then(async (sdpAnswer) => {
          await signalingService.sendSignal({
            type: 'screen-share-answer',
            callId: event.callId,
            fromStaffId: currentUser.id,
            toStaffId: event.fromStaffId,
            sdpAnswer,
          });
        }).catch((error) => {
          setActiveCall((prev) => ({ ...prev, screenShareError: error instanceof Error ? error.message : 'Could not receive the screen share.' }));
        });
      } else if (event.type === 'screen-share-answer' && webrtcSessionRef.current && activeCallIdRef.current === event.callId) {
        void webrtcSessionRef.current.applyRenegotiationAnswer(event.sdpAnswer).catch((error) => {
          setActiveCall((prev) => ({ ...prev, screenShareError: error instanceof Error ? error.message : 'Could not connect the screen share.' }));
        });
      } else if (event.type === 'screen-share-state' && activeCallIdRef.current === event.callId && !event.sharing) {
        setRemoteScreenStream(null);
      } else if (event.type === 'webrtc-ice-candidate' && webrtcSessionRef.current) {
        void webrtcSessionRef.current.addIceCandidate(event.candidate);
      } else if (event.type === 'call-reject') {
        cleanupWebRTCResources();
        setActiveCall((prev) => ({
          ...prev,
          status: 'ended',
          micStatus: 'idle',
          webrtcConnectionState: 'closed',
          endedReason: event.reason ?? 'Call declined by colleague.',
          endedAt: Date.now(),
        }));
      } else if (event.type === 'call-end') {
        const wasRinging = activeCallRef.current.status === 'ringing';
        const colleagueSnapshot = activeCallRef.current.colleague;
        const relatedRef = activeCallRef.current.relatedRequestRef;
        cleanupWebRTCResources();
        setActiveCall((prev) => ({
          ...prev,
          status: 'ended',
          micStatus: 'idle',
          webrtcConnectionState: 'closed',
          endedReason: 'Call ended by remote colleague.',
          endedAt: Date.now(),
          screenSharing: false,
        }));
        if (wasRinging && colleagueSnapshot) {
          const notif = createCallNotification({
            recipient: currentUser,
            callerName: colleagueSnapshot.fullName,
            callerId: colleagueSnapshot.id,
            kind: 'missed_call',
            signalingConnected: true,
            requestReference: relatedRef,
          });
          if (notif) dispatchNotifications([notif]);
        }
      }
    });
    return () => unsubscribe();
  }, [currentUser, signalingService, dispatchNotifications, cleanupWebRTCResources]);

  const startOutgoingCall = useCallback(
    async (colleague: StaffMember, relatedRequestRef?: string) => {
      cleanupWebRTCResources();
      setCallCenterOpen(true);

      if (!isOnline) {
        const offlineError = 'Network interruption: workstation is currently offline.';
        recordCallHistoryEntry({
          colleague,
          direction: 'Outgoing',
          outcome: 'Failed',
          durationSeconds: 0,
          relatedRequestRef,
          hadScreenShare: false,
          failureReason: offlineError,
        });
        setActiveCall({
          ...buildIdleCallState(signalingService.status),
          status: 'failed',
          mode: 'peer',
          direction: 'Outgoing',
          colleague,
          relatedRequestRef,
          errorMessage: offlineError,
        });
        return;
      }

      const authPerm = canInitiateAudioCall(currentUser, colleague);
      if (!authPerm.allowed) {
        const reason = authPerm.reason ?? 'User unavailable or unauthorized.';
        recordCallHistoryEntry({
          colleague,
          direction: 'Outgoing',
          outcome: 'Unavailable',
          durationSeconds: 0,
          relatedRequestRef,
          hadScreenShare: false,
          failureReason: reason,
        });
        setActiveCall({
          ...buildIdleCallState(signalingService.status),
          status: 'failed',
          mode: 'peer',
          direction: 'Outgoing',
          colleague,
          relatedRequestRef,
          errorMessage: reason,
        });
        return;
      }

      const startedAtMs = Date.now();
      setActiveCall({
        ...buildIdleCallState(signalingService.status),
        status: 'calling',
        mode: 'peer',
        direction: 'Outgoing',
        colleague,
        relatedRequestRef,
        micStatus: 'requesting',
        startedAt: startedAtMs,
        signalingNotice: signalingService.statusMessage,
      });

      const micRes = await acquireMicrophoneStream();
      if (!micRes.ok) {
        recordCallHistoryEntry({
          colleague,
          direction: 'Outgoing',
          outcome: 'Failed',
          durationSeconds: 0,
          startedAtMs,
          relatedRequestRef,
          hadScreenShare: false,
          failureReason: micRes.error,
        });
        setActiveCall({
          ...buildIdleCallState(signalingService.status),
          status: 'failed',
          mode: 'peer',
          direction: 'Outgoing',
          colleague,
          relatedRequestRef,
          micStatus: micRes.micStatus,
          startedAt: startedAtMs,
          endedAt: Date.now(),
          errorMessage: micRes.error,
        });
        return;
      }

      try {
        const callId = `call-${startedAtMs}`;
        activeCallIdRef.current = callId;
        const session = new WebRTCAudioSession(micRes.stream, {
          onConnectionStateChange: (state) => {
            setActiveCall((prev) => {
              if (prev.status === 'idle' || prev.status === 'ended') return prev;
              if (state === 'connected') {
                return {
                  ...prev,
                  status: 'connected',
                  webrtcConnectionState: state,
                  startedAt: Date.now(),
                  elapsedSeconds: 0,
                  errorMessage: undefined,
                };
              }
              return { ...prev, webrtcConnectionState: state };
            });
          },
          onRemoteStream: (stream) => setRemoteAudioStream(stream),
          onRemoteVideoStream: (stream) => setRemoteScreenStream(stream),
          onIceCandidate: (candidate) => {
            if (signalingService.status === 'ready' && currentUser) {
              void signalingService.sendSignal({
                type: 'webrtc-ice-candidate',
                callId,
                fromStaffId: currentUser.id,
                toStaffId: colleague.id,
                candidate,
              });
            }
          },
          onConnectionFailure: (message) => {
            setActiveCall((prev) => ({
              ...prev,
              status: 'failed',
              webrtcConnectionState: 'failed',
              errorMessage: message,
            }));
          },
          onNetworkInterruption: (message) => {
            setActiveCall((prev) => ({
              ...prev,
              webrtcConnectionState: 'disconnected',
              errorMessage: message,
            }));
          },
        });

        webrtcSessionRef.current = session;
        const offer = await session.createOffer();
        const signalResult = await signalingService.sendSignal({
          type: 'call-invite',
          callId,
          fromStaffId: currentUser!.id,
          fromStaffName: currentUser!.fullName,
          toStaffId: colleague.id,
          relatedRequestRef,
          sdpOffer: offer,
          sentAt: new Date(startedAtMs).toISOString(),
        });

        setActiveCall((prev) => ({
          ...prev,
          status: 'calling',
          micStatus: 'active',
          webrtcConnectionState: session.pc.connectionState,
          signalingStatus: signalingService.status,
          signalingNotice: signalResult.ok
            ? `WebRTC SDP offer dispatched to ${colleague.fullName}. Waiting for answer...`
            : `${signalResult.error} Local microphone and WebRTC offer are initialized, but remote peer connection requires Supabase Realtime signaling.`,
        }));
      } catch (err) {
        micRes.stream.getTracks().forEach((t) => t.stop());
        const message =
          err instanceof Error ? err.message : 'Unable to initialize WebRTC peer connection.';
        recordCallHistoryEntry({
          colleague,
          direction: 'Outgoing',
          outcome: 'Failed',
          durationSeconds: 0,
          startedAtMs,
          relatedRequestRef,
          hadScreenShare: false,
          failureReason: message,
        });
        setActiveCall({
          ...buildIdleCallState(signalingService.status),
          status: 'failed',
          mode: 'peer',
          direction: 'Outgoing',
          colleague,
          relatedRequestRef,
          micStatus: 'error',
          startedAt: startedAtMs,
          endedAt: Date.now(),
          errorMessage: message,
        });
      }
    },
    [
      cleanupWebRTCResources,
      isOnline,
      currentUser,
      signalingService,
      recordCallHistoryEntry,
    ]
  );

  const simulateIncomingCall = useCallback(
    (colleague?: StaffMember, relatedRequestRef?: string) => {
      const perm = canAcceptOrRejectCall(currentUser);
      if (!perm.allowed) return;

      cleanupWebRTCResources();
      incomingOfferRef.current = null;
      const caller =
        colleague ??
        staff.find((s) => s.id !== currentUser?.id && s.accountStatus === 'Active') ??
        staff[1];
      setCallCenterOpen(true);
      setActiveCall({
        ...buildIdleCallState(signalingService.status),
        status: 'ringing',
        mode: 'peer',
        direction: 'Incoming',
        colleague: caller ?? null,
        relatedRequestRef: relatedRequestRef ?? 'DUL-2026-0104',
        startedAt: Date.now(),
        signalingNotice:
          'Incoming call ringing state preview. Answering checks microphone access and requires a real remote SDP offer from Supabase Realtime signaling to enter Connected state.',
      });
    },
    [currentUser, cleanupWebRTCResources, staff, signalingService.status]
  );

  const acceptIncomingCall = useCallback(async () => {
    const snapshot = activeCallRef.current;
    if (snapshot.status !== 'ringing' || !snapshot.colleague) return;

    const perm = canAcceptOrRejectCall(currentUser);
    if (!perm.allowed) {
      setActiveCall((prev) => ({
        ...prev,
        status: 'failed',
        errorMessage: perm.reason,
      }));
      return;
    }

    setActiveCall((prev) => ({ ...prev, micStatus: 'requesting' }));
    const micRes = await acquireMicrophoneStream();
    if (!micRes.ok) {
      recordCallHistoryEntry({
        colleague: snapshot.colleague,
        direction: 'Incoming',
        outcome: 'Failed',
        durationSeconds: 0,
        startedAtMs: snapshot.startedAt,
        relatedRequestRef: snapshot.relatedRequestRef,
        hadScreenShare: false,
        failureReason: micRes.error,
      });
      setActiveCall((prev) => ({
        ...prev,
        status: 'failed',
        micStatus: micRes.micStatus,
        errorMessage: micRes.error,
        endedAt: Date.now(),
      }));
      return;
    }

    const offerPayload = incomingOfferRef.current;
    if (offerPayload && signalingService.status === 'ready' && currentUser) {
      activeCallIdRef.current = offerPayload.callId;
      try {
        const session = new WebRTCAudioSession(micRes.stream, {
          onConnectionStateChange: (state) => {
            setActiveCall((prev) => {
              if (prev.status === 'idle' || prev.status === 'ended') return prev;
              if (state === 'connected') {
                return {
                  ...prev,
                  status: 'connected',
                  webrtcConnectionState: state,
                  startedAt: Date.now(),
                  elapsedSeconds: 0,
                  errorMessage: undefined,
                };
              }
              return { ...prev, webrtcConnectionState: state };
            });
          },
          onRemoteStream: (stream) => setRemoteAudioStream(stream),
          onRemoteVideoStream: (stream) => setRemoteScreenStream(stream),
          onIceCandidate: (candidate) => {
            void signalingService.sendSignal({
              type: 'webrtc-ice-candidate',
              callId: offerPayload.callId,
              fromStaffId: currentUser.id,
              toStaffId: offerPayload.fromStaffId,
              candidate,
            });
          },
          onConnectionFailure: (message) => {
            setActiveCall((prev) => ({
              ...prev,
              status: 'failed',
              webrtcConnectionState: 'failed',
              errorMessage: message,
            }));
          },
          onNetworkInterruption: (message) => {
            setActiveCall((prev) => ({
              ...prev,
              webrtcConnectionState: 'disconnected',
              errorMessage: message,
            }));
          },
        });
        webrtcSessionRef.current = session;
        const answer = await session.acceptOfferAndCreateAnswer(offerPayload.sdpOffer);
        await signalingService.sendSignal({
          type: 'call-accept',
          callId: offerPayload.callId,
          fromStaffId: currentUser.id,
          toStaffId: offerPayload.fromStaffId,
          sdpAnswer: answer,
        });
        setActiveCall((prev) => ({
          ...prev,
          micStatus: 'active',
          webrtcConnectionState: session.pc.connectionState,
        }));
        return;
      } catch (err) {
        micRes.stream.getTracks().forEach((t) => t.stop());
        const reason =
          err instanceof Error ? err.message : 'Unable to establish WebRTC answer.';
        setActiveCall((prev) => ({
          ...prev,
          status: 'failed',
          micStatus: 'error',
          errorMessage: reason,
          endedAt: Date.now(),
        }));
        return;
      }
    }

    // No live signaling offer -> release mic immediately and refuse to fake 'connected'
    micRes.stream.getTracks().forEach((t) => t.stop());
    const reason =
      'Microphone access verified, but a live WebRTC connection cannot be established without a remote SDP offer from an active Supabase Realtime signaling session.';
    recordCallHistoryEntry({
      colleague: snapshot.colleague,
      direction: 'Incoming',
      outcome: 'Failed',
      durationSeconds: 0,
      startedAtMs: snapshot.startedAt,
      relatedRequestRef: snapshot.relatedRequestRef,
      hadScreenShare: false,
      failureReason: reason,
    });
    setActiveCall((prev) => ({
      ...prev,
      status: 'failed',
      micStatus: 'idle',
      webrtcConnectionState: 'closed',
      errorMessage: reason,
      endedAt: Date.now(),
    }));
  }, [currentUser, recordCallHistoryEntry, signalingService]);

  const rejectIncomingCall = useCallback(() => {
    const snapshot = activeCallRef.current;
    const offerPayload = incomingOfferRef.current;
    incomingOfferRef.current = null;
    if (offerPayload && currentUser && signalingService.status === 'ready') {
      void signalingService.sendSignal({
        type: 'call-reject',
        callId: offerPayload.callId,
        fromStaffId: currentUser.id,
        toStaffId: offerPayload.fromStaffId,
      });
    }
    cleanupWebRTCResources();
    const endedAtMs = Date.now();
    if (snapshot.colleague) {
      recordCallHistoryEntry({
        colleague: snapshot.colleague,
        direction: 'Incoming',
        outcome: 'Rejected',
        durationSeconds: 0,
        startedAtMs: snapshot.startedAt,
        endedAtMs,
        relatedRequestRef: snapshot.relatedRequestRef,
        hadScreenShare: false,
      });
    }
    setActiveCall((prev) => ({
      ...prev,
      status: 'ended',
      micStatus: 'idle',
      webrtcConnectionState: 'closed',
      endedReason: 'Incoming call rejected.',
      endedAt: endedAtMs,
      screenSharing: false,
    }));
  }, [cleanupWebRTCResources, recordCallHistoryEntry, currentUser, signalingService]);

  const toggleMuteCall = useCallback(() => {
    setActiveCall((prev) => {
      const nextMuted = !prev.muted;
      webrtcSessionRef.current?.setMuted(nextMuted);
      const nextMicStatus =
        prev.micStatus === 'active' || prev.micStatus === 'muted'
          ? nextMuted
            ? 'muted'
            : 'active'
          : prev.micStatus;
      return {
        ...prev,
        muted: nextMuted,
        micStatus: nextMicStatus,
      };
    });
  }, []);

  const endActiveCall = useCallback(() => {
    const snapshot = activeCallRef.current;
    const endedAtMs = Date.now();
    if (snapshot.colleague && currentUser && signalingService.status === 'ready') {
      void signalingService.sendSignal({
        type: 'call-end',
        callId: incomingOfferRef.current?.callId ?? `call-${snapshot.startedAt ?? endedAtMs}`,
        fromStaffId: currentUser.id,
        toStaffId: snapshot.colleague.id,
      });
    }
    incomingOfferRef.current = null;
    cleanupWebRTCResources();

    const outcome: CallStatus =
      snapshot.status === 'connected'
        ? 'Ended'
        : snapshot.status === 'calling'
          ? 'Cancelled'
          : snapshot.status === 'ringing'
            ? 'Missed'
            : 'Ended';

    if (snapshot.colleague) {
      recordCallHistoryEntry({
        colleague: snapshot.colleague,
        direction: snapshot.direction,
        outcome,
        durationSeconds: snapshot.elapsedSeconds,
        startedAtMs: snapshot.startedAt,
        endedAtMs,
        relatedRequestRef: snapshot.relatedRequestRef,
        hadScreenShare: snapshot.screenSharing,
      });

      if (
        outcome === 'Missed' &&
        snapshot.mode === 'peer' &&
        signalingService.status === 'ready'
      ) {
        const missedNotif = createCallNotification({
          recipient: currentUser,
          callerName: snapshot.colleague.fullName,
          callerId: snapshot.colleague.id,
          kind: 'missed_call',
          signalingConnected: true,
          requestReference: snapshot.relatedRequestRef,
        });
        if (missedNotif) dispatchNotifications([missedNotif]);
      }
    }

    setActiveCall((prev) => ({
      ...prev,
      status: 'ended',
      micStatus: 'idle',
      webrtcConnectionState: 'closed',
      endedReason:
        outcome === 'Cancelled'
          ? 'Outgoing call cancelled before peer connected.'
          : outcome === 'Missed'
            ? 'Incoming call ended without answering.'
            : 'Audio call ended.',
      endedAt: endedAtMs,
      screenSharing: false,
      screenShareStatusMessage: undefined,
    }));
  }, [
    cleanupWebRTCResources,
    recordCallHistoryEntry,
    signalingService,
    currentUser,
    dispatchNotifications,
  ]);

  const dismissCallSummary = useCallback(() => {
    cleanupWebRTCResources();
    setActiveCall(buildIdleCallState(signalingService.status));
  }, [cleanupWebRTCResources, signalingService.status]);

  const startWebRTCLoopbackTest = useCallback(async () => {
    if (!currentUser) return;
    cleanupWebRTCResources();
    setCallCenterOpen(true);

    const startedAtMs = Date.now();
    setActiveCall({
      ...buildIdleCallState(signalingService.status),
      status: 'calling',
      mode: 'loopback',
      direction: 'Outgoing',
      colleague: currentUser,
      micStatus: 'requesting',
      startedAt: startedAtMs,
      signalingNotice:
        'Single-workstation WebRTC loopback test: establishing two local RTCPeerConnection peers in memory.',
    });

    const micRes = await acquireMicrophoneStream();
    if (!micRes.ok) {
      setActiveCall((prev) => ({
        ...prev,
        status: 'failed',
        micStatus: micRes.micStatus,
        errorMessage: micRes.error,
        endedAt: Date.now(),
      }));
      return;
    }

    try {
      const pair = await startWebRTCLoopbackPair(micRes.stream, {
        onConnectionStateChange: (state) => {
          setActiveCall((prev) => {
            if (prev.status === 'idle' || prev.status === 'ended') return prev;
            if (state === 'connected') {
              return {
                ...prev,
                status: 'connected',
                micStatus: prev.muted ? 'muted' : 'active',
                webrtcConnectionState: state,
                startedAt: Date.now(),
                elapsedSeconds: 0,
                errorMessage: undefined,
              };
            }
            return { ...prev, webrtcConnectionState: state };
          });
        },
        onRemoteStream: (stream) => setRemoteAudioStream(stream),
        onConnectionFailure: (message) => {
          setActiveCall((prev) => ({
            ...prev,
            status: 'failed',
            webrtcConnectionState: 'failed',
            errorMessage: message,
          }));
        },
        onNetworkInterruption: (message) => {
          setActiveCall((prev) => ({
            ...prev,
            webrtcConnectionState: 'disconnected',
            errorMessage: message,
          }));
        },
      });

      webrtcSessionRef.current = pair.callerSession;
      loopbackCloseRef.current = pair.closeAll;
      setActiveCall((prev) => ({
        ...prev,
        micStatus: 'active',
        webrtcConnectionState: pair.callerSession.pc.connectionState,
      }));
    } catch (err) {
      micRes.stream.getTracks().forEach((t) => t.stop());
      setActiveCall((prev) => ({
        ...prev,
        status: 'failed',
        micStatus: 'error',
        errorMessage:
          err instanceof Error ? err.message : 'WebRTC loopback diagnostic failed.',
        endedAt: Date.now(),
      }));
    }
  }, [currentUser, cleanupWebRTCResources, signalingService.status]);

  const startScreenShare = useCallback(async () => {
    if (activeCallRef.current.status !== 'connected') {
      setActiveCall((prev) => ({
        ...prev,
        screenShareError:
          'Screen sharing is only enabled during an established WebRTC audio call.',
      }));
      return;
    }

    const res = await acquireScreenShareStream();
    if (!res.ok) {
      setActiveCall((prev) => ({
        ...prev,
        screenSharing: false,
        screenShareError: res.error,
      }));
      return;
    }

    screenStreamRef.current = res.stream;
    setScreenStream(res.stream);
    const session = webrtcSessionRef.current;
    const callId = activeCallIdRef.current;
    const peerId = activeCallRef.current.colleague?.id;
    if (!session || !callId || !peerId || !currentUser) {
      res.stream.getTracks().forEach((track) => track.stop());
      screenStreamRef.current = null;
      setScreenStream(null);
      setActiveCall((prev) => ({ ...prev, screenShareError: 'The active call connection is unavailable. End the call and reconnect before sharing.' }));
      return;
    }

    session.attachScreenStream(res.stream);
    try {
      const sdpOffer = await session.createRenegotiationOffer();
      const result = await signalingService.sendSignal({
        type: 'screen-share-offer', callId, fromStaffId: currentUser.id, toStaffId: peerId, sdpOffer,
      });
      if (!result.ok) throw new Error(result.error ?? 'Could not signal the screen share to your colleague.');
      await signalingService.sendSignal({
        type: 'screen-share-state', callId, fromStaffId: currentUser.id, toStaffId: peerId, sharing: true,
      });
    } catch (error) {
      session.detachScreenStream();
      screenStreamRef.current = null;
      setScreenStream(null);
      res.stream.getTracks().forEach((track) => track.stop());
      setActiveCall((prev) => ({ ...prev, screenSharing: false, screenShareError: error instanceof Error ? error.message : 'Could not start screen sharing.' }));
      return;
    }

    setActiveCall((prev) => ({
      ...prev,
      screenSharing: true,
      screenShareStatusMessage:
        'Screen sharing is connected to your colleague over the active WebRTC call. It is not recorded.',
      screenShareError: undefined,
    }));

    const videoTrack = res.stream.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.addEventListener('ended', () => {
        stopScreenShare();
      });
    }
  }, [stopScreenShare, currentUser, signalingService]);

  const value: AppContextValue = {
    currentUser,
    authLoading,
    workspaceLoading,
    workspaceError,
    isOnline,
    simulatedOffline,
    toggleSimulatedOffline,
    supabaseConfigured: SUPABASE_CONFIGURED,
    backendMode: connectionSummary.mode,
    repositoryMode: connectionSummary.mode,
    repositoryLabel: SUPABASE_CONFIGURED
      ? 'Supabase PostgreSQL + Auth + Storage + Realtime'
      : 'Local Storage (Supabase Credentials Not Set)',
    backendStatusMessage: connectionSummary.statusMessage,
    login,
    loginDemo: login,
    requestPasswordReset,
    logout,
    refreshWorkspace,
    departments,
    staff,
    pilotLimit: PILOT_STAFF_LIMIT,
    addStaffMember,
    updateStaffMember,
    updateOwnPresence,
    toggleStaffAccountStatus,
    removeStaffMember,
    sendStaffPasswordReset,
    requests,
    generateNextReferenceNumber,
    saveOrSubmitRequest,
    approveRequest,
    requestCorrection,
    addVerificationComment,
    resubmitRequest,
    reassignRequest,
    getAttachmentSignedUrl,
    resetDemoData,
    notifications: userNotifications,
    unreadNotificationCount,
    latestToastNotification,
    dismissToastNotification,
    notificationPreferences,
    notificationRealtimeLabel: notificationRealtime.providerLabel,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotification,
    updateNotificationPreferences,
    enableBrowserNotifications,
    publishAnnouncement,
    activityLogs,
    isDirectoryOpen,
    setDirectoryOpen,
    isCallCenterOpen,
    setCallCenterOpen,
    activeCall,
    callHistory,
    screenStream,
    remoteScreenStream,
    remoteAudioStream,
    startOutgoingCall,
    simulateIncomingCall,
    acceptIncomingCall,
    rejectIncomingCall,
    toggleMuteCall,
    endActiveCall,
    dismissCallSummary,
    startWebRTCLoopbackTest,
    startScreenShare,
    stopScreenShare,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
