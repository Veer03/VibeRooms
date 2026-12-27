/**
 * Optional per-site access for VibeRooms Sync. The extension only runs on
 * netflix.com out of the box; every other site is enabled explicitly by the
 * user through the browser's host-permission prompt.
 */

export const BUILTIN_SITE_ORIGIN = 'https://www.netflix.com';
export const EMBEDDED_PLAYERS_STORAGE_KEY = 'viberooms.embeddedPlayers.v1';

export type SiteActionResult = {
  ok: boolean;
  error: string | null;
};

type EmbeddedPlayerLinks = Record<string, string[]>;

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

// Track which site embedded each player origin so disabling a site can also
// clean up player permissions that were only granted for that site.
function sanitizeOrigins(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const origins = new Set<string>();
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const origin = parseSiteOrigin(value);
    if (origin) origins.add(origin);
  }
  return [...origins];
}

function readEmbeddedPlayerLinks(): Promise<EmbeddedPlayerLinks> {
  return new Promise((resolve) => {
    try {
      const area = chrome.storage?.local;
      if (!area) {
        resolve({});
        return;
      }
      area.get(EMBEDDED_PLAYERS_STORAGE_KEY, (items) => {
        void lastErrorMessage();
        const raw = items?.[EMBEDDED_PLAYERS_STORAGE_KEY];
        const links: EmbeddedPlayerLinks = {};
        if (raw && typeof raw === 'object') {
          for (const [player, parents] of Object.entries(raw as Record<string, unknown>)) {
            const playerOrigin = parseSiteOrigin(player);
            if (!playerOrigin) continue;
            const validParents = sanitizeOrigins(parents).filter((parent) => parent !== playerOrigin);
            if (validParents.length > 0) links[playerOrigin] = validParents;
          }
        }
        resolve(links);
      });
    } catch {
      resolve({});
    }
  });
}

function writeEmbeddedPlayerLinks(links: EmbeddedPlayerLinks): Promise<void> {
  return new Promise((resolve) => {
    try {
      const area = chrome.storage?.local;
      if (!area) {
        resolve();
        return;
      }
      area.set({ [EMBEDDED_PLAYERS_STORAGE_KEY]: links }, () => {
        void lastErrorMessage();
        resolve();
      });
    } catch {
      resolve();
    }
  });
}

async function addEmbeddedPlayerLink(playerOrigin: string, parentOrigin: string): Promise<void> {
  const links = await readEmbeddedPlayerLinks();
  const parents = new Set(links[playerOrigin] ?? []);
  parents.add(parentOrigin);
  links[playerOrigin] = [...parents];
  await writeEmbeddedPlayerLinks(links);
}

async function removeEmbeddedPlayerLink(playerOrigin: string, parentOrigin: string): Promise<void> {
  const links = await readEmbeddedPlayerLinks();
  if (!(playerOrigin in links)) return;
  const remaining = (links[playerOrigin] ?? []).filter((parent) => parent !== parentOrigin);
  if (remaining.length > 0) links[playerOrigin] = remaining;
  else delete links[playerOrigin];
  await writeEmbeddedPlayerLinks(links);
}

/** Promote an origin enabled directly as a site so disabling parents leaves it on. */
async function forgetEmbeddedPlayerOrigin(origin: string): Promise<void> {
  const links = await readEmbeddedPlayerLinks();
  if (!(origin in links)) return;
  delete links[origin];
  await writeEmbeddedPlayerLinks(links);
}

/**
 * Remove `roots` from the embedded-player link map and collect player origins
 * that no longer have any enabled parent site.
 */
async function detachDisabledOrigins(
  roots: string[],
): Promise<{ dependents: string[] }> {
  const links = await readEmbeddedPlayerLinks();
  const dependents: string[] = [];
  const queue = [...roots];
  const visited = new Set<string>();
  while (queue.length > 0) {
    const current = queue.shift() as string;
    if (visited.has(current)) continue;
    visited.add(current);
    delete links[current];
    for (const [playerOrigin, parents] of Object.entries(links)) {
      if (!parents.includes(current)) continue;
      const remaining = parents.filter((parent) => parent !== current);
      if (remaining.length === 0) {
        delete links[playerOrigin];
        dependents.push(playerOrigin);
        queue.push(playerOrigin);
      } else {
        links[playerOrigin] = remaining;
      }
    }
  }
  await writeEmbeddedPlayerLinks(links);
  return { dependents };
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

function registerScriptVariant(
  script: chrome.scripting.RegisteredContentScript,
): Promise<SiteActionResult> {
  return new Promise((resolve) => {
    try {
      chrome.scripting.registerContentScripts([script], () => {
        const error = lastErrorMessage();
        resolve(error ? { ok: false, error } : { ok: true, error: null });
      });
    } catch (error) {
      resolve({ ok: false, error: errorMessage(error) });
    }
  });
}

export async function registerSiteScript(origin: string): Promise<SiteActionResult> {
  const id = siteScriptId(origin);
  const existing = await getRegisteredSiteScripts();
  const current = existing.find((script) => script.id === id);
  if (current?.allFrames === true) return { ok: true, error: null };
  if (current) {
    const unregistered = await unregisterSiteScript(origin);
    if (!unregistered.ok) return unregistered;
  }

  const base: chrome.scripting.RegisteredContentScript = {
    id,
    matches: [sitePermissionPattern(origin)],
    js: ['content.js'],
    runAt: 'document_idle',
    persistAcrossSessions: true,
    allFrames: true,
  };
  const withFallback = await registerScriptVariant({ ...base, matchOriginAsFallback: true });
  if (withFallback.ok) return withFallback;

  // Older engines may reject matchOriginAsFallback; allFrames still works.
  const withoutFallback = await registerScriptVariant(base);
  if (withoutFallback.ok) return withoutFallback;

  // The background worker may have won a race and registered the same id.
  const latest = await getRegisteredSiteScripts();
  if (latest.some((script) => script.id === id && script.allFrames === true)) {
    return { ok: true, error: null };
  }
  return withoutFallback;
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

export function injectSiteContentScript(
  tabId: number,
  options: { allFrames?: boolean } = {},
): Promise<SiteActionResult> {
  const allFrames = options.allFrames ?? true;
  return new Promise((resolve) => {
    try {
      chrome.scripting.executeScript(
        { target: { tabId, allFrames }, files: ['content.js'] },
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
  await forgetEmbeddedPlayerOrigin(origin);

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
        error: `Enabled, but reload this page to load chat and sync (${injected.error}).`,
      };
    }
  }
  return { ok: true, error: null };
}

/**
 * Enable a cross-origin embedded player found inside a parent site. The player
 * origin gets its own host permission, all-frames registration, and link back
 * to the parent so disabling the parent can clean it up again.
 */
export async function enableEmbeddedPlayerAccess(
  playerOrigin: string,
  context: { parentOrigin: string; tabId?: number; standalone?: boolean },
): Promise<SiteActionResult> {
  const player = parseSiteOrigin(playerOrigin);
  const parent = parseSiteOrigin(context.parentOrigin);
  if (!player || !parent) return { ok: false, error: 'Could not read that player site.' };
  if (isBuiltinSite(player)) return { ok: true, error: null };

  const standalone = context.standalone === true;
  // This runs from the popup's click handler. Start the link write without
  // awaiting so the background worker can find parent tabs if the permission
  // prompt closes the popup, then request permission synchronously so Chrome
  // still sees the click's user gesture.
  const linkPromise = standalone
    ? Promise.resolve()
    : addEmbeddedPlayerLink(player, parent);
  const permission = await requestSitePermission(player);
  if (!permission.ok) {
    if (!standalone) {
      await linkPromise;
      await removeEmbeddedPlayerLink(player, parent);
    }
    return permission;
  }
  await linkPromise;

  const registered = await registerSiteScript(player);
  if (!registered.ok) {
    if (!standalone) await removeEmbeddedPlayerLink(player, parent);
    await removeSitePermission(player);
    return registered;
  }

  if (context.tabId !== undefined) {
    const injected = await injectSiteContentScript(context.tabId);
    if (!injected.ok) {
      return {
        ok: false,
        error: `Player enabled, but reload this page to load sync (${injected.error}).`,
      };
    }
  }
  return { ok: true, error: null };
}

async function disableOrigins(
  roots: string[],
  options: { removeRootPermission: boolean },
): Promise<SiteActionResult> {
  const { dependents } = await detachDisabledOrigins(roots);
  const targets = [...roots, ...dependents];
  let firstError: SiteActionResult | null = null;
  const seen = new Set<string>();
  for (const origin of targets) {
    if (seen.has(origin) || isBuiltinSite(origin)) continue;
    seen.add(origin);
    const isRoot = roots.includes(origin);
    const unregistered = await unregisterSiteScript(origin);
    if (!unregistered.ok && !firstError) firstError = unregistered;
    if (isRoot && !options.removeRootPermission) continue;
    const removed = await removeSitePermission(origin);
    if (
      !removed.ok &&
      removed.error !== 'Site access could not be removed.' &&
      !firstError
    ) {
      firstError = removed;
    }
  }
  return firstError ?? { ok: true, error: null };
}

export async function disableSiteAccess(origin: string): Promise<SiteActionResult> {
  return disableOrigins([origin], { removeRootPermission: true });
}

/** Background cleanup after the browser already revoked a site's permission. */
export async function forgetSiteAccess(origin: string): Promise<SiteActionResult> {
  return disableOrigins([origin], { removeRootPermission: false });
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
  // For embedded players, also revisit tabs of the parent site(s).
  const links = await readEmbeddedPlayerLinks();
  const parents = links[origin] ?? [];
  const tabIds = new Set<number>();
  for (const candidate of [origin, ...parents]) {
    const tabs = await querySiteTabs(candidate);
    for (const tab of tabs) {
      if (typeof tab.id === 'number') tabIds.add(tab.id);
    }
  }
  for (const tabId of tabIds) {
    await injectSiteContentScript(tabId);
  }
  return { ok: true, error: null };
}
