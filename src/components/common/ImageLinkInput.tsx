import React, { useState } from 'react';
import { Link2, Loader2 } from 'lucide-react';

export interface ResolvedImageLink {
  /** The image itself when the site allows it to be downloaded; upload it like a chosen file. */
  file?: File;
  /** The checked https:// address (used as-is when the image cannot be downloaded). */
  url: string;
}

const MAX_BYTES = 8 * 1024 * 1024;

/** Checks that a link points to a displayable image and, when the site allows, downloads it. */
export async function resolveImageLink(rawUrl: string): Promise<ResolvedImageLink> {
  const url = rawUrl.trim();
  if (!/^https:\/\/[^\s"'<>]+$/i.test(url)) throw new Error('Paste a full image link that starts with https://');
  // 1. The image must actually display.
  await new Promise<void>((resolve, reject) => {
    const img = new Image();
    const timer = window.setTimeout(() => reject(new Error('The image link took too long to load.')), 15000);
    img.onload = () => { window.clearTimeout(timer); img.naturalWidth > 0 ? resolve() : reject(new Error('The link is not an image.')); };
    img.onerror = () => { window.clearTimeout(timer); reject(new Error('This link does not open an image. Copy the image address (right-click the picture → Copy image address).')); };
    img.referrerPolicy = 'no-referrer';
    img.src = url;
  });
  // 2. Prefer a stored copy: it keeps working if the other site changes, and prints into PDFs.
  try {
    const response = await fetch(url, { mode: 'cors', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) });
    const type = response.headers.get('content-type') || '';
    if (response.ok && /^image\/(png|jpe?g|webp|gif|svg\+xml)/i.test(type)) {
      const blob = await response.blob();
      if (blob.size > 0 && blob.size <= MAX_BYTES) {
        const extension = type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : type.includes('gif') ? 'gif' : type.includes('svg') ? 'svg' : 'jpg';
        const name = (url.split('/').pop() || 'logo').split(/[?#]/)[0].replace(/[^A-Za-z0-9._-]/g, '').slice(0, 60) || 'logo';
        return { url, file: new File([blob], /\.[a-z]{3,4}$/i.test(name) ? name : `${name}.${extension}`, { type: blob.type || type }) };
      }
    }
  } catch {
    // The site does not allow downloading (CORS); the link itself is used.
  }
  return { url };
}

interface ImageLinkInputProps {
  onResolved: (image: ResolvedImageLink) => void | Promise<void>;
  disabled?: boolean;
  compact?: boolean;
  label?: string;
}

/** "Image link" alternative to uploading a file: paste an https:// image address. */
export const ImageLinkInput: React.FC<ImageLinkInputProps> = ({ onResolved, disabled, compact, label = 'Or use an image link' }) => {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const apply = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const image = await resolveImageLink(value);
      await onResolved(image);
      setMessage({ kind: 'ok', text: image.file ? 'Image copied from the link.' : 'Link added. If it does not appear in a downloaded PDF, upload the file instead.' });
      setValue('');
    } catch (error) {
      setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Unable to use this image link.' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={compact ? 'space-y-1' : 'space-y-1.5'}>
      <span className="block text-[10px] font-bold text-slate-600">{label}</span>
      <div className="flex gap-1.5">
        <div className="relative min-w-0 flex-1">
          <Link2 className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" aria-hidden="true" />
          <input
            type="url"
            inputMode="url"
            value={value}
            disabled={disabled || busy}
            onChange={event => setValue(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); if (value.trim()) void apply(); } }}
            placeholder="https://example.com/logo.png"
            aria-label="Image link"
            className="w-full rounded-lg border border-stone-300 bg-white py-1.5 pl-7 pr-2 text-xs focus:outline-hidden focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
          />
        </div>
        <button
          type="button"
          onClick={() => void apply()}
          disabled={disabled || busy || !value.trim()}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
        >
          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Use link
        </button>
      </div>
      {message && (
        <p role={message.kind === 'error' ? 'alert' : 'status'} className={`text-[10px] ${message.kind === 'error' ? 'text-red-700' : 'text-emerald-700'}`}>{message.text}</p>
      )}
    </div>
  );
};
