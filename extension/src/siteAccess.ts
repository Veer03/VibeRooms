/**
 * Optional per-site access for VibeRooms Sync. The extension only runs on
 * netflix.com out of the box; every other site is enabled explicitly by the
 * user through the browser's host-permission prompt.
 */

export const BUILTIN_SITE_ORIGIN = 'https://www.netflix.com';

export type SiteActionResult = {
  ok: boolean;
  error: string | null;
};

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : 'Something went wrong.';
}

function lastErrorMessage(): string | null {
  try {
    return chrome.runtime.lastError?.message ?? null;
  } catch {
    return null;
  }
}

/** Parse a pasted URL (or bare hostname) into an http(s) origin. */
export function parseSiteOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed.replace(/^\/+/, '')}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (!url.hostname || url.hostname.includes('*') || url.username || url.password) return null;
  return url.origin;
}

export function isBuiltinSite(origin: string | null): boolean {
  return origin === BUILTIN_SITE_ORIGIN;
}

/** Hostname (with port, when present) shown in the popup. */
export function siteLabel(origin: string): string {
  try {
    return new URL(origin).host;
  } catch {
    return origin;
  }
}

/**
 * Match patterns intentionally omit the port: Firefox doesn't support ports in
 * match patterns, and Chrome otherwise ignores ports when matching anyway.
 */
export function sitePermissionPattern(origin: string): string {
  const url = new URL(origin);
  return `${url.protocol}//${url.hostname}/*`;
}

/** Extract the site origin from a single-origin match pattern. */
export function siteOriginFromPattern(pattern: string): string | null {
  const match = /^(https?:\/\/[^/]+)\/\*$/i.exec(pattern.trim());
  if (!match?.[1]) return null;
  return parseSiteOrigin(match[1]);
}

function fnv1a(value: string, seed: number): string {
  let hash = seed >>> 0;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

/** Stable, valid content-script id for a site's match pattern. */
export function siteScriptId(origin: string): string {
  const pattern = sitePermissionPattern(origin);
  return `vrsite-${fnv1a(pattern, 0x811c9dc5)}-${fnv1a(pattern, 0x9e3779b9)}`;
}

export function hasSitePermission(origin: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      chrome.permissions.contains({ origins: [sitePermissionPattern(origin)] }, (granted) => {
        void lastErrorMessage();
        resolve(Boolean(granted));
      });
    } catch {
      resolve(false);
    }
  });
}

export function requestSitePermission(origin: string): Promise<SiteActionResult> {
  return new Promise((resolve) => {
    try {
      chrome.permissions.request({ origins: [sitePermissionPattern(origin)] }, (granted) => {
        const error = lastErrorMessage();
        if (error) {
          resolve({ ok: false, error });
          return;
        }
        if (!granted) {
          resolve({ ok: false, error: 'Site access was not granted.' });
          return;
        }
        resolve({ ok: true, error: null });
      });
    } catch (error) {
      resolve({ ok: false, error: errorMessage(error) });
    }
  });
}

export function removeSitePermission(origin: string): Promise<SiteActionResult> {
  return new Promise((resolve) => {
    try {
      chrome.permissions.remove({ origins: [sitePermissionPattern(origin)] }, (removed) => {
        const error = lastErrorMessage();
        if (error) {
          resolve({ ok: false, error });
          return;
        }
        if (!removed) {
          resolve({ ok: false, error: 'Site access could not be removed.' });
          return;
        }
        resolve({ ok: true, error: null });
      });
    } catch (error) {
      resolve({ ok: false, error: errorMessage(error) });
    }
  });
}

function getRegisteredSiteScripts(): Promise<chrome.scripting.RegisteredContentScript[]> {
  return new Promise((resolve) => {
    try {
      chrome.scripting.getRegisteredContentScripts({}, (scripts) => {
        void lastErrorMessage();
        resolve(Array.isArray(scripts) ? scripts : []);
      });
    } catch {
      resolve([]);
    }
  });
}

export async function registerSiteScript(origin: string): Promise<SiteActionResult> {
  const id = siteScriptId(origin);
  const existing = await getRegisteredSiteScripts();
  if (existing.some((script) => script.id === id)) return { ok: true, error: null };

  return new Promise((resolve) => {
    try {
      chrome.scripting.registerContentScripts(
        [
          {
            id,
            matches: [sitePermissionPattern(origin)],
            js: ['content.js'],
            runAt: 'document_idle',
            persistAcrossSessions: true,
          },
        ],
        () => {
          const error = lastErrorMessage();
          resolve(error ? { ok: false, error } : { ok: true, error: null });
        },
      );
    } catch (error) {
      resolve({ ok: false, error: errorMessage(error) });
    }
  });
}

export function unregisterSiteScript(origin: string): Promise<SiteActionResult> {
  return new Promise((resolve) => {
    try {
      chrome.scripting.unregisterContentScripts({ ids: [siteScriptId(origin)] }, () => {
        const error = lastErrorMessage();
        resolve(error ? { ok: false, error } : { ok: true, error: null });
      });
    } catch (error) {
      resolve({ ok: false, error: errorMessage(error) });
    }
  });
}

function querySiteTabs(origin: string): Promise<chrome.tabs.Tab[]> {
  return new Promise((resolve) => {
    try {
      chrome.tabs.query({ url: [sitePermissionPattern(origin)] }, (tabs) => {
        void lastErrorMessage();
        resolve(Array.isArray(tabs) ? tabs : []);
      });
    } catch {
      resolve([]);
    }
  });
}

export function injectSiteContentScript(tabId: number): Promise<SiteActionResult> {
  return new Promise((resolve) => {
    try {
      chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] }, () => {
        const error = lastErrorMessage();
        resolve(error ? { ok: false, error } : { ok: true, error: null });
      });
    } catch (error) {
      resolve({ ok: false, error: errorMessage(error) });
    }
  });
}

/**
 * Ask for host access, persist the content-script registration, and inject
 * into the current tab (when the newly enabled site is the one on screen).
 */
export async function enableSiteAccess(
  origin: string,
  current?: { tabId?: number; tabOrigin?: string | null },
): Promise<SiteActionResult> {
  const permission = await requestSitePermission(origin);
  if (!permission.ok) return permission;

  const registered = await registerSiteScript(origin);
  if (!registered.ok) {
    await removeSitePermission(origin);
    return registered;
  }

  const targetPattern = sitePermissionPattern(origin);
  if (
    current?.tabId !== undefined &&
    current.tabOrigin &&
    sitePermissionPattern(current.tabOrigin) === targetPattern
  ) {
    const injected = await injectSiteContentScript(current.tabId);
    if (!injected.ok) {
      return {
        ok: false,
        error: `Enabled, but reload this page to load the overlay (${injected.error}).`,
      };
    }
  }
  return { ok: true, error: null };
}

export async function disableSiteAccess(origin: string): Promise<SiteActionResult> {
  const unregistered = await unregisterSiteScript(origin);
  const removed = await removeSitePermission(origin);
  if (!unregistered.ok) return unregistered;
  if (!removed.ok && removed.error !== 'Site access could not be removed.') return removed;
  return { ok: true, error: null };
}

/** Repair the registration if the permission is granted but the script is missing. */
export async function ensureSiteScript(origin: string): Promise<SiteActionResult> {
  return registerSiteScript(origin);
}

/**
 * Finish enabling a site after the browser grants its host permission. This
 * also runs from the background worker because the permission prompt can
 * close the action popup before its request callback resumes.
 */
export async function activateGrantedSite(origin: string): Promise<SiteActionResult> {
  if (isBuiltinSite(origin)) return { ok: true, error: null };
  const registered = await ensureSiteScript(origin);
  if (!registered.ok) return registered;

  // Open tabs are best-effort; persisted registration covers future loads.
  const tabs = await querySiteTabs(origin);
  for (const tab of tabs) {
    if (typeof tab.id === 'number') await injectSiteContentScript(tab.id);
  }
  return { ok: true, error: null };
}
