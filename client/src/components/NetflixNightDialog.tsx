import { useEffect, useState } from 'react';
import type { NetflixCodeResult } from '@viberooms/shared';
import Dialog from './ui/Dialog';

type Props = {
  open: boolean;
  onClose: () => void;
  roomId: string;
  roomName: string;
  onRequestCode: (roomId: string) => Promise<NetflixCodeResult>;
};

export function formatNetflixCode(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

export function publicHttpsUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function formatRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export default function NetflixNightDialog({
  open,
  onClose,
  roomId,
  roomName,
  onRequestCode,
}: Props) {
  const extensionZipUrl = publicHttpsUrl(import.meta.env.VITE_EXTENSION_ZIP_URL?.trim());
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setCode(null);
    setExpiresAt(null);
    setCopied(false);
    onRequestCode(roomId)
      .then((result) => {
        if (cancelled) return;
        if (!result.ok || !result.code || !result.expiresAt) {
          setError(result.error ?? 'Could not create a pairing code. Try again.');
          return;
        }
        setCode(result.code);
        setExpiresAt(result.expiresAt);
        setNow(Date.now());
      })
      .catch(() => {
        if (!cancelled) setError('Could not create a pairing code. Try again.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, roomId, attempt, onRequestCode]);

  useEffect(() => {
    if (!open || !expiresAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [open, expiresAt]);

  const remainingMs = expiresAt ? Math.max(0, expiresAt - now) : 0;
  const expired = Boolean(code && expiresAt && remainingMs <= 0);

  async function copyCode() {
    if (!code || expired) return;
    try {
      await navigator.clipboard?.writeText(formatNetflixCode(code));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  function requestNewCode() {
    setAttempt((value) => value + 1);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Netflix night"
      subtitle="Watch Netflix in sync from this private room."
    >
      <div className="space-y-4 text-sm">
        <section className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
          <div className="mb-3">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">
              VibeRooms for Netflix
            </p>
            <h3 className="mt-1 font-display text-lg font-semibold text-ink">
              Get the browser extension
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Install once, then pair here with the one-time code below.
            </p>
          </div>
          <div>
            {extensionZipUrl ? (
              <a
                href={extensionZipUrl}
                target="_blank"
                rel="noreferrer"
                download
                className="btn btn-secondary btn-sm justify-center"
              >
                Download ZIP
              </a>
            ) : (
              <button type="button" disabled className="btn btn-primary btn-sm justify-center">
                Download ZIP · coming soon
              </button>
            )}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-muted">
            For Chrome and other Chromium browsers, unzip the file, open your browser’s extensions
            page, enable developer mode, then choose{' '}
            <span className="font-medium text-ink">Load unpacked</span>. Firefox needs a separately
            signed add-on.
          </p>
        </section>

        <p className="text-muted">
          Open <span className="font-medium text-ink">{roomName}</span> on Netflix with the Netflix
          Sync extension. Chat moves to the Netflix overlay; voice stays in this VibeRooms tab.
        </p>

        {loading && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-line bg-surface-2 px-4 py-3 text-muted"
          >
            <span className="h-2 w-2 animate-pulse rounded-full bg-accent" aria-hidden="true" />
            Creating a pairing code…
          </div>
        )}

        {!loading && error && (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-xl border border-danger/40 bg-danger-soft px-4 py-3 text-danger"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={requestNewCode}
              className="btn btn-secondary btn-sm self-start"
            >
              Try again
            </button>
          </div>
        )}

        {!loading && !error && code && expiresAt && (
          <div className="rounded-xl border border-line bg-surface-2 p-4">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-faint">
              Pairing code
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <output
                aria-label="Netflix pairing code"
                className={`font-mono text-[1.75rem] font-semibold tracking-[0.18em] text-ink ${
                  expired ? 'line-through opacity-50' : ''
                }`}
              >
                {formatNetflixCode(code)}
              </output>
              <button
                type="button"
                onClick={() => void copyCode()}
                disabled={expired}
                className="btn btn-secondary btn-sm"
              >
                {copied ? 'Copied!' : 'Copy code'}
              </button>
            </div>
            <p className="mt-2 text-xs text-muted" aria-live="polite">
              {expired
                ? 'This code expired. Generate a new one to pair.'
                : `Single use · expires in ${formatRemaining(remainingMs)}`}
            </p>
          </div>
        )}

        <ol className="list-decimal space-y-1.5 pl-5 text-muted marker:font-semibold marker:text-accent">
          <li>
            Install the <span className="font-medium text-ink">Netflix Sync</span> extension in
            Chrome, Edge, or Firefox.
          </li>
          <li>Open Netflix, start the movie or episode you want, then click the extension icon.</li>
          <li>Enter this code and press play. Everyone paired can pause or seek together.</li>
        </ol>

        {code && (
          <p className="text-xs text-faint">
            Private rooms only. Codes are one-time and last 10 minutes. No VibeRooms password or
            open VibeRooms tab needed after pairing.
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {code && (
            <button
              type="button"
              onClick={requestNewCode}
              disabled={loading}
              className="btn btn-secondary btn-sm"
            >
              New code
            </button>
          )}
          <button type="button" onClick={onClose} className="btn btn-primary btn-sm">
            Done
          </button>
        </div>
      </div>
    </Dialog>
  );
}
