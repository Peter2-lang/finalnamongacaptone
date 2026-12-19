import { supabase } from '../lib/supabase.ts';
import { requestJson } from './http.ts';
import { messageFileProblem, messageFileType, type MessageFile } from '../utils/messageFiles.ts';

/** Uploads a file to send with a message (private storage, sender's own folder). */
export async function uploadMessageFileDirect(file: File): Promise<MessageFile> {
  if (!supabase) throw new Error('File storage is not configured.');
  const problem = messageFileProblem(file);
  if (problem) throw new Error(problem);
  const mimeType = messageFileType(file.name)!;
  const ticket = await requestJson<{ bucket: string; filePath: string; token: string }>('/api/storage/upload-url', {
    method: 'POST', body: JSON.stringify({ target: 'message-file', fileName: file.name, mimeType, size: file.size }),
  });
  const result = await supabase.storage.from(ticket.bucket).uploadToSignedUrl(ticket.filePath, ticket.token, file, { contentType: mimeType });
  if (result.error) throw new Error(`Unable to upload "${file.name}": ${result.error.message}`);
  return { id: `f${Math.random().toString(36).slice(2, 10)}`, name: file.name, mimeType, size: file.size, path: ticket.filePath };
}

export async function uploadImageDirect(file: File, target: 'certificate' | 'landing' | 'media'): Promise<string> {
  if (!supabase) throw new Error('Supabase Storage is not configured.');
  if (!file.size || file.size > 15 * 1024 * 1024) throw new Error('Choose an image no larger than 15 MB.');
  const ticket = await requestJson<{ bucket: string; filePath: string; token: string }>('/api/storage/upload-url', {
    method: 'POST', body: JSON.stringify({ target, fileName: file.name, mimeType: file.type }),
  });
  const result = await supabase.storage.from(ticket.bucket).uploadToSignedUrl(ticket.filePath, ticket.token, file, { contentType: file.type });
  if (result.error) throw new Error(`Unable to upload image: ${result.error.message}`);
  return ticket.filePath;
}

export async function uploadLegalDocumentDirect(file: File, documentId: string): Promise<string> {
  if (!supabase) throw new Error('Supabase Storage is not configured.');
  if (!file.size || file.size > 25 * 1024 * 1024) {
    throw new Error('Legal documents must be non-empty and no larger than 25 MB.');
  }
  const extension = file.name.split('.').pop()?.toLowerCase() || '';
  const accepted: Record<string, string[]> = {
    'application/pdf': ['pdf'],
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['docx'],
    'image/jpeg': ['jpg', 'jpeg'],
    'image/png': ['png'], 'image/webp': ['webp'], 'image/tiff': ['tif', 'tiff'], 'text/plain': ['txt'], 'text/csv': ['csv'], 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['xlsx'],
  };
  const mimeType = Object.keys(accepted).find(type => accepted[type].includes(extension)) || file.type;
  if (!accepted[mimeType]?.includes(extension)) {
    throw new Error('Choose a supported legal document with a matching file extension.');
  }
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const matches = mimeType === 'image/webp' ? String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
    : mimeType === 'image/tiff' ? (bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 42) || (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[3] === 42)
    : mimeType.startsWith('text/') ? !bytes.includes(0)
    : mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ? bytes[0] === 0x50 && bytes[1] === 0x4b
    : mimeType === 'application/pdf'
    ? String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-'
    : mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      ? bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04
      : mimeType === 'image/jpeg'
        ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
        : bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (!matches) throw new Error('The legal document contents do not match the declared file type.');

  const ticket = await requestJson<{ bucket: string; filePath: string; token: string }>('/api/storage/upload-url', {
    method: 'POST',
    body: JSON.stringify({ target: 'legal-document', documentId, fileName: file.name, mimeType }),
  });
  const result = await supabase.storage.from(ticket.bucket).uploadToSignedUrl(ticket.filePath, ticket.token, file, {
    contentType: mimeType,
  });
  if (result.error) throw new Error(`Unable to upload legal document: ${result.error.message}`);
  return ticket.filePath;
}

export async function uploadCertificateTemplateSourceDirect(file: File): Promise<{
  filePath: string;
  fileUrl: string;
  fileSize: number;
}> {
  if (!supabase) throw new Error('Supabase Storage is not configured.');
  if (!file.size || file.size > 5 * 1024 * 1024) {
    throw new Error('Certificate source files must be non-empty and no larger than 5 MB.');
  }
  const accepted: Record<string, string[]> = {
    'application/pdf': ['pdf'],
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['docx'],
    'image/jpeg': ['jpg', 'jpeg'],
    'image/png': ['png'],
  };
  const extension = file.name.split('.').pop()?.toLowerCase() || '';
  if (!accepted[file.type]?.includes(extension)) {
    throw new Error('Choose a PDF, DOCX, JPEG, or PNG certificate with a matching file extension.');
  }
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const matches = file.type === 'application/pdf'
    ? String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-'
    : file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      ? bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04
      : file.type === 'image/jpeg'
        ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
        : bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (!matches) throw new Error('The certificate contents do not match the declared file type.');

  const ticket = await requestJson<{ bucket: string; filePath: string; token: string }>('/api/storage/upload-url', {
    method: 'POST',
    body: JSON.stringify({ target: 'certificate-template', fileName: file.name, mimeType: file.type }),
  });
  const uploaded = await supabase.storage.from(ticket.bucket).uploadToSignedUrl(ticket.filePath, ticket.token, file, {
    contentType: file.type,
  });
  if (uploaded.error) throw new Error(`Unable to upload the certificate source: ${uploaded.error.message}`);
  return requestJson<{ filePath: string; fileUrl: string; fileSize: number }>('/api/certificate-template-sources/complete', {
    method: 'POST',
    body: JSON.stringify({ filePath: ticket.filePath, fileName: file.name, mimeType: file.type }),
  });
}
