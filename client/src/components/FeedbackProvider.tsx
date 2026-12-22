import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import CommunityFeedbackModal from './CommunityFeedbackModal';
import FeedbackModal, { type FeedbackRoomContext } from './FeedbackModal';
import Toasts, { type Toast } from './Toasts';
import type { FeedbackCategory } from '../lib/feedback';

type FeedbackContextValue = {
  openFeedback: (category?: FeedbackCategory) => void;
  openCommunityFeedback: () => void;
  setRoomContext: (context: FeedbackRoomContext | null) => void;
};

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

/** Null outside the provider (e.g. isolated component tests). */
export function useFeedback(): FeedbackContextValue | null {
  return useContext(FeedbackContext);
}

/**
 * Owns the single feedback modal and its toast stack so any footer / page
 * trigger can open it, and RoomPage can register the current room + track as
 * optional context without prop drilling.
 */
export default function FeedbackProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [communityOpen, setCommunityOpen] = useState(false);
  const [initialCategory, setInitialCategory] = useState<FeedbackCategory>('bug');
  const [roomContext, setRoomContextState] = useState<FeedbackRoomContext>({
    roomId: null,
    currentTrack: null,
  });
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  const openFeedback = useCallback((category: FeedbackCategory = 'bug') => {
    setInitialCategory(category);
    setOpen(true);
  }, []);

  const openCommunityFeedback = useCallback(() => {
    setCommunityOpen(true);
  }, []);

  const shareFromCommunity = useCallback(() => {
    setCommunityOpen(false);
    setInitialCategory('bug');
    setOpen(true);
  }, []);

  const setRoomContext = useCallback((next: FeedbackRoomContext | null) => {
    setRoomContextState({
      roomId: next?.roomId ?? null,
      currentTrack: next?.currentTrack ?? null,
    });
  }, []);

  const notify = useCallback((kind: Toast['kind'], text: string) => {
    const id = ++toastId.current;
    setToasts((prev) => [...prev.slice(-2), { id, kind, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id));
    }, 5_000);
  }, []);

  const handleResult = useCallback(
    (kind: 'success' | 'error', text: string) => {
      notify(kind === 'success' ? 'info' : 'error', text);
    },
    [notify],
  );

  const value = useMemo(
    () => ({ openFeedback, openCommunityFeedback, setRoomContext }),
    [openFeedback, openCommunityFeedback, setRoomContext],
  );

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      <FeedbackModal
        open={open}
        onClose={() => setOpen(false)}
        initialCategory={initialCategory}
        roomContext={roomContext}
        onResult={handleResult}
      />
      <CommunityFeedbackModal
        open={communityOpen}
        onClose={() => setCommunityOpen(false)}
        onShare={shareFromCommunity}
      />
      <Toasts
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((toast) => toast.id !== id))}
        elevated
      />
    </FeedbackContext.Provider>
  );
}
