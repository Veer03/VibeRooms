import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { useTheme } from '../../lib/theme';

/** A small hanging lamp that switches the room lights between day and night. */
export default function ThemeLamp({ className = '' }: { className?: string }) {
  const { isDark, toggle } = useTheme();
  const [pulling, setPulling] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function handleToggle(event: MouseEvent<HTMLButtonElement>) {
    // The paint flood starts at the glowing bulb (see the SVG: bulb at 20,25
    // in a 40×44 viewBox), so the room's light literally pours from the lamp.
    const rect = event.currentTarget.getBoundingClientRect();
    toggle({
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height * 0.57,
    });
    setPulling(false);
    window.clearTimeout(timer.current);
    // Restart the pull animation on rapid clicks.
    requestAnimationFrame(() => setPulling(true));
    timer.current = window.setTimeout(() => setPulling(false), 700);
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label="Night lights"
      title={isDark ? 'Lights off — switch to day' : 'Lights on — switch to night'}
      onClick={handleToggle}
      className={`lamp ${pulling ? 'lamp--pulling' : ''} ${className}`}
    >
      <svg viewBox="0 0 40 44" className="h-[2.15rem] w-[2rem]" aria-hidden="true">
        <defs>
          <radialGradient id="vr-lamp-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffd27a" stopOpacity="0.95" />
            <stop offset="60%" stopColor="#ffd27a" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#ffd27a" stopOpacity="0" />
          </radialGradient>
        </defs>
        <line x1="20" y1="0" x2="20" y2="10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <circle className="lamp__glow" cx="20" cy="26" r="14" fill="url(#vr-lamp-glow)" />
        <path className="lamp__shade" d="M12 10.5H28L32.5 21H7.5L12 10.5Z" strokeWidth="1.6" strokeLinejoin="round" />
        <circle className="lamp__bulb" cx="20" cy="25" r="3.7" />
        <g className="lamp__chain">
          <line x1="31" y1="21" x2="31" y2="33" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          <circle cx="31" cy="35" r="2.1" fill="currentColor" />
        </g>
      </svg>
    </button>
  );
}
