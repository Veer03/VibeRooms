import { useState } from 'react';
import type { Report } from '@viberooms/shared';
import Icon from './ui/Icon';
import TactileButton from './ui/TactileButton';

type Props = {
  reports: Report[];
  onDismiss: (reportId: string) => void;
};

function timeLabel(at: number): string {
  const diff = Math.max(0, Date.now() - at);
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  return `${Math.floor(diff / 3_600_000)}h ago`;
}

export default function ReportInbox({ reports, onDismiss }: Props) {
  const [expanded, setExpanded] = useState(true);

  // Quiet inboxes collapse to a single compact line; the toggle only appears
  // when there is something to review.
  if (reports.length === 0) {
    return (
      <section className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-2xl border border-line bg-bg/50 px-4 py-3">
        <h2 className="vr-panel-title inline-flex items-center gap-1.5">
          <Icon name="flag" size={13} className="text-[var(--warn)]" />
          Reports (0)
        </h2>
        <span className="text-sm text-muted">· No open reports.</span>
      </section>
    );
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-bg/50">
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-surface-2/50"
      >
        <span className="vr-panel-title inline-flex items-center gap-1.5">
          <Icon name="flag" size={13} className="text-[var(--warn)]" />
          Reports ({reports.length})
        </span>
        <span className="text-xs text-faint">{expanded ? 'Hide' : 'Show'}</span>
      </button>
      {expanded && (
        <div className="border-t border-line">
          <ul className="max-h-72 divide-y divide-line/60 overflow-y-auto">
            {reports.map((report) => (
              <li key={report.id} className="px-4 py-3 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-ink">
                      <span className="font-semibold text-[var(--warn)]">
                        {report.reporterNickname}
                      </span>{' '}
                      reported a {report.targetType}
                    </p>
                    <p className="mt-0.5 break-words text-xs text-muted">{report.reason}</p>
                    <p className="mt-1 font-mono text-[0.64rem] text-faint">
                      {timeLabel(report.createdAt)} · id {report.targetId.slice(0, 10)}
                    </p>
                  </div>
                  <TactileButton
                    type="button"
                    onClick={() => onDismiss(report.id)}
                    className="btn btn-secondary btn-xs shrink-0"
                  >
                    Dismiss
                  </TactileButton>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
