import { useEffect, useRef, useState } from 'react';
import { EMOJI_CATEGORIES, loadRecentEmojis, rememberEmoji } from '../lib/emoji';

type Props = {
  onPick: (emoji: string) => void;
  onClose: () => void;
};

export default function EmojiPicker({ onPick, onClose }: Props) {
  const [category, setCategory] = useState(EMOJI_CATEGORIES[0]!.id);
  const [recent, setRecent] = useState<string[]>(() => loadRecentEmojis());
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Element | null;
      if (target && rootRef.current?.contains(target)) return;
      // The trigger toggles the picker itself; don't also close it here.
      if (target?.closest?.('[data-emoji-trigger="true"]')) return;
      onClose();
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  function pick(emoji: string) {
    setRecent(rememberEmoji(emoji));
    onPick(emoji);
  }

  const active = EMOJI_CATEGORIES.find((item) => item.id === category) ?? EMOJI_CATEGORIES[0]!;

  return (
    <div ref={rootRef} className="emoji-picker" role="dialog" aria-label="Emoji picker">
      {recent.length > 0 && (
        <div className="emoji-picker__recent">
          <p className="emoji-picker__label">Recent</p>
          <div className="emoji-picker__grid emoji-picker__grid--recent">
            {recent.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => pick(emoji)}
                aria-label={`Insert ${emoji}`}
                title={emoji}
                className="emoji-picker__emoji"
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="emoji-picker__tabs" role="tablist" aria-label="Emoji categories">
        {EMOJI_CATEGORIES.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={item.id === active.id}
            className={`emoji-picker__tab ${item.id === active.id ? 'is-active' : ''}`}
            onClick={() => setCategory(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="emoji-picker__panel" role="tabpanel" aria-label={active.label}>
        <div className="emoji-picker__grid">
          {active.emojis.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => pick(emoji)}
              aria-label={`Insert ${emoji}`}
              title={emoji}
              className="emoji-picker__emoji"
            >
              {emoji}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
