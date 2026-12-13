export type CanonicalStaffRole = 'administrator' | 'staff' | 'verifier';

export type StaffRole =
  | CanonicalStaffRole
  | 'Centre Administrator'
  | 'Senior Verifier'
  | 'Technical Inspector'
  | 'Desk Officer';

export type StaffDepartment =
  | 'Roadworthiness Unit'
  | 'Vehicle Inspection'
  | 'Vehicle Inspection & Registration'
  | 'Reception'
  | 'Licensing & Records'
  | 'Biometric Capture Unit'
  | 'Physical Examination & Eye Test'
  | 'Finance & Accounts'
  | 'Human Resource';

export type StaffPresence = 'Online' | 'Busy' | 'Away' | 'Offline';

export type AccountStatus = 'Active' | 'Suspended';

/** DB Table: departments */
export interface Department {
  id: string;
  code: string;
  name: StaffDepartment;
  officeName: string;
  createdAt: string;
}

/** DB Table: staff */
export interface StaffMember {
  id: string;
  departmentId: string;
  fullName: string;
  username: string;
  email: string;
  role: StaffRole;
  canonicalRole?: CanonicalStaffRole;
  jobTitle?: string;
  department: StaffDepartment;
  presence: StaffPresence;
  accountStatus: AccountStatus;
  extension: string;
  avatarColor: string;
  avatarUrl?: string;
  createdAt?: string;
}

export type RequestCategory =
  | 'Vehicle Registration'
  | 'Ownership Transfer'
  | 'Roadworthy'
  | 'Other';

export type RequestStatus =
  | 'Pending Verification'
  | 'Approved'
  | 'Correction Required'
  | 'Draft';

export type VerificationActionType =
  | 'Created Draft'
  | 'Submitted'
  | 'Approved'
  | 'Correction Requested'
  | 'Verification Comment'
  | 'Resubmitted'
  | 'Reassigned';

/** DB Table: attachments */
export interface VerificationAttachment {
  id: string;
  requestId?: string;
  revisionId?: string;
  name: string;
  type: 'photo' | 'document';
  mimeType: string;
  sizeLabel: string;
  sizeBytes?: number;
  storageBucket?: string;
  storagePath?: string;
  previewUrl?: string;
  uploadedAt: string;
  uploadedById?: string;
  uploadedBy: string;
}

/** DB Table: verification_revisions (immutable payload snapshot per version) */
export interface VerificationRevisionSnapshot {
  category: RequestCategory;
  vehicleRegistrationNumber: string;
  chassisNumber: string;
  transactionReference: string;
  description: string;
  engineNumber?: string;
  vehicleMakeModel?: string;
  customsDeclarationRef?: string;
  currentOwnerName?: string;
  incomingOwnerName?: string;
  transferDeedRef?: string;
  inspectionBay?: string;
  odometerKm?: string;
  brakeEmissionsResult?: 'Pass' | 'Conditional' | '';
  otherSubjectTitle?: string;
}

export interface VerificationRevision {
  id: string;
  requestId?: string;
  version: number;
  action: VerificationActionType;
  actorId: string;
  actorName: string;
  timestamp: string;
  comments: string;
  previousVerifierId?: string;
  previousVerifierName?: string;
  newVerifierId?: string;
  newVerifierName?: string;
  statusAfter: RequestStatus;
  snapshot?: VerificationRevisionSnapshot;
}

/** DB Table: verification_actions (explicit immutable decision & handoff audit trail) */
export interface VerificationAction {
  id: string;
  requestId: string;
  revisionId?: string;
  actionType: VerificationActionType;
  actorId: string;
  actorName: string;
  previousVerifierId?: string;
  previousVerifierName?: string;
  newVerifierId?: string;
  newVerifierName?: string;
  statusAfter: RequestStatus;
  comments: string;
  createdAt: string;
}

/** DB Table: verification_requests */
export interface VerificationRequest {
  id: string;
  referenceNumber: string;
  category: RequestCategory;
  status: RequestStatus;
  vehicleRegistrationNumber: string;
  chassisNumber: string;
  transactionReference: string;
  description: string;
  // Conditional category metadata (maps to jsonb `metadata` in Supabase)
  engineNumber?: string;
  vehicleMakeModel?: string;
  customsDeclarationRef?: string;
  currentOwnerName?: string;
  incomingOwnerName?: string;
  transferDeedRef?: string;
  inspectionBay?: string;
  odometerKm?: string;
  brakeEmissionsResult?: 'Pass' | 'Conditional' | '';
  otherSubjectTitle?: string;
  // Workflow ownership
  requesterId: string;
  requesterName: string;
  assignedVerifierId: string;
  assignedVerifierName: string;
  currentRevision: number;
  submittedAt: string;
  decidedAt?: string;
  latestDecisionComments?: string;
  attachments: VerificationAttachment[];
  revisions: VerificationRevision[];
  actions: VerificationAction[];
}

export type NotificationKind =
  | 'assignment'
  | 'submission'
  | 'approval'
  | 'correction'
  | 'reassignment'
  | 'incoming_call'
  | 'missed_call'
  | 'announcement';

/** DB Table: notifications */
export interface NotificationItem {
  id: string;
  recipientId: string;
  senderId?: string;
  senderName?: string;
  title: string;
  message: string;
  requestId?: string;
  requestReference?: string;
  createdAt: string;
  read: boolean;
  readAt?: string;
  kind: NotificationKind;
}

/** DB Table: notification_preferences */
export interface NotificationPreferences {
  staffId: string;
  inAppEnabled: boolean;
  soundAlertsEnabled: boolean;
  incomingCallAlertsEnabled: boolean;
  browserNotificationsEnabled: boolean;
  updatedAt: string;
}

/** DB Table: audit_logs */
export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actionType:
    | 'Request Submitted'
    | 'Request Assigned'
    | 'Verification Approved'
    | 'Correction Requested'
    | 'Verification Comment'
    | 'Request Resubmitted'
    | 'Request Reassigned'
    | 'Staff Added'
    | 'Staff Updated'
    | 'Role Changed'
    | 'Account Status Changed'
    | 'Announcement Sent'
    | 'Demo Sign In'
    | 'Local Sign In';
  entityTable?:
    | 'staff'
    | 'departments'
    | 'verification_requests'
    | 'verification_actions'
    | 'calls'
    | 'notifications';
  entityId?: string;
  targetRef: string;
  details: string;
}

export type CallStatus =
  | 'Ended'
  | 'Rejected'
  | 'Missed'
  | 'Cancelled'
  | 'Unavailable'
  | 'Failed'
  | 'Completed (Demo)';

export type CallLifecycleStatus =
  | 'idle'
  | 'calling'
  | 'ringing'
  | 'connected'
  | 'ended'
  | 'failed';

export type MicrophoneStatus =
  | 'idle'
  | 'requesting'
  | 'active'
  | 'muted'
  | 'denied'
  | 'not-found'
  | 'error';

export type SignalingStatus = 'not-configured' | 'connecting' | 'ready' | 'error';

/** DB Table: calls */
export interface CallHistoryItem {
  id: string;
  callerId?: string;
  callerName?: string;
  calleeId?: string;
  receiverName?: string;
  colleagueId: string;
  colleagueName: string;
  colleagueDepartment: string;
  direction: 'Outgoing' | 'Incoming';
  outcome: CallStatus;
  durationSeconds: number;
  timestamp: string;
  startedAt?: string;
  endedAt?: string;
  relatedRequestId?: string;
  relatedRequestRef?: string;
  hadScreenShare: boolean;
  failureReason?: string;
}

export interface ActiveCallState {
  status: CallLifecycleStatus;
  mode: 'peer' | 'loopback';
  direction: 'Outgoing' | 'Incoming';
  colleague: StaffMember | null;
  relatedRequestRef?: string;
  muted: boolean;
  micStatus: MicrophoneStatus;
  webrtcConnectionState: string;
  signalingStatus: SignalingStatus;
  signalingNotice?: string;
  errorMessage?: string;
  endedReason?: string;
  startedAt?: number;
  endedAt?: number;
  elapsedSeconds: number;
  screenSharing: boolean;
  screenShareStatusMessage?: string;
  screenShareError?: string;
}

export type EffectivePermissionRole =
  | 'Administrator'
  | 'Assigned Verifier'
  | 'Requester'
  | 'Staff Member';
