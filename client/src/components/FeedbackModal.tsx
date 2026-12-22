import { useEffect, useId, useState, type FormEvent } from 'react';
import Dialog from './ui/Dialog';
import Icon from './ui/Icon';
import SegmentedControl, { type SegmentItem } from './ui/SegmentedControl';
import { getGuest } from '../lib/guest';
import {
  FEEDBACK_MAX_MESSAGE,
  FEEDBACK_MIN_MESSAGE,
  feedbackCooldownRemaining,
  formatCooldown,
  submitFeedback,
  validateFeedback,
  type FeedbackCategory,
} from '../lib/feedback';

export type FeedbackRoomContext = {
  roomId: string | null;
  currentTrack: string | null;
};

type Props = {
  open: boolean;
  onClose: () => void;
  initialCategory?: FeedbackCategory;
  roomContext: FeedbackRoomContext;
  onResult: (kind: 'success' | 'error', text: string) => void;
};

const CATEGORY_ITEMS: SegmentItem<FeedbackCategory>[] = [
  { id: 'bug', label: 'Bug', icon: <Icon name="flag" size={13} /> },
  { id: 'feature', label: 'Feature', icon: <Icon name="sparkles" size={13} /> },
  { id: 'other', label: 'Other', icon: <Icon name="send" size={13} /> },
];

const PLACEHOLDERS: Record<FeedbackCategory, string> = {
  bug: 'What went wrong? Include the steps you took and what you expected.',
  feature: 'What would make VibeRooms better?',
  other: 'Tell us what’s on your mind.',
};

/**
 * Lightweight feedback / bug report form. It talks only to Supabase's REST
 * endpoint for the insert-only `feedback` table — no socket traffic and no
 * public feed. Room and track context are attached only when present and
 * checked by the guest.
 */
export default function FeedbackModal({
  open,
  onClose,
  initialCategory = 'bug',
  roomContext,
  onResult,
}: Props) {
  const messageId = useId();
  const messageErrorId = useId();
  const [category, setCategory] = useState<FeedbackCategory>(initialCategory);
  const [message, setMessage] = useState('');
  const [includeRoom, setIncludeRoom] = useState(true);
  const [includeTrack, setIncludeTrack] = useState(true);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (!open) return;
    setCategory(initialCategory);
    setMessage('');
    setIncludeRoom(true);
    setIncludeTrack(true);
    setFieldError(null);
    setError(null);
    setSubmitting(false);
  }, [open, initialCategory]);

  useEffect(() => {
    if (!open) return;
    const update = () => setCooldown(feedbackCooldownRemaining());
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [open]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const draft = {
      category,
      message,
      roomId: includeRoom ? roomContext.roomId : null,
      currentTrack: includeTrack ? roomContext.currentTrack : null,
    };
    const validation = validateFeedback(draft);
    if (!validation.ok) {
      const first =
        validation.errors.message ??
        validation.errors.category ??
        validation.errors.roomId ??
        validation.errors.currentTrack ??
        'Check your feedback and try again.';
      setFieldError(validation.errors.message ?? null);
      setError(first);
      onResult('error', first);
      return;
    }

    setFieldError(null);
    setError(null);
    setSubmitting(true);
    const result = await submitFeedback({
      ...validation.value,
      sessionId: getGuest().id,
      userId: null,
    });
    setSubmitting(false);

    if (!result.ok) {
      setError(result.error);
      onResult('error', result.error);
      return;
    }

    onResult('success', 'Thanks — your feedback was sent.');
    onClose();
  }

  const showContext = Boolean(roomContext.roomId || roomContext.currentTrack);
  const messageLength = message.length;
  const overLimit = messageLength > FEEDBACK_MAX_MESSAGE;

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="Feedback & bug report"
      subtitle="Tell us what broke or what would make rooms better."
    >
      <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4" noValidate>
        <div>
          <p className="vr-label">Category</p>
          <SegmentedControl
            items={CATEGORY_ITEMS}
            value={category}
            onChange={setCategory}
            ariaLabel="Feedback category"
            stretch
            disabled={submitting}
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-3">
            <label htmlFor={messageId} className="vr-label !mb-0">
              Message
            </label>
            <span
              className={`text-[0.7rem] tabular-nums ${overLimit ? 'text-danger' : 'text-faint'}`}
              aria-hidden="true"
            >
              {messageLength.toLocaleString('en-US')}/{FEEDBACK_MAX_MESSAGE.toLocaleString('en-US')}
            </span>
          </div>
          <textarea
            id={messageId}
            className="input min-h-[8.5rem] resize-y leading-relaxed"
            value={message}
            onChange={(event) => {
              setMessage(event.target.value);
              if (fieldError) setFieldError(null);
              if (error) setError(null);
            }}
            placeholder={PLACEHOLDERS[category]}
            maxLength={FEEDBACK_MAX_MESSAGE}
            disabled={submitting}
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldError ? messageErrorId : undefined}
            required
          />
          <div className="mt-1.5 flex items-start justify-between gap-3">
            {fieldError ? (
              <p id={messageErrorId} role="alert" className="text-xs leading-snug text-danger">
                {fieldError}
              </p>
            ) : (
              <p className="text-xs leading-snug text-faint">
                {FEEDBACK_MIN_MESSAGE}–{FEEDBACK_MAX_MESSAGE.toLocaleString('en-US')} characters.
                Screenshots or links are welcome.
              </p>
            )}
          </div>
        </div>

        {showContext && (
          <fieldset className="rounded-2xl border border-line/80 bg-surface/40 p-3">
            <legend className="vr-label !mb-0 px-1">Attach context (optional)</legend>
            <div className="mt-1 space-y-2">
              {roomContext.roomId && (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl px-1 py-1.5 text-sm transition-colors hover:bg-surface-2/50">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
                    checked={includeRoom}
                    onChange={(event) => setIncludeRoom(event.target.checked)}
                    disabled={submitting}
                  />
                  <span className="min-w-0">
                    <span className="block font-medium leading-snug text-ink">Include room ID</span>
                    <span className="block break-all font-mono text-[0.68rem] leading-snug text-faint">
                      {roomContext.roomId}
                    </span>
                  </span>
                </label>
              )}
              {roomContext.currentTrack && (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl px-1 py-1.5 text-sm transition-colors hover:bg-surface-2/50">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
                    checked={includeTrack}
                    onChange={(event) => setIncludeTrack(event.target.checked)}
                    disabled={submitting}
                  />
                  <span className="min-w-0">
                    <span className="block font-medium leading-snug text-ink">
                      Include current track
                    </span>
                    <span className="block break-words text-[0.72rem] leading-snug text-faint">
                      {roomContext.currentTrack}
                    </span>
                  </span>
                </label>
              )}
            </div>
          </fieldset>
        )}

        {error && !fieldError && (
          <p role="alert" className="rounded-xl border border-danger/35 bg-danger-soft px-3 py-2 text-xs leading-relaxed text-danger">
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-relaxed text-faint">
            {cooldown > 0
              ? `You can send another note in ${formatCooldown(cooldown)}.`
              : 'Goes privately to the team — nothing is posted in rooms.'}
          </p>
          <div className="flex shrink-0 items-center justify-end gap-2">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              <Icon name="send" size={14} />
              {submitting ? 'Sending…' : 'Send feedback'}
            </button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
