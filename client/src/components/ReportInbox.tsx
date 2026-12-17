import { useState } from 'react';
import type { Report } from '@viberooms/shared';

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

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900">
      <button
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between border-b border-slate-800 px-4 py-3 text-left"
      >
        <span className="text-sm font-semibold uppercase tracking-wider text-slate-400">
          Reports ({reports.length})
        </span>
        <span className="text-xs text-slate-500">{expanded ? 'Hide' : 'Show'}</span>
      </button>
      {expanded && (
        <>
          {reports.length === 0 ? (
            <p className="px-4 py-4 text-sm text-slate-500">No open reports.</p>
          ) : (
            <ul className="max-h-72 divide-y divide-slate-800/60 overflow-y-auto">
              {reports.map((report) => (
                <li key={report.id} className="px-4 py-2.5 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-slate-200">
                        <span className="font-semibold text-amber-300">{report.reporterNickname}</span>{' '}
                        reported a {report.targetType}
                      </p>
                      <p className="mt-0.5 break-words text-xs text-slate-400">{report.reason}</p>
                      <p className="mt-1 text-[11px] text-slate-600">
                        {timeLabel(report.createdAt)} · id {report.targetId.slice(0, 10)}
                      </p>
                    </div>
                    <button
                      onClick={() => onDismiss(report.id)}
                      className="shrink-0 rounded border border-slate-700 px-2 py-0.5 text-[11px] text-slate-300 hover:border-emerald-500"
                    >
                      Dismiss
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
