import { useState, type ButtonHTMLAttributes, type PointerEvent } from 'react';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Optional confirmation animation: success pulses, error shakes. */
  pulse?: 'success' | 'error' | null;
};

/**
 * A button that feels physical: it squashes on press, springs back, emits a
 * soft ring on each tap, and can pulse (success) or shake (error) after an action.
 */
export default function TactileButton({
  type = 'button',
  className = '',
  pulse,
  onPointerDown,
  children,
  ...rest
}: Props) {
  const [tap, setTap] = useState(0);

  function handlePointerDown(event: PointerEvent<HTMLButtonElement>) {
    onPointerDown?.(event);
    if (!rest.disabled) setTap((value) => value + 1);
  }

  return (
    <button
      {...rest}
      type={type}
      onPointerDown={handlePointerDown}
      data-pulse={pulse ?? undefined}
      className={`tactile ${className}`}
    >
      {children}
      {tap > 0 && <span key={tap} className="tactile__burst" aria-hidden="true" />}
    </button>
  );
}
