export type Toast = {
  id: number;
  kind: 'info' | 'error';
  text: string;
};

type Props = {
  toasts: Toast[];
  onDismiss: (id: number) => void;
};

export default function Toasts({ toasts, onDismiss }: Props) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-4 left-1/2 z-50 flex w-[min(92vw,26rem)] -translate-x-1/2 flex-col gap-2 sm:left-auto sm:right-4 sm:translate-x-0"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role={toast.kind === 'error' ? 'alert' : 'status'}
          className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg backdrop-blur ${
            toast.kind === 'error'
              ? 'border-rose-900 bg-rose-950/90 text-rose-100'
              : 'border-slate-700 bg-slate-900/95 text-slate-100'
          }`}
        >
          <p className="min-w-0 flex-1">{toast.text}</p>
          <button
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss notification"
            className="shrink-0 rounded px-1 text-slate-400 hover:text-white"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
