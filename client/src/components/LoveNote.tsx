import { useEffect, useId, useRef, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { getLoveNote } from '../lib/loveNote';
import { useMotionTier } from '../lib/motionPrefs';
import { lockAppBackground, unlockAppBackground } from '../lib/hooks';
import TactileButton from './ui/TactileButton';

type Props = {
  open: boolean;
  onClose: () => void;
};

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

type Tone = 'accent' | 'pink' | 'rose' | 'teal';
const TONES: Tone[] = ['accent', 'pink', 'rose', 'teal'];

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

const FLOATING_STARS = [
  { left: '9%', top: '18%', size: '0.9rem', delay: '0.6s', duration: '9s' },
  { left: '20%', top: '64%', size: '0.7rem', delay: '2.1s', duration: '11s' },
  { left: '31%', top: '28%', size: '1rem', delay: '1.2s', duration: '10s' },
  { left: '42%', top: '78%', size: '0.65rem', delay: '3.4s', duration: '12s' },
  { left: '58%', top: '14%', size: '0.8rem', delay: '0.2s', duration: '10s' },
  { left: '69%', top: '72%', size: '0.95rem', delay: '2.7s', duration: '11s' },
  { left: '81%', top: '24%', size: '0.7rem', delay: '4s', duration: '9s' },
  { left: '92%', top: '58%', size: '0.85rem', delay: '1.7s', duration: '12s' },
] as const;

const BURST = Array.from({ length: 10 }, (_, index) => {
  const angle = (Math.PI * 2 * index) / 10 - Math.PI / 2;
  const radius = 42 + (index % 3) * 9;
  const spark = index % 3 === 0;
  return {
    x: `${Math.round(Math.cos(angle) * radius)}px`,
    y: `${Math.round(Math.sin(angle) * radius)}px`,
    size: spark ? '0.72rem' : index % 2 ? '0.58rem' : '0.78rem',
    delay: `${(index % 4) * 45}ms`,
    tone: TONES[index % TONES.length]!,
    spark,
  };
});

function Heart({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M16 27.2C9.5 22.9 4 18.4 4 12.7 4 9 6.8 6.3 10.3 6.3c2.2 0 4.3 1.1 5.7 3.1 1.4-2 3.5-3.1 5.7-3.1C25.2 6.3 28 9 28 12.7c0 5.7-5.5 10.2-12 14.5Z" />
    </svg>
  );
}

function Star({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12 1.5c.7 5.6 3.4 8.8 10.5 10.5-7.1 1.7-9.8 4.9-10.5 10.5C11.3 16.9 8.6 13.7 1.5 12 8.6 10.3 11.3 7.1 12 1.5Z" />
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

  // The first open gets the full flourish; repeat visits calm down to a
  // faster, lighter burst. Reduced motion still wins through CSS + tier.
  const tier = useMotionTier('love-note', open);
  const tempo = tier === 'fresh' ? 1 : tier === 'familiar' ? 0.82 : 0.66;
  const heartCount = tier === 'fresh' ? 10 : tier === 'familiar' ? 6 : 4;
  const starCount = tier === 'fresh' ? 8 : tier === 'familiar' ? 5 : 3;
  const burstCount = tier === 'fresh' ? 10 : tier === 'familiar' ? 6 : 4;
  const burstMs = Math.round(900 * (tier === 'fresh' ? 1 : tier === 'familiar' ? 0.78 : 0.56));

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
    lockAppBackground();
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      unlockAppBackground();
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
        {FLOATING_HEARTS.slice(0, heartCount).map((heart, index) => (
          <span
            key={index}
            className={`love-note-heart tone-${TONES[index % TONES.length]}`}
            style={{
              left: heart.left,
              top: `${12 + ((index * 17) % 44)}%`,
              width: heart.size,
              height: heart.size,
              animationDelay: heart.delay,
              animationDuration: `${(parseFloat(heart.duration) * tempo).toFixed(1)}s`,
            }}
          >
            <Heart />
          </span>
        ))}
        {FLOATING_STARS.slice(0, starCount).map((star, index) => (
          <span
            key={`star-${index}`}
            className={`love-note-star tone-${TONES[(index + 1) % TONES.length]}`}
            style={{
              left: star.left,
              top: star.top,
              width: star.size,
              height: star.size,
              animationDelay: star.delay,
              animationDuration: `${(parseFloat(star.duration) * tempo).toFixed(1)}s`,
            }}
          >
            <Star />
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
        data-tier={tier}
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

        <div className="love-note-seal-wrap" aria-hidden="true">
          <div className="love-note-burst">
            {BURST.slice(0, burstCount).map((spark, index) => (
              <span
                key={index}
                className={`tone-${spark.tone}`}
                style={
                  {
                    width: spark.size,
                    height: spark.size,
                    '--burst-x': spark.x,
                    '--burst-y': spark.y,
                    '--delay': spark.delay,
                    '--burst-duration': `${burstMs}ms`,
                  } as CSSProperties
                }
              >
                {spark.spark ? <Star /> : <Heart />}
              </span>
            ))}
          </div>
          <div className="love-note-seal">
            <Heart />
          </div>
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
          <TactileButton type="button" onClick={onClose} className="btn btn-primary love-note-button">
            <span className="relative z-10">Keep this one ♥</span>
            <span className="love-note-puff" aria-hidden="true">
              ♥ ♥ ♥
            </span>
          </TactileButton>
        </div>
      </div>
    </div>,
    document.body,
  );
}
