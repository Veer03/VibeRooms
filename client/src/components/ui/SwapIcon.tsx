import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import Icon, { type IconName } from './Icon';

type Props = {
  name: IconName;
  /** Icon shown while `active` is true (defaults to `name`). */
  activeName?: IconName;
  active?: boolean;
  filled?: boolean;
  activeFilled?: boolean;
  size?: number;
  strokeWidth?: number;
  className?: string;
};

/**
 * Keeps icons in one fixed box and cross-fades them with a small scale + blur
 * swap instead of snapping, so copy→check and star→filled feel like one control.
 */
export default function SwapIcon({
  name,
  activeName = name,
  active = false,
  filled,
  activeFilled,
  size = 18,
  strokeWidth = 1.8,
  className = '',
}: Props) {
  const reduced = useReducedMotion();
  const resolved = active ? activeName : name;
  const solid = active ? (activeFilled ?? filled ?? active) : (filled ?? false);
  const key = `${resolved}-${solid ? 'solid' : 'line'}`;

  return (
    <span
      className={`vr-swap-icon relative inline-grid shrink-0 place-items-center ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={key}
          className="absolute inset-0 grid place-items-center"
          initial={reduced ? false : { opacity: 0, scale: 0.55, filter: 'blur(4px)' }}
          animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 1.18, filter: 'blur(4px)' }}
          transition={{ duration: reduced ? 0 : 0.2, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <Icon name={resolved} size={size} strokeWidth={strokeWidth} filled={solid} />
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
