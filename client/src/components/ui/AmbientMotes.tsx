import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTheme } from '../../lib/theme';
import {
  MOTE_PALETTES,
  activeMoteCount,
  applyPointerRepulsion,
  createMotes,
  moteFramePosition,
  type Mote,
  type Pointer,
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
 * A fixed canvas of ambient motes living behind the app. Most dust drifts
 * slowly on its own around the page's light pools; a small minority lifts
 * gently with scroll, and nearby motes part smoothly around the pointer with
 * an eased, trailing nudge (never a snap). It multiplies into the sunlit paper
 * by day and glows through the after-hours teal by night. Hidden for reduced
 * motion and paused while the tab is hidden.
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
    let pointerTarget: Pointer | null = null;
    let pointer: Pointer | null = null;
    let pointerStrength = 0;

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
      const repulsionRadius = Math.min(180, Math.max(108, width * 0.12));

      context!.clearRect(0, 0, width, height);

      for (let index = 0; index < active; index += 1) {
        const mote = FIELD[index]!;
        const frame = moteFramePosition(mote, elapsed, scroll, width, height);
        if (frame.x < -32 || frame.y < -32 || frame.x > width + 32 || frame.y > height + 32) {
          continue;
        }

        const pushed = applyPointerRepulsion(
          frame.x,
          frame.y,
          pointer,
          repulsionRadius,
          pointerStrength,
        );
        const color = palette.colors[mote.color] ?? palette.colors[0]!;
        const rgb = `${color[0]}, ${color[1]}, ${color[2]}`;
        const visibility = 0.3 + mote.depth * 0.7;
        const coreAlpha = isDark
          ? Math.min(0.72, frame.alpha * visibility * palette.alpha * 1.22)
          : Math.min(0.44, frame.alpha * visibility * palette.alpha * 0.9);
        const radius = Math.max(0.4, mote.radius * (isDark ? 0.94 : 0.86));
        const haloRadius = radius * (isDark ? 3.2 + mote.depth * 2.5 : 2.5 + mote.depth * 1.4);

        const halo = context!.createRadialGradient(
          pushed.x,
          pushed.y,
          0,
          pushed.x,
          pushed.y,
          haloRadius,
        );
        halo.addColorStop(0, `rgba(${rgb}, ${(coreAlpha * (isDark ? 0.5 : 0.34)).toFixed(3)})`);
        halo.addColorStop(
          0.42,
          `rgba(${rgb}, ${(coreAlpha * (isDark ? 0.18 : 0.12)).toFixed(3)})`,
        );
        halo.addColorStop(1, `rgba(${rgb}, 0)`);
        context!.fillStyle = halo;
        context!.beginPath();
        context!.arc(pushed.x, pushed.y, haloRadius, 0, Math.PI * 2);
        context!.fill();

        context!.fillStyle = `rgba(${rgb}, ${coreAlpha.toFixed(3)})`;
        context!.beginPath();
        context!.arc(pushed.x, pushed.y, radius, 0, Math.PI * 2);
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
      const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
      elapsed += dt;
      lastFrame = now;

      // Ease the pointer (and its influence) so motes trail the cursor softly
      // instead of jittering or darting away on every tiny movement.
      if (pointerTarget) {
        if (!pointer) pointer = { ...pointerTarget };
        else {
          const follow = 1 - Math.exp(-dt * 9);
          pointer.x += (pointerTarget.x - pointer.x) * follow;
          pointer.y += (pointerTarget.y - pointer.y) * follow;
        }
        pointerStrength += (1 - pointerStrength) * (1 - Math.exp(-dt * 7));
      } else if (pointer) {
        pointerStrength += (0 - pointerStrength) * (1 - Math.exp(-dt * 4));
        if (pointerStrength < 0.01) {
          pointer = null;
          pointerStrength = 0;
        }
      }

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

    function onPointerMove(event: PointerEvent) {
      if (event.pointerType === 'touch') return;
      pointerTarget = { x: event.clientX, y: event.clientY };
    }

    function clearPointer() {
      pointerTarget = null;
    }

    resize();
    draw();
    start();
    window.addEventListener('resize', resize, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerleave', clearPointer, { passive: true });
    window.addEventListener('blur', clearPointer);

    return () => {
      stop();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerleave', clearPointer);
      window.removeEventListener('blur', clearPointer);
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
