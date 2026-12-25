import { useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '@viberooms/shared';
import { avatarColor, hueFor, initialsFor } from '../lib/visual';
import EmojiPicker from './EmojiPicker';
import Icon from './ui/Icon';
import TactileButton from './ui/TactileButton';

type Props = {
  messages: ChatMessage[];
  onSend: (body: string) => void;
  onReport?: (message: ChatMessage) => void;
  onDelete?: (messageId: string) => void;
  disabled?: boolean;
  error?: string | null;
};

export default function ChatPanel({ messages, onSend, onReport, onDelete, disabled, error }: Props) {
  const [body, setBody] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const caretRef = useRef<number | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ block: 'end' });
  }, [messages.length]);

  useEffect(() => {
    if (disabled) setEmojiOpen(false);
  }, [disabled]);

  // Return focus and caret to the input after inserting an emoji.
  useEffect(() => {
    const caret = caretRef.current;
    if (caret === null) return;
    caretRef.current = null;
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.setSelectionRange(caret, caret);
  }, [body]);

  function insertEmoji(emoji: string) {
    if (disabled) return;
    const input = inputRef.current;
    const start = input?.selectionStart ?? body.length;
    const end = input?.selectionEnd ?? start;
    const next = `${body.slice(0, start)}${emoji}${body.slice(end)}`;
    if (next.length > 500) return;
    caretRef.current = start + emoji.length;
    setBody(next);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = body.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setBody('');
    setEmojiOpen(false);
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col" aria-label="Room chat">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3 sm:px-4">
        {messages.length === 0 && (
          <div className="flex h-full min-h-[8rem] flex-col items-center justify-center gap-1.5 px-4 text-center">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-surface-2 text-muted">
              <Icon name="send" size={17} />
            </span>
            <p className="text-sm text-muted">No messages yet. Say hi.</p>
            <p className="text-xs text-faint">Nobody can see your name until you send something.</p>
          </div>
        )}
        {messages.map((message) => {
          if (message.system) {
            return (
              <p key={message.id} className="text-center text-[0.72rem] text-faint">
                {message.body}
              </p>
            );
          }
          const color = `hsl(${hueFor(message.nickname)} 62% 58%)`;
          const avatar = avatarColor(message.nickname);
          return (
            <div key={message.id} className="flex items-start gap-2.5">
              <span
                className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-[0.62rem] font-bold"
                style={{ background: avatar.background, color: avatar.color }}
                aria-hidden="true"
              >
                {initialsFor(message.nickname)}
              </span>
              <p className="group min-w-0 flex-1 break-words text-sm leading-relaxed text-ink/95">
                <span className="mr-1.5 font-semibold" style={{ color }}>
                  {message.nickname}
                </span>
                <span>{message.body}</span>
                {onReport && (
                  <TactileButton
                    type="button"
                    onClick={() => onReport(message)}
                    title="Report this message"
                    aria-label="Report this message"
                    className="ml-1 inline-grid h-6 w-6 place-items-center rounded-md align-middle text-faint opacity-0 transition hover:bg-surface-2 hover:text-[var(--warn)] focus-visible:opacity-100 group-hover:opacity-100"
                  >
                    <Icon name="flag" size={12} />
                  </TactileButton>
                )}
                {onDelete && (
                  <TactileButton
                    type="button"
                    onClick={() => onDelete(message.id)}
                    title="Delete this message"
                    aria-label="Delete this message"
                    className="ml-0.5 inline-grid h-6 w-6 place-items-center rounded-md align-middle text-faint opacity-0 transition hover:bg-danger-soft hover:text-danger focus-visible:opacity-100 group-hover:opacity-100"
                  >
                    <Icon name="trash" size={12} />
                  </TactileButton>
                )}
              </p>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>
      {error && <p className="px-3 pb-2 text-xs text-danger sm:px-4">{error}</p>}
      <form onSubmit={submit} className="chat-composer relative flex shrink-0 items-center gap-2 border-t border-line p-3">
        <div className="relative shrink-0">
          <TactileButton
            type="button"
            disabled={disabled}
            onClick={() => setEmojiOpen((open) => !open)}
            aria-label="Add emoji"
            aria-haspopup="dialog"
            aria-expanded={emojiOpen}
            data-emoji-trigger="true"
            title="Add emoji"
            className={`btn btn-ghost btn-sm !h-9 !w-9 !px-0 emoji-trigger ${emojiOpen ? 'is-open' : ''}`}
          >
            <Icon name="smile" size={17} />
          </TactileButton>
          {emojiOpen && (
            <EmojiPicker onPick={insertEmoji} onClose={() => setEmojiOpen(false)} />
          )}
        </div>
        <input
          ref={inputRef}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={500}
          disabled={disabled}
          aria-label="Chat message"
          placeholder="Message the room…"
          className="input min-w-0 flex-1 py-2 text-sm"
        />
        <TactileButton
          type="submit"
          disabled={disabled || !body.trim()}
          className="btn btn-primary btn-sm shrink-0 !px-3.5"
        >
          Send
          <Icon name="send" size={13} />
        </TactileButton>
      </form>
    </section>
  );
}
