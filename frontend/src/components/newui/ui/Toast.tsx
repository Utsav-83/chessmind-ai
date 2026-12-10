"use client";
import { ReactNode, createContext, useCallback, useContext, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';

export interface Toast {
  id: number;
  kind: 'success' | 'error';
  message: string;
  retry?: () => void;
}

interface ToastContextValue {
  showToast: (kind: Toast['kind'], message: string, retry?: () => void) => void;
}

const ToastContext = createContext<ToastContextValue>({ showToast: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

const AUTO_DISMISS_MS = 5000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const timers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const showToast = useCallback(
    (kind: Toast['kind'], message: string, retry?: () => void) => {
      const id = nextId.current++;
      setToasts((prev) => [...prev, { id, kind, message, retry }]);
      const timer = setTimeout(() => dismiss(id), AUTO_DISMISS_MS);
      timers.current.set(id, timer);
    },
    [dismiss]
  );

  const pause = (id: number) => {
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  };

  const resume = (id: number) => {
    const timer = setTimeout(() => dismiss(id), AUTO_DISMISS_MS);
    timers.current.set(id, timer);
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="fixed bottom-4 right-4 z-60 flex flex-col gap-2" aria-live="polite">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.kind === 'error' ? 'alert' : 'status'}
            onMouseEnter={() => pause(toast.id)}
            onMouseLeave={() => resume(toast.id)}
            className={`flex min-w-[280px] max-w-sm items-start gap-3 rounded-card border p-4 shadow-lg bg-card ${
              toast.kind === 'error' ? 'border-error/40' : 'border-accent/40'
            }`}
          >
            {toast.kind === 'error' ? (
              <AlertCircle size={18} className="mt-0.5 shrink-0 text-error" />
            ) : (
              <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-accent" />
            )}
            <div className="flex-1 text-sm text-primary">
              <p>{toast.message}</p>
              {toast.retry && (
                <button
                  onClick={() => {
                    toast.retry?.();
                    dismiss(toast.id);
                  }}
                  className="mt-1 text-sm font-medium text-accent hover:text-accent-hover"
                >
                  Retry
                </button>
              )}
            </div>
            <button
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss notification"
              className="text-muted hover:text-primary"
            >
              &times;
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
