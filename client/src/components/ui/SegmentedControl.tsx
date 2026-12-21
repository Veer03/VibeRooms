import { useId, type KeyboardEvent, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';

export type SegmentItem<T extends string> = {
  id: T;
  label: ReactNode;
  /** Accessible name when the visual label is only an icon. */
  ariaLabel?: string;
  icon?: ReactNode;
  badge?: ReactNode;
};

type Props<T extends string> = {
  items: readonly SegmentItem<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  /** `tablist` uses aria-selected tabs; `group` uses aria-pressed toggle buttons. */
  role?: 'tablist' | 'group';
  idPrefix?: string;
  className?: string;
  /** Let segments share the full width evenly. */
  stretch?: boolean;
  /** Disable every segment, e.g. while a search request is in flight. */
  disabled?: boolean;
};

/**
 * One shared sliding pill for tabs, filters, and toggles. The active pill
 * glides between segments with a spring instead of swapping two backgrounds.
 */
export default function SegmentedControl<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  role = 'group',
  idPrefix,
  className = '',
  stretch = false,
  disabled = false,
}: Props<T>) {
  const uid = useId();
  const reduced = useReducedMotion();
  const pillId = `vr-seg-pill-${uid}`;
  const isTabs = role === 'tablist';

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!isTabs || disabled) return;
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const current = Math.max(0, items.findIndex((item) => item.id === value));
    let next = current;
    if (event.key === 'ArrowRight') next = (current + 1) % items.length;
    else if (event.key === 'ArrowLeft') next = (current - 1 + items.length) % items.length;
    else if (event.key === 'Home') next = 0;
    else next = items.length - 1;
    const target = items[next];
    if (!target) return;
    onChange(target.id);
    event.currentTarget
      .querySelectorAll<HTMLButtonElement>('[role="tab"]')
      [next]?.focus();
  }

  return (
    <div
      role={role}
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className={`vr-seg ${stretch ? 'vr-seg--stretch' : ''} ${className}`}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role={isTabs ? 'tab' : undefined}
            id={idPrefix ? `${idPrefix}-tab-${item.id}` : undefined}
            tabIndex={isTabs ? (active ? 0 : -1) : undefined}
            aria-selected={isTabs ? active : undefined}
            aria-controls={isTabs && idPrefix ? `${idPrefix}-panel-${item.id}` : undefined}
            aria-pressed={isTabs ? undefined : active}
            aria-label={item.ariaLabel}
            data-active={active}
            disabled={disabled}
            onClick={() => onChange(item.id)}
            className={`vr-seg__item ${active ? 'is-active' : ''}`}
          >
            {active && (
              <motion.span
                layoutId={pillId}
                className="vr-seg__pill"
                transition={
                  reduced
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 420, damping: 34, mass: 0.55 }
                }
              >
              </motion.span>
            )}
            {item.icon}
            {item.label}
            {item.badge}
          </button>
        );
      })}
    </div>
  );
}
