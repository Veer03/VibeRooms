import Icon from './ui/Icon';

export type Toast = {
  id: number;
  kind: 'info' | 'error' | 'chat';
  text: string;
};

type Props = {
  toasts: Toast[];
  onDismiss: (id: number) => void;
  /** Sit above an open modal (dialog backdrop is z-70). */
  elevated?: boolean;
};

export default function Toasts({ toasts, onDismiss, elevated = false }: Props) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className={`pointer-events-none fixed bottom-[calc(4.3rem+env(safe-area-inset-bottom))] left-1/2 ${
        elevated ? 'z-[100]' : 'z-[65]'
      } flex w-[min(92vw,26rem)] -translate-x-1/2 flex-col gap-2 lg:bottom-5 lg:left-auto lg:right-5 lg:translate-x-0`}
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role={toast.kind === 'error' ? 'alert' : 'status'}
          data-toast-kind={toast.kind}
          className={`pointer-events-auto flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm shadow-[var(--shadow)] backdrop-blur ${
            toast.kind === 'error'
              ? 'border-danger/40 bg-danger-soft text-danger'
              : toast.kind === 'chat'
                ? 'border-accent/50 bg-surface/95 text-ink'
                : 'border-line bg-surface/95 text-ink'
          }`}
        >
          <span
            className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${
              toast.kind === 'error'
                ? 'bg-danger/15 text-danger'
                : toast.kind === 'chat'
                  ? 'bg-accent text-[var(--on-accent)]'
                  : 'bg-accent-soft text-accent'
            }`}
            aria-hidden="true"
          >
            <Icon
              name={
                toast.kind === 'error' ? 'x' : toast.kind === 'chat' ? 'send' : 'sparkles'
              }
              size={12}
              strokeWidth={2.2}
            />
          </span>
          <p className="min-w-0 flex-1 break-words leading-snug">{toast.text}</p>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss notification"
            className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <Icon name="x" size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
