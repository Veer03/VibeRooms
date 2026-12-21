import { useRef, type PointerEvent, type ReactNode } from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring } from 'motion/react';

type Props = {
  children: ReactNode;
  className?: string;
  /** How far the child leans toward the pointer; capped by `max`. */
  strength?: number;
  max?: number;
};

/**
 * Gently leans a primary CTA or seal toward a fine pointer, capped at a few
 * pixels. Touch devices and reduced-motion visitors get a normal static child.
 */
export default function Magnetic({ children, className = '', strength = 0.24, max = 5 }: Props) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 230, damping: 18, mass: 0.35 });
  const sy = useSpring(y, { stiffness: 230, damping: 18, mass: 0.35 });

  function onPointerMove(event: PointerEvent<HTMLSpanElement>) {
    if (reduced || !ref.current) return;
    if (typeof window.matchMedia === 'function' && !window.matchMedia('(pointer: fine)').matches) {
      return;
    }
    const rect = ref.current.getBoundingClientRect();
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    x.set(Math.max(-max, Math.min(max, dx * strength)));
    y.set(Math.max(-max, Math.min(max, dy * strength)));
  }

  function reset() {
    x.set(0);
    y.set(0);
  }

  return (
    <motion.span
      ref={ref}
      onPointerMove={onPointerMove}
      onPointerLeave={reset}
      onPointerCancel={reset}
      onBlur={reset}
      className={`inline-flex ${className}`}
      style={{ x: sx, y: sy }}
    >
      {children}
    </motion.span>
  );
}
