import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';
import type { ToastDetail } from '../../utils/toast';

/** Renders notifications sent with showToast(); errors stay until dismissed, others for 6 seconds. */
export const ToastHost: React.FC = () => {
  const [toasts, setToasts] = useState<ToastDetail[]>([]);
  useEffect(() => {
    const onToast = (event: Event) => {
      const toast = (event as CustomEvent<ToastDetail>).detail;
      if (!toast?.message) return;
      setToasts(current => [...current.slice(-3), toast]);
      if (toast.kind !== 'error') setTimeout(() => setToasts(current => current.filter(t => t.id !== toast.id)), 6000);
    };
    window.addEventListener('da_toast', onToast);
    return () => window.removeEventListener('da_toast', onToast);
  }, []);
  if (!toasts.length) return null;
  return (
    <div className="no-print pointer-events-none fixed inset-x-3 top-20 z-[1300] flex flex-col items-center gap-2 sm:left-auto sm:right-4 sm:items-end">
      {toasts.map(toast => {
        const Icon = toast.kind === 'success' ? CheckCircle2 : toast.kind === 'error' ? AlertTriangle : Info;
        const tone = toast.kind === 'success' ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : toast.kind === 'error' ? 'border-rose-300 bg-rose-50 text-rose-900' : 'border-sky-300 bg-sky-50 text-sky-900';
        return (
          <div key={toast.id} role={toast.kind === 'error' ? 'alert' : 'status'} className={`pointer-events-auto flex w-full max-w-sm items-start gap-2 rounded-xl border px-4 py-3 text-sm shadow-lg ${tone}`}>
            <Icon className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="flex-1 whitespace-pre-line">{toast.message}</p>
            <button type="button" aria-label="Dismiss notification" onClick={() => setToasts(current => current.filter(t => t.id !== toast.id))} className="rounded p-0.5 opacity-70 hover:opacity-100">
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
