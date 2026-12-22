import { useEffect, useMemo, useState } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { Analytics } from '@vercel/analytics/react';
import LobbyPage from './pages/LobbyPage';
import RoomPage from './pages/RoomPage';
import LandingPage from './pages/LandingPage';
import LegalPage from './pages/LegalPage';
import Brand from './components/ui/Brand';
import Icon from './components/ui/Icon';
import ThemeLamp from './components/ui/ThemeLamp';
import SiteFooter from './components/ui/SiteFooter';
import AmbientMotes from './components/ui/AmbientMotes';
import FeedbackProvider from './components/FeedbackProvider';
import LoveNote from './components/LoveNote';
import { createEasterEggDetector, isEditableTarget } from './lib/easterEgg';
import { wakeServer } from './lib/wake';

function NotFound() {
  return (
    <div className="vr-section-stage relative flex min-h-dvh flex-col overflow-x-clip text-ink">
      <div
        aria-hidden="true"
        className="vr-grain pointer-events-none absolute inset-x-0 top-0 z-0 h-[32rem] mix-blend-overlay"
      />
      <header className="site-header sticky top-0 z-40" data-scrolled="false">
        <nav
          aria-label="Main navigation"
          className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6"
        >
          <Brand to="/" />
          <div className="flex items-center gap-2">
            <ThemeLamp />
            <Link to="/rooms" className="btn btn-secondary btn-sm">
              Browse rooms
            </Link>
          </div>
        </nav>
      </header>

      <main className="relative flex flex-1 flex-col items-center justify-center gap-5 px-6 py-20 text-center">
        <p className="vr-eyebrow inline-flex items-center gap-2">
          <Icon name="sparkles" size={13} className="text-accent" />
          Lost in the hallway
        </p>
        <h1 className="font-display text-7xl font-semibold tracking-tight text-accent">404</h1>
        <p className="max-w-sm text-sm leading-relaxed text-muted">
          This room doesn&apos;t exist, or the door has already closed. The lobby is still warm.
        </p>
        <Link to="/rooms" className="btn btn-primary">
          Back to rooms
          <Icon name="arrowRight" size={15} />
        </Link>
      </main>

      <SiteFooter compact className="border-t border-line" />
    </div>
  );
}

export default function App() {
  const [loveNoteOpen, setLoveNoteOpen] = useState(false);
  const detector = useMemo(() => createEasterEggDetector(), []);

  // Wake a sleeping server as soon as the site opens, and retry if the browser
  // comes back online after a drop.
  useEffect(() => {
    void wakeServer();
    const onOnline = () => void wakeServer();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      // While the note is open, its own dialog handles Escape and focus.
      if (loveNoteOpen) return;
      if (isEditableTarget(event.target)) {
        detector.reset();
        return;
      }
      const result = detector.keyDown(event);
      if (result !== 'pass') event.preventDefault();
      if (result === 'fire') setLoveNoteOpen(true);
    }
    function onKeyUp(event: KeyboardEvent) {
      detector.keyUp(event);
    }
    function onBlur() {
      detector.reset();
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [detector, loveNoteOpen]);

  return (
    <>
      <div className="vr-page-light" aria-hidden="true" />
      <div className="vr-page-texture" aria-hidden="true" />
      <div className="vr-page-grain" aria-hidden="true" />
      <AmbientMotes />
      <FeedbackProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/rooms" element={<LobbyPage />} />
          <Route path="/room/:roomId" element={<RoomPage />} />
          <Route path="/privacy" element={<LegalPage slug="privacy" />} />
          <Route path="/terms" element={<LegalPage slug="terms" />} />
          <Route path="/guidelines" element={<LegalPage slug="guidelines" />} />
          <Route path="/cookies" element={<LegalPage slug="cookies" />} />
          <Route path="/copyright" element={<LegalPage slug="copyright" />} />
          <Route path="/contact" element={<LegalPage slug="contact" />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        <LoveNote open={loveNoteOpen} onClose={() => setLoveNoteOpen(false)} />
      </FeedbackProvider>
      {import.meta.env.PROD && <Analytics />}
    </>
  );
}
