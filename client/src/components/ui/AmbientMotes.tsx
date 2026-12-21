import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTheme } from '../../lib/theme';
import {
  MOTE_PALETTES,
  activeMoteCount,
  createMotes,
  moteFramePosition,
  type Mote,
} from '../../lib/motes';

const FIELD: readonly Mote[] = createMotes();

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * A fixed, non-interactive canvas of ambient motes living behind the app.
 * Most dust drifts slowly on its own around the page's light pools; a small
 * minority lifts gently with scroll. It multiplies into the sunlit paper by day
 * and glows through the after-hours teal by night. Hidden for reduced motion
 * and paused while the tab is hidden.
 */
export default function AmbientMotes() {
  const { isDark } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [reduced, setReduced] = useState(prefersReducedMotion);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);

  useEffect(() => {
    if (reduced) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    // jsdom has no 2D canvas; the decorative layer simply stays dormant there.
    if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    const palette = isDark ? MOTE_PALETTES.dark : MOTE_PALETTES.light;
    let width = 0;
    let height = 0;
    let raf = 0;
    let lastFrame = performance.now();
    let elapsed = 0;
    let visible = document.visibilityState !== 'hidden';

    function resize() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas!.width = Math.max(1, Math.round(width * dpr));
      canvas!.height = Math.max(1, Math.round(height * dpr));
      context!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function draw() {
      if (width === 0 || height === 0) return;
      const scrollMax = Math.max(1, document.documentElement.scrollHeight - height);
      const scroll = Math.min(1, Math.max(0, window.scrollY / scrollMax));
      const active = activeMoteCount(width, height, FIELD.length);

      context!.clearRect(0, 0, width, height);

      for (let index = 0; index < active; index += 1) {
        const mote = FIELD[index]!;
        const frame = moteFramePosition(mote, elapsed, scroll, width, height);
        if (frame.x < -32 || frame.y < -32 || frame.x > width + 32 || frame.y > height + 32) {
          continue;
        }

        const color = palette.colors[mote.color] ?? palette.colors[0]!;
        const rgb = `${color[0]}, ${color[1]}, ${color[2]}`;
        const visibility = 0.3 + mote.depth * 0.7;
        const coreAlpha = isDark
          ? Math.min(0.62, frame.alpha * visibility * palette.alpha * 1.15)
          : Math.min(0.34, frame.alpha * visibility * palette.alpha * 0.78);
        const radius = Math.max(0.38, mote.radius * (isDark ? 0.86 : 0.76));
        const haloRadius = radius * (isDark ? 3 + mote.depth * 2.2 : 2.2 + mote.depth * 1.1);

        const halo = context!.createRadialGradient(
          frame.x,
          frame.y,
          0,
          frame.x,
          frame.y,
          haloRadius,
        );
        halo.addColorStop(0, `rgba(${rgb}, ${(coreAlpha * (isDark ? 0.46 : 0.3)).toFixed(3)})`);
        halo.addColorStop(
          0.42,
          `rgba(${rgb}, ${(coreAlpha * (isDark ? 0.16 : 0.1)).toFixed(3)})`,
        );
        halo.addColorStop(1, `rgba(${rgb}, 0)`);
        context!.fillStyle = halo;
        context!.beginPath();
        context!.arc(frame.x, frame.y, haloRadius, 0, Math.PI * 2);
        context!.fill();

        context!.fillStyle = `rgba(${rgb}, ${coreAlpha.toFixed(3)})`;
        context!.beginPath();
        context!.arc(frame.x, frame.y, radius, 0, Math.PI * 2);
        context!.fill();
      }
    }

    function tick(now: number) {
      if (!visible) {
        raf = 0;
        return;
      }
      // Hold the canvas still during the theme bloom so the compositor only
      // has to move the light overlay, not redraw dozens of motes underneath.
      if (document.documentElement.classList.contains('vr-theme-bloom')) {
        lastFrame = now;
        raf = window.requestAnimationFrame(tick);
        return;
      }
      elapsed += Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
      lastFrame = now;
      draw();
      raf = window.requestAnimationFrame(tick);
    }

    function start() {
      if (raf || !visible) return;
      lastFrame = performance.now();
      raf = window.requestAnimationFrame(tick);
    }

    function stop() {
      if (!raf) return;
      window.cancelAnimationFrame(raf);
      raf = 0;
    }

    function onVisibility() {
      visible = document.visibilityState !== 'hidden';
      if (visible) start();
      else stop();
    }

    resize();
    draw();
    start();
    window.addEventListener('resize', resize, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      stop();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isDark, reduced]);

  if (reduced) return null;

  return createPortal(
    <canvas
      ref={canvasRef}
      className="ambient-motes"
      data-blend={isDark ? 'screen' : 'multiply'}
      aria-hidden="true"
    />,
    document.body,
  );
}
