import React, { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  Image as ImageIcon,
  MessageSquarePlus,
  Phone,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  canAddVerificationComment,
  canApproveRequest,
  canRequestCorrection,
  canResubmitRequest,
  canViewVerificationRequest,
  getEffectivePermissionRole,
} from '../services/permissions';
import {
  fileToDataUrl,
  formatFileSize,
  validateAttachmentFile,
} from '../services/storageService';
import type { VerificationAttachment } from '../types';
import { RequestStatusLabel, formatDateTime } from '../components/StatusIndicator';

export const VerificationDetailsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const {
    requests,
    staff,
    currentUser,
    supabaseConfigured,
    approveRequest,
    requestCorrection,
    addVerificationComment,
    resubmitRequest,
    getAttachmentSignedUrl,
    startOutgoingCall,
  } = useApp();

  const request = useMemo(() => requests.find((r) => r.id === id), [requests, id]);

  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [approvalComment, setApprovalComment] = useState('');
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [correctionComment, setCorrectionComment] = useState('');
  const [commentOpen, setCommentOpen] = useState(false);
  const [verifierComment, setVerifierComment] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // Lightbox / Attachment preview with signed URL resolution
  const [previewPhoto, setPreviewPhoto] = useState<VerificationAttachment | null>(null);
  const [previewDoc, setPreviewDoc] = useState<VerificationAttachment | null>(null);
  const [resolvedPreviewUrl, setResolvedPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Resubmission state when status === 'Correction Required'
  const [resubmitOpen, setResubmitOpen] = useState(false);
  const [updatedVehicleReg, setUpdatedVehicleReg] = useState('');
  const [updatedChassis, setUpdatedChassis] = useState('');
  const [updatedTxnRef, setUpdatedTxnRef] = useState('');
  const [updatedDesc, setUpdatedDesc] = useState('');
  const [resubmitNote, setResubmitNote] = useState('');
  const [newAttachments, setNewAttachments] = useState<VerificationAttachment[]>([]);
  const resubmitFilesRef = useRef<Map<string, File>>(new Map());

  // Revision snapshot inspection toggle
  const [expandedRevisionIds, setExpandedRevisionIds] = useState<Record<string, boolean>>({});

  const colleagueToContact = useMemo(() => {
    if (!currentUser || !request) return undefined;
    const targetId =
      currentUser.id === request.assignedVerifierId
        ? request.requesterId
        : request.assignedVerifierId;
    return staff.find((s) => s.id === targetId);
  }, [currentUser, request, staff]);

  if (!request) {
    return (
      <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-md p-8 text-center space-y-3">
        <h1 className="text-lg font-bold text-slate-900">Verification Request Not Found</h1>
        <p className="text-sm text-slate-600">
          The requested verification record could not be located in the current session.
        </p>
        <Link
          to="/"
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#0C2340] text-white rounded-md"
        >
          Return to Dashboard
        </Link>
      </div>
    );
  }

  const viewPerm = canViewVerificationRequest(currentUser, request);
  if (!viewPerm.allowed) {
    return (
      <div className="max-w-2xl mx-auto bg-white border border-slate-200 rounded-md p-8 text-center space-y-3">
        <ShieldAlert className="w-8 h-8 text-[#CE1126] mx-auto" aria-hidden="true" />
        <h1 className="text-lg font-bold text-slate-900">Verification Record Access Restricted</h1>
        <p className="text-sm text-slate-600">{viewPerm.reason}</p>
        <Link
          to="/"
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#0C2340] text-white rounded-md"
        >
          Return to Dashboard
        </Link>
      </div>
    );
  }

  const approvePerm = canApproveRequest(currentUser, request);
  const correctionPerm = canRequestCorrection(currentUser, request);
  const commentPerm = canAddVerificationComment(currentUser, request);
  const resubmitPerm = canResubmitRequest(currentUser, request);
  const effectiveRole = getEffectivePermissionRole(currentUser, request);

  const photos = request.attachments.filter((a) => a.type === 'photo');
  const documents = request.attachments.filter((a) => a.type === 'document');

  const handleOpenPhoto = async (photo: VerificationAttachment) => {
    setPreviewPhoto(photo);
    setResolvedPreviewUrl(photo.previewUrl ?? null);
    if (photo.storagePath && supabaseConfigured) {
      setPreviewLoading(true);
      const res = await getAttachmentSignedUrl(photo);
      setPreviewLoading(false);
      if (res.ok) setResolvedPreviewUrl(res.url);
    }
  };

  const handleOpenDoc = async (doc: VerificationAttachment) => {
    setPreviewDoc(doc);
    setResolvedPreviewUrl(doc.previewUrl ?? null);
    if (doc.storagePath && supabaseConfigured) {
      setPreviewLoading(true);
      const res = await getAttachmentSignedUrl(doc);
      setPreviewLoading(false);
      if (res.ok) setResolvedPreviewUrl(res.url);
    }
  };

  const handleConfirmApproval = async () => {
    setActionError(null);
    setIsProcessing(true);
    try {
      const res = await approveRequest(request.id, approvalComment);
      if (!res.ok) {
        setActionError(res.error ?? 'Unable to confirm verification.');
        return;
      }
      setConfirmModalOpen(false);
      setApprovalComment('');
      setActionSuccess('Verification decision recorded as Approved.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    setIsProcessing(true);
    try {
      const res = await requestCorrection(request.id, correctionComment);
      if (!res.ok) {
        setActionError(res.error ?? 'Unable to request correction.');
        return;
      }
      setCorrectionOpen(false);
      setCorrectionComment('');
      setActionSuccess('Correction request sent to the submitting officer.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSubmitVerifierComment = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    setIsProcessing(true);
    try {
      const res = await addVerificationComment(request.id, verifierComment);
      if (!res.ok) {
        setActionError(res.error ?? 'Unable to record verification comment.');
        return;
      }
      setCommentOpen(false);
      setVerifierComment('');
      setActionSuccess('Verification comment recorded in revision and audit history.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleResubmitFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    setActionError(null);

    for (const file of Array.from(files)) {
      const check = validateAttachmentFile(file);
      if (!check.ok) {
        setActionError(check.error);
        continue;
      }
      const previewUrl = !supabaseConfigured ? await fileToDataUrl(file) : undefined;
      const attId = `att-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      resubmitFilesRef.current.set(attId, file);
      setNewAttachments((prev) => [
        ...prev,
        {
          id: attId,
          name: file.name,
          type: check.attachmentType,
          mimeType: check.resolvedMimeType,
          sizeLabel: formatFileSize(file.size),
          sizeBytes: file.size,
          previewUrl,
          uploadedAt: new Date().toISOString(),
          uploadedById: currentUser?.id,
          uploadedBy: currentUser?.fullName ?? 'Staff',
        },
      ]);
    }
    e.target.value = '';
  };

  const handleResubmitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    setIsProcessing(true);
    try {
      const stagedFiles = newAttachments
        .map((a) => resubmitFilesRef.current.get(a.id))
        .filter((f): f is File => Boolean(f));

      const res = await resubmitRequest(
        request.id,
        updatedDesc || request.description,
        newAttachments,
        resubmitNote,
        {
          vehicleRegistrationNumber: updatedVehicleReg,
          chassisNumber: updatedChassis,
          transactionReference: updatedTxnRef,
        },
        stagedFiles
      );
      if (!res.ok) {
        setActionError(res.error ?? 'Unable to resubmit.');
        return;
      }
      resubmitFilesRef.current.clear();
      setResubmitOpen(false);
      setNewAttachments([]);
      setResubmitNote('');
      setActionSuccess('Request resubmitted to assigned verifier as a new revision.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#0C2340] mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back</span>
          </button>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {request.referenceNumber}
            </h1>
            <RequestStatusLabel status={request.status} />
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {request.category} · Submitted {formatDateTime(request.submittedAt)} · Dome Ultra DVLA
            Centre
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {colleagueToContact && (
            <button
              type="button"
              onClick={() => void startOutgoingCall(colleagueToContact, request.referenceNumber)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0C2340] bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Contact {colleagueToContact.fullName.split(' ')[0]}</span>
            </button>
          )}

          {(commentPerm.allowed || correctionPerm.allowed || approvePerm.allowed) && (
            <>
              {commentPerm.allowed && (
                <button
                  type="button"
                  onClick={() => {
                    setCommentOpen((prev) => !prev);
                    setActionError(null);
                  }}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0C2340] bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add Comment</span>
                </button>
              )}
              {correctionPerm.allowed && (
                <button
                  type="button"
                  onClick={() => {
                    setCorrectionOpen((prev) => !prev);
                    setActionError(null);
                  }}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#CE1126] bg-white border border-red-300 rounded-md hover:bg-red-50 transition-colors whitespace-nowrap"
                >
                  <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Request Correction</span>
                </button>
              )}
              {approvePerm.allowed && (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmModalOpen(true);
                    setActionError(null);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#006B3F] rounded-md hover:bg-[#005532] transition-colors whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Confirm Verification</span>
                </button>
              )}
            </>
          )}

          {resubmitPerm.allowed && (
            <button
              type="button"
              onClick={() => {
                setUpdatedVehicleReg(request.vehicleRegistrationNumber);
                setUpdatedChassis(request.chassisNumber);
                setUpdatedTxnRef(request.transactionReference);
                setUpdatedDesc(request.description);
                setResubmitOpen((prev) => !prev);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0C2340] rounded-md hover:bg-[#143661] transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Resubmit with Corrections</span>
            </button>
          )}
        </div>
      </div>

      {/* Notices */}
      {actionError && (
        <div
          className="p-4 bg-red-50 border border-red-200 rounded-md flex items-start gap-2.5 text-xs text-[#CE1126]"
          role="alert"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}

      {actionSuccess && (
        <div
          className="p-4 bg-emerald-50 border border-emerald-200 rounded-md flex items-start gap-2.5 text-xs text-[#006B3F]"
          role="status"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {request.status === 'Pending Verification' && !approvePerm.allowed && (
        <div className="p-4 bg-slate-100 border border-slate-200 rounded-md flex items-start gap-2.5 text-xs text-slate-700">
          <ShieldAlert className="w-4 h-4 text-[#0C2340] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold text-slate-900">
              Assigned Verifier Rule Active
            </p>
            <p className="mt-0.5">{approvePerm.reason}</p>
          </div>
        </div>
      )}

      {/* Verifier Comment Panel */}
      {commentOpen && (
        <form
          onSubmit={(e) => void handleSubmitVerifierComment(e)}
          className="bg-white border border-[#0C2340] rounded-md p-5 space-y-4"
        >
          <div>
            <h2 className="text-sm font-semibold text-[#0C2340]">
              Add Official Verification Comment
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Record inspection findings or verification notes without changing the current request
              status.
            </p>
          </div>
          <textarea
            rows={3}
            value={verifierComment}
            onChange={(e) => setVerifierComment(e.target.value)}
            placeholder="Enter verification comment..."
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
            required
          />
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setCommentOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isProcessing}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0C2340] rounded-md hover:bg-[#143661] disabled:opacity-60"
            >
              {isProcessing ? 'Saving...' : 'Save Verification Comment'}
            </button>
          </div>
        </form>
      )}

      {/* Request Correction Panel */}
      {correctionOpen && (
        <form
          onSubmit={(e) => void handleSubmitCorrection(e)}
          className="bg-white border border-red-300 rounded-md p-5 space-y-4"
        >
          <div>
            <h2 className="text-sm font-semibold text-[#CE1126]">
              Request Corrections from {request.requesterName}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Specify the exact document or vehicle details that must be corrected before
              verification can be approved.
            </p>
          </div>
          <textarea
            rows={3}
            value={correctionComment}
            onChange={(e) => setCorrectionComment(e.target.value)}
            placeholder="Describe required corrections..."
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#CE1126]"
            required
          />
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setCorrectionOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isProcessing}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#CE1126] rounded-md hover:bg-[#a80e1f] disabled:opacity-60"
            >
              {isProcessing ? 'Sending...' : 'Send Correction Request'}
            </button>
          </div>
        </form>
      )}

      {/* Resubmit with Corrections Panel */}
      {resubmitOpen && (
        <form
          onSubmit={(e) => void handleResubmitSubmit(e)}
          className="bg-white border border-[#0C2340] rounded-md p-5 space-y-4"
        >
          <div>
            <h2 className="text-sm font-semibold text-[#0C2340]">
              Resubmit Request to {request.assignedVerifierName}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Previous submitted values and correction feedback remain permanently preserved in the
              revision history.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Vehicle Registration Number
              </label>
              <input
                type="text"
                value={updatedVehicleReg}
                onChange={(e) => setUpdatedVehicleReg(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Chassis / VIN Number
              </label>
              <input
                type="text"
                value={updatedChassis}
                onChange={(e) => setUpdatedChassis(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Transaction Reference *
              </label>
              <input
                type="text"
                value={updatedTxnRef}
                onChange={(e) => setUpdatedTxnRef(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                required
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Updated Description / Verification Notes
            </label>
            <textarea
              rows={3}
              value={updatedDesc}
              onChange={(e) => setUpdatedDesc(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Correction Summary Comment *
            </label>
            <input
              type="text"
              value={resubmitNote}
              onChange={(e) => setResubmitNote(e.target.value)}
              placeholder="e.g. Uploaded clearer scan of witness signature and Commissioner stamp"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Add Updated Photos or Documents (JPG, PNG, WEBP, PDF, DOC, DOCX · max 10 MB)
            </label>
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,.pdf,.doc,.docx"
              onChange={(e) => void handleResubmitFileUpload(e)}
              className="text-xs text-slate-600"
            />
            {newAttachments.length > 0 && (
              <p className="text-xs text-[#006B3F] mt-1">
                {newAttachments.length} new file(s) staged for resubmission.
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setResubmitOpen(false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isProcessing}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0C2340] rounded-md disabled:opacity-60"
            >
              {isProcessing ? 'Resubmitting...' : 'Resubmit Verification'}
            </button>
          </div>
        </form>
      )}

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Submitted Details & Attachments */}
        <div className="lg:col-span-8 space-y-6">
          {/* Structured Vehicle & Submission Information */}
          <section className="bg-white border border-slate-200 rounded-md p-6 space-y-5">
            <h2 className="text-base font-semibold text-slate-900 pb-3 border-b border-slate-200">
              Submitted & Vehicle Information
            </h2>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Request Category</dt>
                <dd className="font-medium text-slate-900 mt-0.5">{request.category}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Transaction Reference</dt>
                <dd className="font-mono font-medium text-slate-900 mt-0.5">
                  {request.transactionReference || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Vehicle Registration Number</dt>
                <dd className="font-mono font-semibold text-[#0C2340] mt-0.5">
                  {request.vehicleRegistrationNumber || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Chassis / VIN Number</dt>
                <dd className="font-mono font-medium text-slate-900 mt-0.5">
                  {request.chassisNumber || '—'}
                </dd>
              </div>

              {request.customsDeclarationRef && (
                <div>
                  <dt className="text-xs text-slate-500">ICUMS Customs Reference</dt>
                  <dd className="font-mono text-slate-900 mt-0.5">
                    {request.customsDeclarationRef}
                  </dd>
                </div>
              )}
              {request.engineNumber && (
                <div>
                  <dt className="text-xs text-slate-500">Engine Number</dt>
                  <dd className="font-mono text-slate-900 mt-0.5">{request.engineNumber}</dd>
                </div>
              )}
              {request.vehicleMakeModel && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-slate-500">Vehicle Make & Model</dt>
                  <dd className="text-slate-900 mt-0.5">{request.vehicleMakeModel}</dd>
                </div>
              )}
              {request.currentOwnerName && (
                <div>
                  <dt className="text-xs text-slate-500">Current Registered Owner</dt>
                  <dd className="text-slate-900 mt-0.5">{request.currentOwnerName}</dd>
                </div>
              )}
              {request.incomingOwnerName && (
                <div>
                  <dt className="text-xs text-slate-500">Incoming Owner</dt>
                  <dd className="text-slate-900 mt-0.5">{request.incomingOwnerName}</dd>
                </div>
              )}
              {request.transferDeedRef && (
                <div>
                  <dt className="text-xs text-slate-500">Transfer Deed Reference</dt>
                  <dd className="font-mono text-slate-900 mt-0.5">{request.transferDeedRef}</dd>
                </div>
              )}
              {request.inspectionBay && (
                <div>
                  <dt className="text-xs text-slate-500">Inspection Bay</dt>
                  <dd className="text-slate-900 mt-0.5">{request.inspectionBay}</dd>
                </div>
              )}
              {request.odometerKm && (
                <div>
                  <dt className="text-xs text-slate-500">Odometer Reading</dt>
                  <dd className="font-mono text-slate-900 mt-0.5">{request.odometerKm}</dd>
                </div>
              )}
              {request.brakeEmissionsResult && (
                <div>
                  <dt className="text-xs text-slate-500">Brake & Emissions Test</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">
                    {request.brakeEmissionsResult}
                  </dd>
                </div>
              )}
              {request.otherSubjectTitle && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-slate-500">Subject / Document Type</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">
                    {request.otherSubjectTitle}
                  </dd>
                </div>
              )}
            </dl>

            <div className="pt-4 border-t border-slate-200">
              <h3 className="text-xs font-semibold text-slate-500 mb-1.5">
                Request Description & Verification Instructions
              </h3>
              <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                {request.description}
              </p>
            </div>
          </section>

          {/* Attached Photographs & Documents */}
          <section className="bg-white border border-slate-200 rounded-md p-6 space-y-5">
            <h2 className="text-base font-semibold text-slate-900 pb-3 border-b border-slate-200">
              Attached Photographs & Documents ({request.attachments.length})
            </h2>

            {request.attachments.length === 0 ? (
              <p className="text-sm text-slate-500">
                No photographs or supporting documents were attached to this request.
              </p>
            ) : (
              <div className="space-y-5">
                {photos.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold text-slate-600 mb-3 flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Photographs ({photos.length})</span>
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {photos.map((photo) => (
                        <button
                          key={photo.id}
                          type="button"
                          onClick={() => void handleOpenPhoto(photo)}
                          className="text-left border border-slate-200 rounded-md overflow-hidden hover:border-[#0C2340] transition-colors bg-slate-50"
                        >
                          {photo.previewUrl ? (
                            <img
                              src={photo.previewUrl}
                              alt={photo.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-44 object-cover"
                            />
                          ) : (
                            <div className="w-full h-44 bg-slate-100 flex items-center justify-center text-xs text-slate-500">
                              Click to open signed preview
                            </div>
                          )}
                          <div className="p-3 bg-white border-t border-slate-200">
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {photo.name}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {photo.sizeLabel} · Uploaded by {photo.uploadedBy}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {documents.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold text-slate-600 mb-3 flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>PDF & Document Attachments ({documents.length})</span>
                    </h3>
                    <ul className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                      {documents.map((doc) => (
                        <li
                          key={doc.id}
                          className="px-4 py-3 flex items-center justify-between gap-4 bg-white hover:bg-slate-50"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <FileText
                              className="w-4 h-4 text-[#0C2340] shrink-0"
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 truncate">
                                {doc.name}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {doc.sizeLabel} · Uploaded by {doc.uploadedBy} ·{' '}
                                {formatDateTime(doc.uploadedAt)}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleOpenDoc(doc)}
                            className="px-3 py-1.5 text-xs font-medium text-[#0C2340] border border-slate-300 rounded hover:bg-slate-100 whitespace-nowrap shrink-0"
                          >
                            Inspect File
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Right: Ownership & Immutable Revision History */}
        <div className="lg:col-span-4 space-y-6">
          <section className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 pb-2.5 border-b border-slate-200">
              Workflow Ownership
            </h2>
            <dl className="space-y-3 text-xs">
              <div>
                <dt className="text-slate-500">Requester</dt>
                <dd className="font-semibold text-slate-900 mt-0.5">
                  {request.requesterName}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Assigned Verifier</dt>
                <dd className="font-semibold text-slate-900 mt-0.5">
                  {request.assignedVerifierName}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Submitted Date & Time</dt>
                <dd className="text-slate-900 mt-0.5 tabular-nums">
                  {formatDateTime(request.submittedAt)}
                </dd>
              </div>
              {request.decidedAt && (
                <div>
                  <dt className="text-slate-500">Latest Decision Time</dt>
                  <dd className="text-slate-900 mt-0.5 tabular-nums">
                    {formatDateTime(request.decidedAt)}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-slate-500">Your Role on This Request</dt>
                <dd className="font-semibold text-[#0C2340] mt-0.5">{effectiveRole}</dd>
              </div>
            </dl>
            <div className="pt-3 border-t border-slate-200 text-[11px] text-slate-500">
              Phone conversations are advisory only. Official decisions must be recorded above.
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
            <div className="pb-2.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Revisions & Decision History
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  All previous submissions, decisions, and reassignments are preserved.
                </p>
              </div>
              <span className="text-[11px] font-mono font-semibold text-[#0C2340] tabular-nums">
                Rev {request.currentRevision}
              </span>
            </div>

            <ol className="space-y-4">
              {request.revisions.map((rev) => {
                const isSnapshotOpen = Boolean(expandedRevisionIds[rev.id]);
                return (
                  <li
                    key={rev.id}
                    className="pb-4 border-b border-slate-100 last:border-b-0 last:pb-0 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900">
                        v{rev.version} · {rev.action}
                      </span>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {formatDateTime(rev.timestamp)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700">{rev.comments}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span>
                        By {rev.actorName} · Status: {rev.statusAfter}
                      </span>
                      {rev.snapshot && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedRevisionIds((prev) => ({
                              ...prev,
                              [rev.id]: !prev[rev.id],
                            }))
                          }
                          className="inline-flex items-center gap-1 font-semibold text-[#0C2340] hover:underline"
                        >
                          {isSnapshotOpen ? (
                            <ChevronDown className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="w-3 h-3" aria-hidden="true" />
                          )}
                          <span>{isSnapshotOpen ? 'Hide Snapshot' : 'View Snapshot'}</span>
                        </button>
                      )}
                    </div>

                    {isSnapshotOpen && rev.snapshot && (
                      <div className="mt-2 p-3 bg-slate-50 border border-slate-200 rounded text-[11px] space-y-1.5">
                        <div className="grid grid-cols-1 gap-1">
                          <div>
                            <span className="text-slate-500">Vehicle Reg:</span>{' '}
                            <span className="font-mono font-medium text-slate-900">
                              {rev.snapshot.vehicleRegistrationNumber || '—'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">Chassis / VIN:</span>{' '}
                            <span className="font-mono font-medium text-slate-900">
                              {rev.snapshot.chassisNumber || '—'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">Transaction Ref:</span>{' '}
                            <span className="font-mono font-medium text-slate-900">
                              {rev.snapshot.transactionReference || '—'}
                            </span>
                          </div>
                          {rev.snapshot.engineNumber && (
                            <div>
                              <span className="text-slate-500">Engine No:</span>{' '}
                              <span className="font-mono font-medium text-slate-900">
                                {rev.snapshot.engineNumber}
                              </span>
                            </div>
                          )}
                        </div>
                        <div className="pt-1 border-t border-slate-200 text-slate-700">
                          {rev.snapshot.description}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      </div>

      {/* Confirm Approval Modal */}
      {confirmModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden">
            <div className="px-5 py-4 bg-[#0C2340] text-white flex items-center justify-between">
              <h3 className="text-sm font-semibold">Confirm Verification Approval</h3>
              <button
                type="button"
                onClick={() => setConfirmModalOpen(false)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-700 leading-relaxed">
                You are about to formally approve{' '}
                <strong className="font-mono">{request.referenceNumber}</strong> (
                {request.category}). This decision will be permanently recorded in the audit log.
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Verification Decision Note (Optional)
                </label>
                <textarea
                  rows={3}
                  value={approvalComment}
                  onChange={(e) => setApprovalComment(e.target.value)}
                  placeholder="e.g. Chassis stamp, ICUMS receipt, and bay inspection report verified."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#006B3F]"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => void handleConfirmApproval()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#006B3F] rounded-md hover:bg-[#005532] disabled:opacity-60"
                >
                  {isProcessing ? 'Recording...' : 'Confirm & Record Approval'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Photo Lightbox Modal */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4"
          onClick={() => {
            setPreviewPhoto(null);
            setResolvedPreviewUrl(null);
          }}
        >
          <div
            className="max-w-3xl w-full bg-white rounded-lg overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900">
                {previewPhoto.name} ({previewPhoto.sizeLabel})
              </span>
              <button
                type="button"
                onClick={() => {
                  setPreviewPhoto(null);
                  setResolvedPreviewUrl(null);
                }}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {previewLoading ? (
              <div className="p-12 text-center text-xs text-slate-600">
                Generating time-limited signed URL...
              </div>
            ) : resolvedPreviewUrl ? (
              <img
                src={resolvedPreviewUrl}
                alt={previewPhoto.name}
                referrerPolicy="no-referrer"
                className="w-full max-h-[75vh] object-contain bg-slate-950"
              />
            ) : (
              <div className="p-12 text-center text-xs text-slate-500">
                Photo preview unavailable in current mode.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Document Info Modal */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => {
            setPreviewDoc(null);
            setResolvedPreviewUrl(null);
          }}
        >
          <div
            className="max-w-md w-full bg-white rounded-lg border border-slate-200 p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Document Attachment Details
              </h3>
              <button
                type="button"
                onClick={() => {
                  setPreviewDoc(null);
                  setResolvedPreviewUrl(null);
                }}
                className="text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-md space-y-2 text-xs">
              <p className="font-semibold text-slate-900">{previewDoc.name}</p>
              <p className="text-slate-600">Type: {previewDoc.mimeType}</p>
              <p className="text-slate-600">Size: {previewDoc.sizeLabel}</p>
              <p className="text-slate-600">Uploaded by: {previewDoc.uploadedBy}</p>
              {previewLoading ? (
                <p className="text-slate-600 pt-2 border-t border-slate-200">
                  Generating 5-minute signed download URL...
                </p>
              ) : resolvedPreviewUrl ? (
                <div className="pt-2 border-t border-slate-200 space-y-1.5">
                  <a
                    href={resolvedPreviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    download={previewDoc.name}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0C2340] text-white rounded hover:bg-[#143661]"
                  >
                    {previewDoc.storagePath
                      ? 'Open via Signed URL (5m)'
                      : 'Download Uploaded File'}
                  </a>
                </div>
              ) : (
                <p className="text-slate-500 pt-2 border-t border-slate-200">
                  Demo record: Sample attachment metadata only. Newly uploaded documents from your
                  device or private Supabase Storage files can be accessed directly.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
