import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  FileText,
  ImagePlus,
  Paperclip,
  Save,
  Send,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { isVerifierRole } from '../services/permissions';
import {
  fileToDataUrl,
  formatFileSize,
  validateAttachmentFile,
} from '../services/storageService';
import { validateVerificationInput } from '../services/verificationService';
import type { RequestCategory, VerificationAttachment } from '../types';

const CATEGORIES: RequestCategory[] = [
  'Vehicle Registration',
  'Ownership Transfer',
  'Roadworthy',
  'Other',
];

export const CreateRequestPage: React.FC = () => {
  const {
    currentUser,
    staff,
    requests,
    supabaseConfigured,
    generateNextReferenceNumber,
    saveOrSubmitRequest,
  } = useApp();

  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const draftId = searchParams.get('draft');
  const existingDraft = useMemo(
    () => (draftId ? requests.find((r) => r.id === draftId && r.status === 'Draft') : undefined),
    [draftId, requests]
  );

  const referenceNumber = useMemo(
    () =>
      existingDraft?.referenceNumber ??
      (supabaseConfigured ? 'Assigned on Submit' : generateNextReferenceNumber()),
    [existingDraft, supabaseConfigured, generateNextReferenceNumber]
  );

  const [category, setCategory] = useState<RequestCategory>(
    existingDraft?.category ?? 'Vehicle Registration'
  );
  const [vehicleRegistrationNumber, setVehicleRegistrationNumber] = useState(
    existingDraft?.vehicleRegistrationNumber ?? ''
  );
  const [chassisNumber, setChassisNumber] = useState(existingDraft?.chassisNumber ?? '');
  const [transactionReference, setTransactionReference] = useState(
    existingDraft?.transactionReference ?? ''
  );
  const [description, setDescription] = useState(existingDraft?.description ?? '');

  // Conditional fields
  const [engineNumber, setEngineNumber] = useState(existingDraft?.engineNumber ?? '');
  const [vehicleMakeModel, setVehicleMakeModel] = useState(
    existingDraft?.vehicleMakeModel ?? ''
  );
  const [customsDeclarationRef, setCustomsDeclarationRef] = useState(
    existingDraft?.customsDeclarationRef ?? ''
  );
  const [currentOwnerName, setCurrentOwnerName] = useState(
    existingDraft?.currentOwnerName ?? ''
  );
  const [incomingOwnerName, setIncomingOwnerName] = useState(
    existingDraft?.incomingOwnerName ?? ''
  );
  const [transferDeedRef, setTransferDeedRef] = useState(
    existingDraft?.transferDeedRef ?? ''
  );
  const [inspectionBay, setInspectionBay] = useState(
    existingDraft?.inspectionBay ?? 'Testing Bay 1 (Dome Ultra)'
  );
  const [odometerKm, setOdometerKm] = useState(existingDraft?.odometerKm ?? '');
  const [brakeEmissionsResult, setBrakeEmissionsResult] = useState<
    'Pass' | 'Conditional' | ''
  >(existingDraft?.brakeEmissionsResult ?? 'Pass');
  const [otherSubjectTitle, setOtherSubjectTitle] = useState(
    existingDraft?.otherSubjectTitle ?? ''
  );

  const eligibleVerifiers = useMemo(
    () =>
      staff.filter(
        (s) => s.accountStatus === 'Active' && s.id !== currentUser?.id
      ),
    [staff, currentUser]
  );

  const [assignedVerifierId, setAssignedVerifierId] = useState(
    existingDraft?.assignedVerifierId ||
      eligibleVerifiers.find((s) => isVerifierRole(s))?.id ||
      eligibleVerifiers[0]?.id ||
      ''
  );

  const [attachments, setAttachments] = useState<VerificationAttachment[]>(
    existingDraft?.attachments ?? []
  );
  const stagedFilesRef = useRef<Map<string, File>>(new Map());

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Restore all core and conditional fields when resuming a saved draft
  useEffect(() => {
    if (existingDraft) {
      setCategory(existingDraft.category);
      setVehicleRegistrationNumber(existingDraft.vehicleRegistrationNumber);
      setChassisNumber(existingDraft.chassisNumber);
      setTransactionReference(existingDraft.transactionReference);
      setDescription(existingDraft.description);
      setEngineNumber(existingDraft.engineNumber ?? '');
      setVehicleMakeModel(existingDraft.vehicleMakeModel ?? '');
      setCustomsDeclarationRef(existingDraft.customsDeclarationRef ?? '');
      setCurrentOwnerName(existingDraft.currentOwnerName ?? '');
      setIncomingOwnerName(existingDraft.incomingOwnerName ?? '');
      setTransferDeedRef(existingDraft.transferDeedRef ?? '');
      setInspectionBay(existingDraft.inspectionBay ?? 'Testing Bay 1 (Dome Ultra)');
      setOdometerKm(existingDraft.odometerKm ?? '');
      setBrakeEmissionsResult(existingDraft.brakeEmissionsResult ?? 'Pass');
      setOtherSubjectTitle(existingDraft.otherSubjectTitle ?? '');
      setAssignedVerifierId(existingDraft.assignedVerifierId);
      setAttachments(existingDraft.attachments);
    }
  }, [existingDraft]);

  const handleFilesSelected = async (
    files: FileList | null,
    expectedKind: 'photo' | 'document'
  ) => {
    if (!files || files.length === 0) return;
    setUploadError(null);

    for (const file of Array.from(files)) {
      const check = validateAttachmentFile(file, expectedKind);
      if (!check.ok) {
        setUploadError(check.error);
        continue;
      }

      const previewUrl =
        expectedKind === 'photo' || !supabaseConfigured
          ? await fileToDataUrl(file)
          : undefined;

      const attId = `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      stagedFilesRef.current.set(attId, file);

      setAttachments((prev) => [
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
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    void handleFilesSelected(e.target.files, 'photo');
    e.target.value = '';
  };

  const handleDocumentUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    void handleFilesSelected(e.target.files, 'document');
    e.target.value = '';
  };

  const removeAttachment = (id: string) => {
    stagedFilesRef.current.delete(id);
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  const handleSave = async (asDraft: boolean) => {
    setSubmitError(null);
    if (!asDraft) {
      const validationErrors = validateVerificationInput({
        category,
        vehicleRegistrationNumber,
        chassisNumber,
        transactionReference,
        description,
        assignedVerifierId,
        customsDeclarationRef,
        currentOwnerName,
        incomingOwnerName,
        otherSubjectTitle,
      });
      setErrors(validationErrors);
      if (Object.keys(validationErrors).length > 0) {
        return;
      }
    } else if (!assignedVerifierId) {
      setErrors({ assignedVerifierId: 'Select an assigned verifier even when saving a draft.' });
      return;
    }

    const stagedFiles = attachments
      .map((a) => stagedFilesRef.current.get(a.id))
      .filter((f): f is File => Boolean(f));

    setIsSubmitting(true);
    try {
      const res = await saveOrSubmitRequest(
        {
          id: existingDraft?.id,
          category,
          vehicleRegistrationNumber: vehicleRegistrationNumber.trim(),
          chassisNumber: chassisNumber.trim(),
          transactionReference: transactionReference.trim(),
          description: description.trim(),
          engineNumber: category === 'Vehicle Registration' ? engineNumber.trim() : undefined,
          vehicleMakeModel:
            category === 'Vehicle Registration' ? vehicleMakeModel.trim() : undefined,
          customsDeclarationRef:
            category === 'Vehicle Registration' ? customsDeclarationRef.trim() : undefined,
          currentOwnerName:
            category === 'Ownership Transfer' ? currentOwnerName.trim() : undefined,
          incomingOwnerName:
            category === 'Ownership Transfer' ? incomingOwnerName.trim() : undefined,
          transferDeedRef:
            category === 'Ownership Transfer' ? transferDeedRef.trim() : undefined,
          inspectionBay: category === 'Roadworthy' ? inspectionBay.trim() : undefined,
          odometerKm: category === 'Roadworthy' ? odometerKm.trim() : undefined,
          brakeEmissionsResult: category === 'Roadworthy' ? brakeEmissionsResult : undefined,
          otherSubjectTitle: category === 'Other' ? otherSubjectTitle.trim() : undefined,
          assignedVerifierId,
          attachments,
          asDraft,
        },
        { stagedFiles }
      );

      if (!res.ok) {
        setSubmitError(res.error ?? 'Unable to save verification request.');
        return;
      }

      if (asDraft) {
        navigate('/');
      } else {
        navigate(`/requests/${res.requestId}`);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const photoAttachments = attachments.filter((a) => a.type === 'photo');
  const documentAttachments = attachments.filter((a) => a.type === 'document');

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Breadcrumb & Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#0C2340] mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Dashboard</span>
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">
            {existingDraft
              ? `Resume Draft Verification (${referenceNumber})`
              : 'Create Verification Request'}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Dome Ultra DVLA Centre · Formal verification handoff record (
            {supabaseConfigured ? 'Supabase PostgreSQL & Private Storage' : 'Local prototype storage'})
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-md px-4 py-2.5 shrink-0">
          <span className="text-[11px] font-medium text-slate-500 block">
            Auto-Generated Reference
          </span>
          <span className="text-sm font-mono font-bold text-[#0C2340] tabular-nums">
            {referenceNumber}
          </span>
        </div>
      </div>

      {submitError && (
        <div
          className="p-4 bg-red-50 border border-red-200 rounded-md flex items-start gap-2.5 text-xs text-[#CE1126]"
          role="alert"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{submitError}</span>
        </div>
      )}

      {Object.keys(errors).length > 0 && (
        <div
          className="p-4 bg-red-50 border border-red-200 rounded-md flex items-start gap-2.5 text-xs text-[#CE1126]"
          role="alert"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold">Please complete all required fields before submitting:</p>
            <ul className="list-disc list-inside mt-1 space-y-0.5">
              {Object.values(errors).map((msg, idx) => (
                <li key={idx}>{msg}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSave(false);
        }}
        className="space-y-6"
        noValidate
      >
        {/* Section 1: Category & Routing */}
        <div className="bg-white border border-slate-200 rounded-md p-6 space-y-5">
          <h2 className="text-base font-semibold text-slate-900 pb-3 border-b border-slate-200">
            1. Transaction Type & Verifier Assignment
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label
                htmlFor="request-category"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Transaction Type / Category *
              </label>
              <select
                id="request-category"
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value as RequestCategory);
                  setErrors({});
                }}
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="assigned-verifier"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Assigned Verifier *
              </label>
              <select
                id="assigned-verifier"
                value={assignedVerifierId}
                onChange={(e) => setAssignedVerifierId(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
              >
                <option value="">Select colleague to verify...</option>
                {eligibleVerifiers.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.fullName} — {member.role} ({member.department}) [{member.presence}]
                  </option>
                ))}
              </select>
              {errors.assignedVerifierId && (
                <p className="text-xs text-[#CE1126] mt-1">{errors.assignedVerifierId}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="transaction-ref"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Transaction / Payment Reference *
              </label>
              <input
                id="transaction-ref"
                type="text"
                value={transactionReference}
                onChange={(e) => setTransactionReference(e.target.value)}
                placeholder="e.g. GRA-ICUMS-2026-88501 or DVLA-RW-2026-44120"
                className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
              />
              {errors.transactionReference && (
                <p className="text-xs text-[#CE1126] mt-1">{errors.transactionReference}</p>
              )}
            </div>

            {category === 'Other' && (
              <div>
                <label
                  htmlFor="other-subject"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Verification Subject / Document Type *
                </label>
                <input
                  id="other-subject"
                  type="text"
                  value={otherSubjectTitle}
                  onChange={(e) => setOtherSubjectTitle(e.target.value)}
                  placeholder="e.g. Duplicate Logbook / Police Extract Verification"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
                />
                {errors.otherSubjectTitle && (
                  <p className="text-xs text-[#CE1126] mt-1">{errors.otherSubjectTitle}</p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Section 2: Conditional Vehicle & Category Fields */}
        <div className="bg-white border border-slate-200 rounded-md p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              2. {category} Details
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Fields adapt dynamically based on the selected verification category.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-slate-200">
            <div>
              <label
                htmlFor="vehicle-reg"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Vehicle Registration Number{' '}
                {category === 'Ownership Transfer' || category === 'Roadworthy'
                  ? '*'
                  : '(if assigned / provisional)'}
              </label>
              <input
                id="vehicle-reg"
                type="text"
                value={vehicleRegistrationNumber}
                onChange={(e) => setVehicleRegistrationNumber(e.target.value)}
                placeholder="e.g. GR-4821-26"
                className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
              />
              {errors.vehicleRegistrationNumber && (
                <p className="text-xs text-[#CE1126] mt-1">
                  {errors.vehicleRegistrationNumber}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="chassis-number"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Chassis / VIN Number {category !== 'Other' ? '*' : '(optional)'}
              </label>
              <input
                id="chassis-number"
                type="text"
                value={chassisNumber}
                onChange={(e) => setChassisNumber(e.target.value.toUpperCase())}
                placeholder="e.g. JTDBR32E400819244"
                className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
              />
              {errors.chassisNumber && (
                <p className="text-xs text-[#CE1126] mt-1">{errors.chassisNumber}</p>
              )}
            </div>

            {category === 'Vehicle Registration' && (
              <>
                <div>
                  <label
                    htmlFor="customs-ref"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    ICUMS Customs Declaration Reference *
                  </label>
                  <input
                    id="customs-ref"
                    type="text"
                    value={customsDeclarationRef}
                    onChange={(e) => setCustomsDeclarationRef(e.target.value)}
                    placeholder="e.g. C-2026-TM-09234"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
                  />
                  {errors.customsDeclarationRef && (
                    <p className="text-xs text-[#CE1126] mt-1">
                      {errors.customsDeclarationRef}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="engine-number"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Engine Number
                  </label>
                  <input
                    id="engine-number"
                    type="text"
                    value={engineNumber}
                    onChange={(e) => setEngineNumber(e.target.value)}
                    placeholder="e.g. 1NZ-FE-449102"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
                  />
                </div>

                <div className="md:col-span-2">
                  <label
                    htmlFor="make-model"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Vehicle Make, Model & Colour
                  </label>
                  <input
                    id="make-model"
                    type="text"
                    value={vehicleMakeModel}
                    onChange={(e) => setVehicleMakeModel(e.target.value)}
                    placeholder="e.g. 2021 Toyota Corolla Sedan (Silver)"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
                  />
                </div>
              </>
            )}

            {category === 'Ownership Transfer' && (
              <>
                <div>
                  <label
                    htmlFor="current-owner"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Current Registered Owner *
                  </label>
                  <input
                    id="current-owner"
                    type="text"
                    value={currentOwnerName}
                    onChange={(e) => setCurrentOwnerName(e.target.value)}
                    placeholder="Full legal name of seller"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
                  />
                  {errors.currentOwnerName && (
                    <p className="text-xs text-[#CE1126] mt-1">{errors.currentOwnerName}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="incoming-owner"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Incoming Owner Name *
                  </label>
                  <input
                    id="incoming-owner"
                    type="text"
                    value={incomingOwnerName}
                    onChange={(e) => setIncomingOwnerName(e.target.value)}
                    placeholder="Full legal name of buyer"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
                  />
                  {errors.incomingOwnerName && (
                    <p className="text-xs text-[#CE1126] mt-1">{errors.incomingOwnerName}</p>
                  )}
                </div>

                <div className="md:col-span-2">
                  <label
                    htmlFor="transfer-deed"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Transfer Deed / Statutory Declaration Reference
                  </label>
                  <input
                    id="transfer-deed"
                    type="text"
                    value={transferDeedRef}
                    onChange={(e) => setTransferDeedRef(e.target.value)}
                    placeholder="e.g. TD-ACC-2026-7731"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
                  />
                </div>
              </>
            )}

            {category === 'Roadworthy' && (
              <>
                <div>
                  <label
                    htmlFor="inspection-bay"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Inspection Bay / Testing Lane
                  </label>
                  <select
                    id="inspection-bay"
                    value={inspectionBay}
                    onChange={(e) => setInspectionBay(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
                  >
                    <option value="Testing Bay 1 (Dome Ultra)">Testing Bay 1 (Dome Ultra)</option>
                    <option value="Testing Bay 2 (Dome Ultra)">Testing Bay 2 (Dome Ultra)</option>
                    <option value="Testing Bay 3 (Dome Ultra)">Testing Bay 3 (Dome Ultra)</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="odometer-km"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Odometer Reading
                  </label>
                  <input
                    id="odometer-km"
                    type="text"
                    value={odometerKm}
                    onChange={(e) => setOdometerKm(e.target.value)}
                    placeholder="e.g. 48,320 km"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
                  />
                </div>

                <div className="md:col-span-2">
                  <label
                    htmlFor="brake-emissions"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Brake & Emissions Test Result
                  </label>
                  <select
                    id="brake-emissions"
                    value={brakeEmissionsResult}
                    onChange={(e) =>
                      setBrakeEmissionsResult(e.target.value as 'Pass' | 'Conditional')
                    }
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
                  >
                    <option value="Pass">Pass — Within Standard Thresholds</option>
                    <option value="Conditional">
                      Conditional — Retest / Verifier Confirmation Needed
                    </option>
                  </select>
                </div>
              </>
            )}
          </div>

          <div className="pt-2">
            <label
              htmlFor="request-description"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Description & Verification Instructions *
            </label>
            <textarea
              id="request-description"
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Provide specific details the assigned verifier needs to confirm (e.g., chassis stamp match, customs receipt verification, deed witness check)."
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0C2340]"
            />
            {errors.description && (
              <p className="text-xs text-[#CE1126] mt-1">{errors.description}</p>
            )}
          </div>
        </div>

        {/* Section 3: Photos & Document Attachments */}
        <div className="bg-white border border-slate-200 rounded-md p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              3. Photographs & Supporting Documents
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Attach vehicle inspection photos (JPG, PNG, WEBP) or documents (PDF, DOC, DOCX) up to
              10 MB per file.
              {supabaseConfigured
                ? ' Files are stored privately in Supabase Storage and accessed via signed URLs.'
                : ''}
            </p>
          </div>

          {uploadError && (
            <div
              className="p-3 bg-red-50 border border-red-200 rounded-md flex items-start gap-2 text-xs text-[#CE1126]"
              role="alert"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{uploadError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-slate-200">
            {/* Upload Photos */}
            <div className="border border-dashed border-slate-300 rounded-md p-4 bg-slate-50">
              <label className="flex flex-col items-center justify-center text-center cursor-pointer py-3">
                <ImagePlus className="w-6 h-6 text-[#0C2340] mb-2" aria-hidden="true" />
                <span className="text-xs font-semibold text-slate-900">
                  Upload Vehicle / Inspection Photos
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5">
                  Select JPG, PNG, or WEBP images (max 10 MB)
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={handlePhotoUpload}
                  className="sr-only"
                />
              </label>

              {photoAttachments.length > 0 && (
                <div className="mt-4 grid grid-cols-2 gap-3">
                  {photoAttachments.map((photo) => (
                    <div
                      key={photo.id}
                      className="bg-white border border-slate-200 rounded overflow-hidden"
                    >
                      {photo.previewUrl && (
                        <img
                          src={photo.previewUrl}
                          alt={photo.name}
                          className="w-full h-24 object-cover"
                        />
                      )}
                      <div className="p-2 flex items-center justify-between gap-1.5">
                        <div className="min-w-0">
                          <p className="text-[11px] font-medium text-slate-800 truncate">
                            {photo.name}
                          </p>
                          <p className="text-[10px] text-slate-500">{photo.sizeLabel}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeAttachment(photo.id)}
                          className="p-1 text-slate-400 hover:text-[#CE1126]"
                          aria-label={`Remove ${photo.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Upload PDF & Documents */}
            <div className="border border-dashed border-slate-300 rounded-md p-4 bg-slate-50">
              <label className="flex flex-col items-center justify-center text-center cursor-pointer py-3">
                <Paperclip className="w-6 h-6 text-[#0C2340] mb-2" aria-hidden="true" />
                <span className="text-xs font-semibold text-slate-900">
                  Upload PDF & Document Attachments
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5">
                  Select PDF, DOC, or DOCX files (max 10 MB)
                </span>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  multiple
                  onChange={handleDocumentUpload}
                  className="sr-only"
                />
              </label>

              {documentAttachments.length > 0 && (
                <ul className="mt-4 space-y-2">
                  {documentAttachments.map((doc) => (
                    <li
                      key={doc.id}
                      className="bg-white border border-slate-200 rounded px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-4 h-4 text-[#0C2340] shrink-0" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-800 truncate">
                            {doc.name}
                          </p>
                          <p className="text-[11px] text-slate-500">{doc.sizeLabel}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeAttachment(doc.id)}
                        className="p-1 text-slate-400 hover:text-[#CE1126] shrink-0"
                        aria-label={`Remove ${doc.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        {/* Form Actions */}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          <Link
            to="/"
            className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
          >
            Cancel
          </Link>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void handleSave(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#0C2340] bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-60 transition-colors"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>Save Draft</span>
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#0C2340] rounded-md hover:bg-[#143661] disabled:opacity-60 transition-colors"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span>{isSubmitting ? 'Submitting...' : 'Submit Request'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
