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
 * Free sideload instructions for the VibeRooms Netflix Sync extension. A ZIP
 * avoids the paid Chrome Web Store listing and works in Chromium browsers and
 * Firefox (desktop) without an account.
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
        <p className="mt-2 text-xs leading-relaxed text-muted">
          Unzip the download, then load the folder in your browser. Works on desktop Chrome, Edge,
          Brave, Opera, Vivaldi, and Firefox. Mobile browsers can&apos;t load extensions.
        </p>
        <p className="mt-2 text-xs leading-relaxed text-muted">
          This button always downloads the latest version (currently{' '}
          <strong className="font-medium text-ink">v{EXTENSION_VERSION}</strong>). Already set up?
          Unzip the new ZIP over the same folder and click{' '}
          <strong className="font-medium text-ink">Reload</strong> on your extensions page — your
          pairing stays. The popup shows your version and tells you when a newer one is ready.
        </p>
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
              Unzip <Code>{EXTENSION_ZIP_FILENAME}</Code> and keep the folder — it contains{' '}
              <Code>manifest.json</Code>.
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
              unzipped folder.
            </li>
            <li>
              Pin <strong className="font-medium text-ink">VibeRooms Netflix Sync</strong> from the
              puzzle-piece menu.
            </li>
            <li>
              For a newer version later, unzip it over the same folder and click{' '}
              <strong className="font-medium text-ink">Reload</strong> on this page. Pairing stays.
            </li>
          </ol>
          <p className="mt-2 text-[11px] leading-relaxed text-faint">
            Chrome may show a &ldquo;developer mode extensions&rdquo; notice at startup and label the
            extension as unpacked. That is normal for sideloaded extensions — don&apos;t click
            Disable, and keep the unzipped folder where it is.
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
              choose <Code>manifest.json</Code> inside the folder.
            </li>
            <li>
              Pin <strong className="font-medium text-ink">VibeRooms Netflix Sync</strong> from the
              extensions menu.
            </li>
            <li>
              For a newer version later, unzip it over the same folder and click{' '}
              <strong className="font-medium text-ink">Reload</strong> next to the add-on. Pairing
              stays.
            </li>
          </ol>
          <p className="mt-2 text-[11px] leading-relaxed text-faint">
            Firefox clears temporary add-ons when it restarts. For a permanent free install, use the
            signed addons.mozilla.org listing when it is live, or load in Firefox Developer Edition
            / Nightly with signature checks disabled.
          </p>
        </section>
      )}

      <section className="rounded-2xl border border-line bg-bg/50 p-4">
        <h3 className="vr-panel-title">Then pair in this room</h3>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-muted marker:font-semibold marker:text-accent">
          <li>Open netflix.com, sign in, and start the movie or episode you want.</li>
          <li>
            Click the <strong className="font-medium text-ink">VibeRooms Netflix Sync</strong> icon,
            enter the 8-character pairing code from this room, and press{' '}
            <strong className="font-medium text-ink">Pair</strong>.
          </li>
          <li>
            Open the VibeRooms launcher on Netflix for chat and sync status. Keep the VibeRooms tab
            open if you want voice — playback and chat keep working after you close it.
          </li>
        </ol>
      </section>
    </div>
  );
}
