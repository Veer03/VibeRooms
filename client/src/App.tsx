import { useEffect, useMemo, useState } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import LobbyPage from './pages/LobbyPage';
import RoomPage from './pages/RoomPage';
import LandingPage from './pages/LandingPage';
import Brand from './components/ui/Brand';
import LoveNote from './components/LoveNote';
import { createEasterEggDetector, isEditableTarget } from './lib/easterEgg';

function NotFound() {
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center gap-5 overflow-hidden bg-bg px-6 text-ink">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(55%_55%_at_50%_40%,var(--accent-soft),transparent_70%)]"
      />
      <Brand to="/" className="relative" />
      <div className="relative text-center">
        <p className="vr-eyebrow">Lost in the hallway</p>
        <h1 className="mt-2 font-display text-6xl font-semibold tracking-tight">404</h1>
        <p className="mt-2 max-w-sm text-sm text-muted">
          This room doesn&apos;t exist, or the door has already closed. The lobby is still warm.
        </p>
      </div>
      <Link to="/rooms" className="btn btn-primary relative">
        Back to rooms
      </Link>
    </main>
  );
}

export default function App() {
  const [loveNoteOpen, setLoveNoteOpen] = useState(false);
  const detector = useMemo(() => createEasterEggDetector(), []);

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
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/rooms" element={<LobbyPage />} />
        <Route path="/room/:roomId" element={<RoomPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      <LoveNote open={loveNoteOpen} onClose={() => setLoveNoteOpen(false)} />
    </>
  );
}
