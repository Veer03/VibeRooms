import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';

type Props = {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  once?: boolean;
  as?: 'div' | 'p' | 'span';
};

/**
 * Reveals content by unclipping it inside its own box, lifted a little as it
 * arrives. Reduced-motion visitors get the same markup with no animation.
 */
export default function MaskReveal({
  children,
  className = '',
  delay = 0,
  y = 24,
  once = true,
  as = 'div',
}: Props) {
  const reduced = useReducedMotion();
  if (reduced) {
    const Tag = as;
    return <Tag className={className}>{children}</Tag>;
  }

  const MotionTag = as === 'p' ? motion.p : as === 'span' ? motion.span : motion.div;
  return (
    <MotionTag
      className={`vr-mask-reveal ${className}`}
      initial={{ opacity: 0, y, clipPath: 'inset(0% 0% 105% 0%)' }}
      whileInView={{ opacity: 1, y: 0, clipPath: 'inset(-8% -4% -8% -4%)' }}
      viewport={{ once, margin: '0px 0px -8% 0px' }}
      transition={{ duration: 0.68, delay, ease: [0.2, 0.8, 0.2, 1] }}
    >
      {children}
    </MotionTag>
  );
}
