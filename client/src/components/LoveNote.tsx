import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { getLoveNote } from '../lib/loveNote';

type Props = {
  open: boolean;
  onClose: () => void;
};

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const FLOATING_HEARTS = [
  { left: '6%', size: '1.1rem', delay: '0s', duration: '13s' },
  { left: '14%', size: '0.8rem', delay: '3.2s', duration: '15s' },
  { left: '23%', size: '1.4rem', delay: '1.4s', duration: '12s' },
  { left: '33%', size: '0.9rem', delay: '5.6s', duration: '16s' },
  { left: '44%', size: '1.2rem', delay: '2.4s', duration: '14s' },
  { left: '56%', size: '0.85rem', delay: '6.4s', duration: '15s' },
  { left: '66%', size: '1.35rem', delay: '0.8s', duration: '13s' },
  { left: '76%', size: '0.95rem', delay: '4.4s', duration: '16s' },
  { left: '86%', size: '1.2rem', delay: '7.2s', duration: '14s' },
  { left: '93%', size: '0.75rem', delay: '2s', duration: '15s' },
] as const;

function Heart({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M16 27.2C9.5 22.9 4 18.4 4 12.7 4 9 6.8 6.3 10.3 6.3c2.2 0 4.3 1.1 5.7 3.1 1.4-2 3.5-3.1 5.7-3.1C25.2 6.3 28 9 28 12.7c0 5.7-5.5 10.2-12 14.5Z" />
    </svg>
  );
}

export default function LoveNote({ open, onClose }: Props) {
  const titleId = useId();
  const descId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreRef = useRef<Element | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    restoreRef.current = document.activeElement;
    const panel = panelRef.current;
    panel?.focus({ preventScroll: true });

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panel) return;

      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );
      if (items.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const firstItem = items[0]!;
      const lastItem = items[items.length - 1]!;
      if (event.shiftKey && (document.activeElement === firstItem || document.activeElement === panel)) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault();
        firstItem.focus();
      }
    }

    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      const restore = restoreRef.current as HTMLElement | null;
      restore?.focus?.({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;

  const note = getLoveNote();

  return createPortal(
    <div
      className="love-note-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="love-note-hearts" aria-hidden="true">
        {FLOATING_HEARTS.map((heart, index) => (
          <span
            key={index}
            className="love-note-heart"
            style={{
              left: heart.left,
              width: heart.size,
              height: heart.size,
              animationDelay: heart.delay,
              animationDuration: heart.duration,
            }}
          >
            <Heart />
          </span>
        ))}
      </div>

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        tabIndex={-1}
        className="love-note-panel outline-none"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close love note"
          className="love-note-close"
        >
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>

        <div className="love-note-seal" aria-hidden="true">
          <Heart />
        </div>
        <p className="love-note-eyebrow">{note.eyebrow}</p>
        <h2 id={titleId} className="love-note-title">
          {note.title}
        </h2>
        <div id={descId} className="love-note-body">
          {note.message.map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))}
        </div>
        <p className="love-note-signature">{note.signature}</p>
        <div className="love-note-actions">
          <button type="button" onClick={onClose} className="btn btn-primary love-note-button">
            Keep this one ♥
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
