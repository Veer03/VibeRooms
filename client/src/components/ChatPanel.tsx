import { useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '@viberooms/shared';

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
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = body.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setBody('');
  }

  return (
    <section className="flex min-h-0 flex-col rounded-xl border border-slate-800 bg-slate-900">
      <h2 className="border-b border-slate-800 px-4 py-3 text-sm font-semibold uppercase tracking-wider text-slate-400">
        Chat
      </h2>
      <div className="flex-1 space-y-2 overflow-y-auto px-4 py-3">
        {messages.length === 0 && <p className="text-sm text-slate-500">No messages yet. Say hi.</p>}
        {messages.map((message) =>
          message.system ? (
            <p key={message.id} className="text-center text-xs text-slate-500">
              {message.body}
            </p>
          ) : (
            <p key={message.id} className="group text-sm">
              <span className="font-semibold text-indigo-300">{message.nickname}</span>{' '}
              <span className="text-slate-200">{message.body}</span>
              {onReport && (
                <button
                  onClick={() => onReport(message)}
                  title="Report this message"
                  aria-label="Report this message"
                  className="ml-1 text-xs text-slate-600 opacity-0 transition hover:text-amber-400 group-hover:opacity-100"
                >
                  ⚑
                </button>
              )}
              {onDelete && (
                <button
                  onClick={() => onDelete(message.id)}
                  title="Delete this message"
                  aria-label="Delete this message"
                  className="ml-1 text-xs text-slate-600 opacity-0 transition hover:text-rose-400 group-hover:opacity-100"
                >
                  🗑
                </button>
              )}
            </p>
          ),
        )}
        <div ref={bottomRef} />
      </div>
      {error && <p className="px-4 pb-2 text-xs text-rose-400">{error}</p>}
      <form onSubmit={submit} className="flex gap-2 border-t border-slate-800 p-3">
        <input
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={500}
          disabled={disabled}
          placeholder="Message the room…"
          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-indigo-500 disabled:opacity-50"
        />
        <button
          disabled={disabled || !body.trim()}
          className="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </section>
  );
}
