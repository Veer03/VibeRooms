import { useEffect, useState } from 'react';

/** True once the page has scrolled past `threshold` pixels; drives frosted headers and footers. */
export function useScrolled(threshold = 8): boolean {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    let frame = 0;
    function read() {
      frame = 0;
      setScrolled(window.scrollY > threshold);
    }
    function onScroll() {
      if (frame) return;
      frame = window.requestAnimationFrame(read);
    }
    read();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [threshold]);

  return scrolled;
}

/**
 * Delays a loading skeleton so quick responses never flash one.
 * Returns true only while still loading after `delay` ms.
 */
export function useDelayedLoading(loading: boolean, delay = 140): boolean {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!loading) {
      setShow(false);
      return;
    }
    const timer = window.setTimeout(() => setShow(true), delay);
    return () => window.clearTimeout(timer);
  }, [loading, delay]);

  return loading && show;
}

let modalLocks = 0;
let previousOverflow = '';
let previousRootInert = false;
let previousRootHidden: string | null = null;

/**
 * Staggers focus for an open dialog: the app root becomes `inert` and hidden
 * from assistive tech while a portal dialog is open, scroll is locked, and
 * nested overlays share one counter so closing either restores correctly.
 */
export function lockAppBackground(): void {
  if (typeof document === 'undefined') return;
  if (modalLocks === 0) {
    const body = document.body;
    previousOverflow = body.style.overflow;
    body.style.overflow = 'hidden';
    body.classList.add('vr-modal-open');
    const root = document.getElementById('root');
    if (root) {
      previousRootInert = root.inert;
      previousRootHidden = root.getAttribute('aria-hidden');
      root.inert = true;
      root.setAttribute('aria-hidden', 'true');
    }
  }
  modalLocks += 1;
}

export function unlockAppBackground(): void {
  if (typeof document === 'undefined' || modalLocks === 0) return;
  modalLocks -= 1;
  if (modalLocks > 0) return;
  const body = document.body;
  body.style.overflow = previousOverflow;
  body.classList.remove('vr-modal-open');
  const root = document.getElementById('root');
  if (root) {
    root.inert = previousRootInert;
    if (previousRootHidden === null) root.removeAttribute('aria-hidden');
    else root.setAttribute('aria-hidden', previousRootHidden);
  }
}
