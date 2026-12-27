import { useState, type ReactNode } from 'react';
import { EXTENSION_VERSION, EXTENSION_ZIP_FILENAME } from '../lib/extensionDownload';
import Icon from './ui/Icon';
import SegmentedControl, { type SegmentItem } from './ui/SegmentedControl';

type BrowserFamily = 'chromium' | 'firefox';

const BROWSER_TABS: readonly SegmentItem<BrowserFamily>[] = [
  { id: 'chromium', label: 'Chrome / Edge / Brave' },
  { id: 'firefox', label: 'Firefox' },
];

function detectBrowserFamily(): BrowserFamily {
  if (typeof navigator === 'undefined') return 'chromium';
  return /firefox\//i.test(navigator.userAgent) ? 'firefox' : 'chromium';
}

function Code({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-[0.72rem] text-ink">
      {children}
    </code>
  );
}

/** Shared download anchor so the ZIP can be saved straight from the guide too. */
export function DownloadZipLink({ href }: { href: string }) {
  // Hosted overrides may be cross-origin, where browsers ignore `download` and
  // would navigate this tab away from the room; bundled ZIPs download in place.
  const external = /^https?:\/\//i.test(href);
  return (
    <a
      href={href}
      download={EXTENSION_ZIP_FILENAME}
      target={external ? '_blank' : undefined}
      rel={external ? 'noreferrer' : undefined}
      className="btn btn-primary btn-sm"
    >
      <Icon name="download" size={15} />
      Download ZIP
    </a>
  );
}

/**
 * Free sideload instructions for the VibeRooms Sync extension. A ZIP avoids
 * the paid Chrome Web Store listing and works in Chromium browsers and Firefox
 * (desktop) without an account.
 */
export default function NetflixSyncInstallGuide({ zipHref }: { zipHref: string }) {
  const [family, setFamily] = useState<BrowserFamily>(detectBrowserFamily);

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <DownloadZipLink href={zipHref} />
          <span className="text-xs text-faint">
            v{EXTENSION_VERSION} · free, no store account or fee
          </span>
        </div>
        <div className="mt-2 space-y-1.5 text-xs leading-relaxed text-muted">
          <p>Desktop only: Chrome, Edge, Brave, Opera, Vivaldi, and Firefox.</p>
          <p>Netflix works automatically. Other sites are opt-in from the popup.</p>
          <p>Mobile browsers can&apos;t load extensions.</p>
        </div>
        <div className="mt-2 space-y-1.5 text-xs leading-relaxed text-muted">
          <p>
            Always downloads the latest version (currently{' '}
            <strong className="font-medium text-ink">v{EXTENSION_VERSION}</strong>).
          </p>
          <p>
            Already set up? Unzip the new ZIP over the folder and click{' '}
            <strong className="font-medium text-ink">Reload</strong> on your extensions page.
            Pairing stays.
          </p>
          <p>The popup shows your version and flags updates.</p>
        </div>
      </section>

      <SegmentedControl
        role="tablist"
        ariaLabel="Choose your browser"
        idPrefix="install-browser"
        items={BROWSER_TABS}
        value={family}
        onChange={setFamily}
        stretch
      />

      {family === 'chromium' ? (
        <section
          id="install-browser-panel-chromium"
          role="tabpanel"
          aria-labelledby="install-browser-tab-chromium"
          className="rounded-2xl border border-line bg-bg/50 p-4"
        >
          <h3 className="vr-panel-title">Chrome, Edge, Brave, or Opera</h3>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-muted marker:font-semibold marker:text-accent">
            <li>
              Unzip <Code>{EXTENSION_ZIP_FILENAME}</Code> and keep the folder.
            </li>
            <li>
              Open <Code>chrome://extensions</Code>. Edge uses <Code>edge://extensions</Code>, Brave{' '}
              <Code>brave://extensions</Code>, Opera <Code>opera://extensions</Code>.
            </li>
            <li>
              Turn on <strong className="font-medium text-ink">Developer mode</strong>.
            </li>
            <li>
              Click <strong className="font-medium text-ink">Load unpacked</strong> and choose the
              folder.
            </li>
            <li>
              Pin <strong className="font-medium text-ink">VibeRooms Sync</strong> from the
              puzzle-piece menu.
            </li>
            <li>
              For a newer version, unzip over the same folder and click{' '}
              <strong className="font-medium text-ink">Reload</strong>. Pairing stays.
            </li>
          </ol>
          <p className="mt-2 text-[11px] leading-relaxed text-faint">
            Chrome may warn about developer mode and label the extension as unpacked. That&apos;s
            normal. Don&apos;t click Disable, and keep the folder in place.
          </p>
        </section>
      ) : (
        <section
          id="install-browser-panel-firefox"
          role="tabpanel"
          aria-labelledby="install-browser-tab-firefox"
          className="rounded-2xl border border-line bg-bg/50 p-4"
        >
          <h3 className="vr-panel-title">Firefox</h3>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-muted marker:font-semibold marker:text-accent">
            <li>
              Unzip <Code>{EXTENSION_ZIP_FILENAME}</Code> and keep the folder.
            </li>
            <li>
              Open <Code>about:debugging#/runtime/this-firefox</Code>.
            </li>
            <li>
              Click <strong className="font-medium text-ink">Load Temporary Add-on…</strong> and
              choose <Code>manifest.json</Code>.
            </li>
            <li>
              Pin <strong className="font-medium text-ink">VibeRooms Sync</strong> from the
              extensions menu.
            </li>
            <li>
              For a newer version, unzip over the folder and click{' '}
              <strong className="font-medium text-ink">Reload</strong> next to the add-on. Pairing
              stays.
            </li>
          </ol>
          <p className="mt-2 text-[11px] leading-relaxed text-faint">
            Firefox clears temporary add-ons on restart. For a permanent free install, use the
            addons.mozilla.org listing when live — or Developer Edition / Nightly with signature
            checks off.
          </p>
        </section>
      )}

      <section className="rounded-2xl border border-line bg-bg/50 p-4">
        <h3 className="vr-panel-title">Then pair in this room</h3>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-muted marker:font-semibold marker:text-accent">
          <li>Open Netflix or a site you enable, then start a movie or episode.</li>
          <li>
            Click the <strong className="font-medium text-ink">VibeRooms Sync</strong> icon, enter
            this room&apos;s 8-character code, and press{' '}
            <strong className="font-medium text-ink">Pair</strong>.
          </li>
          <li>
            Open the VibeRooms Sync launcher for chat and sync status. Keep the VibeRooms tab open
            for voice; chat and playback keep working if you close it.
          </li>
        </ol>
        <div className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-faint">
          <p>
            Other sites are opt-in: click <strong>Enable on this site</strong> in the popup, or
            paste a link under <strong>Enable a different site…</strong>.
          </p>
          <p>
            Your browser asks you to confirm access for that site only. Embedded iframe players
            appear in an <strong>Embedded player</strong> card in the popup to enable that player
            origin too.
          </p>
        </div>
      </section>
    </div>
  );
}
