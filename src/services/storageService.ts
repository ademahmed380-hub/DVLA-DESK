import { SUPABASE_CONFIGURED, getSupabaseClient } from '../lib/supabaseClient';
import type { VerificationAttachment } from '../types';

export const DVLA_ATTACHMENTS_BUCKET = 'dvla-attachments';
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const;

export const ALLOWED_MIME_TYPES = [
  ...ALLOWED_IMAGE_MIME_TYPES,
  ...ALLOWED_DOCUMENT_MIME_TYPES,
] as const;

const EXTENSION_TO_MIME: Record<string, (typeof ALLOWED_MIME_TYPES)[number]> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

const BLOCKED_EXTENSIONS = new Set([
  'svg',
  'html',
  'htm',
  'js',
  'mjs',
  'cjs',
  'exe',
  'bat',
  'sh',
  'php',
  'py',
]);

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function validateAttachmentFile(
  file: Pick<File, 'name' | 'type' | 'size'>,
  expectedKind?: 'photo' | 'document'
):
  | {
      ok: true;
      attachmentType: 'photo' | 'document';
      resolvedMimeType: string;
    }
  | { ok: false; error: string } {
  const cleanName = file.name.trim();
  if (!cleanName) {
    return { ok: false, error: 'Attachment file name cannot be empty.' };
  }

  const ext = cleanName.split('.').pop()?.toLowerCase() ?? '';
  if (BLOCKED_EXTENSIONS.has(ext) || file.type === 'image/svg+xml' || file.type === 'text/html') {
    return {
      ok: false,
      error: `Blocked file "${cleanName}": executable, script, SVG, and HTML uploads are prohibited.`,
    };
  }

  if (file.size <= 0) {
    return { ok: false, error: `File "${cleanName}" is empty (0 bytes).` };
  }

  if (file.size > MAX_ATTACHMENT_BYTES) {
    return {
      ok: false,
      error: `File "${cleanName}" (${formatFileSize(file.size)}) exceeds the 10 MB maximum upload limit.`,
    };
  }

  const rawMime = file.type.trim().toLowerCase();
  const mappedFromExt = EXTENSION_TO_MIME[ext];
  const resolvedMimeType =
    rawMime && (ALLOWED_MIME_TYPES as readonly string[]).includes(rawMime)
      ? rawMime
      : !rawMime && mappedFromExt
        ? mappedFromExt
        : '';

  if (!resolvedMimeType) {
    return {
      ok: false,
      error: `Unsupported file type for "${cleanName}". Allowed formats: JPG, PNG, WEBP, PDF, DOC, and DOCX.`,
    };
  }

  const attachmentType: 'photo' | 'document' = (
    ALLOWED_IMAGE_MIME_TYPES as readonly string[]
  ).includes(resolvedMimeType)
    ? 'photo'
    : 'document';

  if (expectedKind && attachmentType !== expectedKind) {
    return {
      ok: false,
      error:
        expectedKind === 'photo'
          ? `File "${cleanName}" is not a supported image (JPG, PNG, WEBP).`
          : `File "${cleanName}" is not a supported document (PDF, DOC, DOCX).`,
    };
  }

  return { ok: true, attachmentType, resolvedMimeType };
}

export function buildSafeStoragePath(requestId: string, originalName: string): string {
  const safeReqId = requestId.replace(/[^a-zA-Z0-9-]/g, '');
  const baseName = originalName
    .split(/[/\\]/)
    .pop()
    ?.replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/\.{2,}/g, '.') ?? 'attachment';
  const uniquePrefix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `${safeReqId}/${uniquePrefix}-${baseName}`;
}

export function fileToDataUrl(file: File): Promise<string | undefined> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : undefined);
    };
    reader.onerror = () => resolve(undefined);
    reader.readAsDataURL(file);
  });
}

export async function getSignedAttachmentUrl(
  storagePath: string,
  expiresInSeconds = 300
): Promise<{ ok: true; signedUrl: string } | { ok: false; error: string }> {
  if (!SUPABASE_CONFIGURED) {
    return {
      ok: false,
      error: 'Signed Supabase Storage URLs require a live Supabase connection.',
    };
  }
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, error: 'Supabase client is not initialized.' };
  }

  const { data, error } = await client.storage
    .from(DVLA_ATTACHMENTS_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    return {
      ok: false,
      error: error?.message ?? 'Unable to generate time-limited signed URL for attachment.',
    };
  }

  return { ok: true, signedUrl: data.signedUrl };
}

export async function getSignedAttachmentUrls(
  storagePaths: string[],
  expiresInSeconds = 300
): Promise<{ ok: true; signedUrls: Map<string, string> } | { ok: false; error: string }> {
  if (storagePaths.length === 0) {
    return { ok: true, signedUrls: new Map() };
  }

  if (!SUPABASE_CONFIGURED) {
    return {
      ok: false,
      error: 'Signed Supabase Storage URLs require a live Supabase connection.',
    };
  }

  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, error: 'Supabase client is not initialized.' };
  }

  const { data, error } = await client.storage
    .from(DVLA_ATTACHMENTS_BUCKET)
    .createSignedUrls([...new Set(storagePaths)], expiresInSeconds);

  if (error) {
    return { ok: false, error: error.message };
  }

  const signedUrls = new Map<string, string>();
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) {
      signedUrls.set(item.path, item.signedUrl);
    }
  }

  return { ok: true, signedUrls };
}

export async function uploadAttachmentsToSupabase(params: {
  requestId: string;
  revisionId?: string;
  uploadedById: string;
  uploadedByName: string;
  files: File[];
}): Promise<
  | { ok: true; attachments: VerificationAttachment[] }
  | { ok: false; error: string; attachments: VerificationAttachment[] }
> {
  const { requestId, revisionId, uploadedById, uploadedByName, files } = params;
  if (files.length === 0) {
    return { ok: true, attachments: [] };
  }

  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      error: 'Supabase Storage upload attempted without configured client.',
      attachments: [],
    };
  }

  const uploaded: VerificationAttachment[] = [];

  for (const file of files) {
    const validation = validateAttachmentFile(file);
    if (!validation.ok) {
      return { ok: false, error: validation.error, attachments: uploaded };
    }

    const storagePath = buildSafeStoragePath(requestId, file.name);
    const { error: uploadError } = await client.storage
      .from(DVLA_ATTACHMENTS_BUCKET)
      .upload(storagePath, file, {
        contentType: validation.resolvedMimeType,
        upsert: false,
      });

    if (uploadError) {
      return {
        ok: false,
        error: `Storage upload failed for "${file.name}": ${uploadError.message}`,
        attachments: uploaded,
      };
    }

    const { data: insertedRow, error: dbError } = await client
      .from('attachments')
      .insert({
        request_id: requestId,
        revision_id: revisionId ?? null,
        uploaded_by: uploadedById,
        storage_path: storagePath,
        file_name: file.name,
        file_type: validation.resolvedMimeType,
        attachment_type: validation.attachmentType,
        size_bytes: file.size,
      })
      .select('*')
      .single();

    if (dbError || !insertedRow) {
      // Clean up orphaned object if metadata insert fails
      await client.storage.from(DVLA_ATTACHMENTS_BUCKET).remove([storagePath]);
      return {
        ok: false,
        error: `Attachment metadata record failed for "${file.name}": ${dbError?.message ?? 'Unknown error'}`,
        attachments: uploaded,
      };
    }

    let signedPreview: string | undefined;
    if (validation.attachmentType === 'photo') {
      const signedRes = await getSignedAttachmentUrl(storagePath, 300);
      if (signedRes.ok) {
        signedPreview = signedRes.signedUrl;
      }
    }

    uploaded.push({
      id: String(insertedRow.id),
      requestId,
      revisionId,
      name: String(insertedRow.file_name),
      type: validation.attachmentType,
      mimeType: validation.resolvedMimeType,
      sizeLabel: formatFileSize(Number(insertedRow.size_bytes ?? file.size)),
      sizeBytes: Number(insertedRow.size_bytes ?? file.size),
      storageBucket: DVLA_ATTACHMENTS_BUCKET,
      storagePath,
      previewUrl: signedPreview,
      uploadedAt: String(insertedRow.created_at ?? new Date().toISOString()),
      uploadedById,
      uploadedBy: uploadedByName,
    });
  }

  return { ok: true, attachments: uploaded };
}
