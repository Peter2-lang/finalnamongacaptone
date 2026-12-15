export type ToastKind = 'success' | 'error' | 'info';
export interface ToastDetail { id: number; message: string; kind: ToastKind }

let counter = 0;
/** Shows a non-blocking notification (rendered by <ToastHost/>), replacing blocking window.alert(). */
export function showToast(message: string, kind: ToastKind = 'info'): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<ToastDetail>('da_toast', { detail: { id: ++counter, message, kind } }));
}

/** Drop-in, non-blocking replacement for window.alert() for error and validation messages. */
export function alertError(message: unknown): void {
  showToast(String(message ?? ''), 'error');
}
