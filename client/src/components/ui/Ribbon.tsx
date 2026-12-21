import { motion, useReducedMotion, useScroll, useSpring, useTransform, useVelocity } from 'motion/react';

type Props = {
  phrases: string[];
  /** Visual tone of the ribbon. */
  tone?: 'accent' | 'teal' | 'rose';
  reverse?: boolean;
  speed?: number;
  className?: string;
};

function Spark() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="currentColor" aria-hidden="true">
      <path d="M12 1.5c.7 5.6 3.4 8.8 10.5 10.5-7.1 1.7-9.8 4.9-10.5 10.5C11.3 16.9 8.6 13.7 1.5 12 8.6 10.3 11.3 7.1 12 1.5Z" />
    </svg>
  );
}

/**
 * A slow marquee ribbon that runs past the edge of the page. Its edges fade
 * through a mask, and scrolling quickly gives the whole strip a tiny skew.
 */
export default function Ribbon({ phrases, tone = 'accent', reverse = false, speed = 38, className = '' }: Props) {
  const reduced = useReducedMotion();
  const { scrollY } = useScroll();
  const velocity = useVelocity(scrollY);
  const smooth = useSpring(velocity, { stiffness: 160, damping: 30, mass: 0.5 });
  const skewX = useTransform(smooth, [-1800, 0, 1800], [-2.4, 0, 2.4]);

  const row = [...phrases, ...phrases];

  return (
    <div className={`vr-ribbon vr-ribbon--${tone} ${className}`} aria-hidden="true">
      <motion.div
        className="vr-ribbon__inner"
        style={reduced ? undefined : { skewX }}
        data-direction={reverse ? 'reverse' : 'forward'}
      >
        <div className="vr-ribbon__track" style={{ animationDuration: `${speed}s` }}>
          {row.map((phrase, index) => (
            <span key={`${phrase}-${index}`} className="vr-ribbon__item">
              <Spark />
              <span>{phrase}</span>
            </span>
          ))}
        </div>
      </motion.div>
    </div>
  );
}
