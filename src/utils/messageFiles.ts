/** Files that can be sent with a message (shared by the browser and the server). */
export interface MessageFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  /** Private storage path: message-files/<sender id>/<uuid>-<name> in the "documents" bucket. */
  path: string;
}

export const MESSAGE_FILE_MAX_BYTES = 10 * 1024 * 1024;
export const MESSAGE_FILE_MAX_COUNT = 5;

export const MESSAGE_FILE_TYPES: Record<string, string[]> = {
  'application/pdf': ['pdf'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['docx'],
  'application/msword': ['doc'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['xlsx'],
  'application/vnd.ms-excel': ['xls'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['pptx'],
  'text/csv': ['csv'],
  'text/plain': ['txt'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
};

export const MESSAGE_FILE_ACCEPT = Object.values(MESSAGE_FILE_TYPES).flat().map(extension => `.${extension}`).join(',');

const extensionOf = (name: string) => name.split('.').pop()?.toLowerCase() || '';

/** The content type for a file name, judged by its extension (browsers report some types inconsistently). */
export function messageFileType(name: string): string | null {
  const extension = extensionOf(name);
  return Object.keys(MESSAGE_FILE_TYPES).find(type => MESSAGE_FILE_TYPES[type].includes(extension)) || null;
}

/** Why a file cannot be attached, or null when it can. */
export function messageFileProblem(file: { name: string; size: number }): string | null {
  if (!messageFileType(file.name)) return `"${file.name}" is not a supported file (PDF, Word, Excel, PowerPoint, CSV, text or image).`;
  if (!file.size) return `"${file.name}" is empty.`;
  if (file.size > MESSAGE_FILE_MAX_BYTES) return `"${file.name}" is larger than 10 MB.`;
  return null;
}

export function safeMessageFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/_+/g, '_').slice(-120) || 'file';
}

export function messageFilePrefix(userId: string): string {
  return `message-files/${userId.replace(/[^a-zA-Z0-9_-]/g, '_')}/`;
}

/**
 * Keeps only well-formed attachments that the sender uploaded themselves (their own folder),
 * at most MESSAGE_FILE_MAX_COUNT, with clean metadata.
 */
export function sanitizeMessageFiles(value: unknown, senderId: string): MessageFile[] {
  if (!Array.isArray(value)) return [];
  const prefix = messageFilePrefix(senderId);
  const seen = new Set<string>();
  const files: MessageFile[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const file = item as Record<string, unknown>;
    const path = typeof file.path === 'string' ? file.path : '';
    const name = typeof file.name === 'string' ? file.name.slice(0, 200) : '';
    const size = Number(file.size);
    if (!path.startsWith(prefix) || path.includes('..') || !/^[a-zA-Z0-9/._-]+$/.test(path) || seen.has(path)) continue;
    const mimeType = messageFileType(name);
    if (!name || !mimeType || !Number.isFinite(size) || size <= 0 || size > MESSAGE_FILE_MAX_BYTES) continue;
    seen.add(path);
    files.push({ id: typeof file.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(file.id) ? file.id : `f${files.length + 1}`, name, mimeType, size, path });
    if (files.length >= MESSAGE_FILE_MAX_COUNT) break;
  }
  return files;
}

/** Attachments as stored on a message (older messages may hold anything). */
export function messageFilesOf(message: { attachments?: unknown[] }): MessageFile[] {
  return (message.attachments || []).filter((item): item is MessageFile => Boolean(item && typeof item === 'object' && typeof (item as MessageFile).path === 'string' && typeof (item as MessageFile).name === 'string'));
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
