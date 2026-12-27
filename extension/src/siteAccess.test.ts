import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  activateGrantedSite,
  BUILTIN_SITE_ORIGIN,
  disableSiteAccess,
  EMBEDDED_PLAYERS_STORAGE_KEY,
  enableEmbeddedPlayerAccess,
  enableSiteAccess,
  ensureSiteScript,
  forgetSiteAccess,
  hasSitePermission,
  isBuiltinSite,
  parseSiteOrigin,
  reconcileEmbeddedPlayerLinks,
  registerSiteScript,
  removeSitePermission,
  requestSitePermission,
  siteLabel,
  siteOriginFromPattern,
  sitePermissionOrigin,
  sitePermissionPattern,
  siteScriptId,
  unregisterSiteScript,
  type SiteActionResult,
} from './siteAccess';

type RegisteredScript = {
  id: string;
  matches: string[];
  js: string[];
  runAt: string;
  persistAcrossSessions: boolean;
  allFrames?: boolean;
  matchOriginAsFallback?: boolean;
};

function flush() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function installChromeMock(options: {
  granted?: boolean;
  grantedOrigins?: string[];
  requestGrant?: boolean;
  removeResult?: boolean;
  lastError?: string | null;
  registered?: RegisteredScript[];
  registerError?: string | null;
  unregisterError?: string | null;
  rejectFallback?: boolean;
  asyncStorage?: boolean;
  tabs?: Array<{ id?: number; url?: string }>;
  storage?: Record<string, unknown>;
}) {
  const grantedPatterns = new Set<string>();
  if (options.granted) grantedPatterns.add(sitePermissionPattern('https://example.com'));
  for (const origin of options.grantedOrigins ?? []) {
    grantedPatterns.add(sitePermissionPattern(origin));
  }

  const state = {
    granted: options.granted ?? false,
    requestGrant: options.requestGrant ?? true,
    requestCalls: [] as string[][],
    removeResult: options.removeResult ?? true,
    removeCalls: [] as string[][],
    registerCalls: [] as RegisteredScript[][],
    unregisterCalls: [] as string[],
    executeCalls: [] as Array<{ target: { tabId: number; allFrames?: boolean }; files: string[] }>,
    tabQueries: [] as Array<{ url?: string[] }>,
    tabs: [...(options.tabs ?? [])],
    registered: [...(options.registered ?? [])],
    storage: { ...(options.storage ?? {}) },
    lastError: options.lastError ?? null,
  };

  const defer = (callback: () => void) => {
    if (options.asyncStorage) setTimeout(callback, 0);
    else callback();
  };

  vi.stubGlobal('chrome', {
    runtime: {
      get lastError() {
        return state.lastError ? { message: state.lastError } : undefined;
      },
    },
    tabs: {
      query: (
        queryInfo: { url?: string[] },
        callback: (tabs: Array<{ id?: number; url?: string }>) => void,
      ) => {
        state.tabQueries.push(queryInfo);
        const patterns = queryInfo.url ?? [];
        callback(
          state.tabs.filter((tab) => {
            const tabOrigin = tab.url ? parseSiteOrigin(tab.url) : null;
            return tabOrigin !== null && patterns.includes(sitePermissionPattern(tabOrigin));
          }),
        );
      },
    },
    permissions: {
      contains: (details: { origins: string[] }, callback: (granted: boolean) => void) => {
        callback(
          details.origins.every((pattern) => grantedPatterns.has(pattern)),
        );
      },
      request: (_details: { origins: string[] }, callback: (granted: boolean) => void) => {
        state.requestCalls.push(_details.origins);
        if (state.requestGrant) {
          for (const pattern of _details.origins) grantedPatterns.add(pattern);
          state.granted = true;
        }
        callback(state.requestGrant);
      },
      remove: (details: { origins: string[] }, callback: (removed: boolean) => void) => {
        state.removeCalls.push(details.origins);
        if (state.removeResult) {
          for (const pattern of details.origins) grantedPatterns.delete(pattern);
          state.granted = false;
        }
        callback(state.removeResult);
      },
    },
    storage: {
      local: {
        get: (key: string, callback: (items: Record<string, unknown>) => void) => {
          const value = state.storage[key];
          defer(() => callback({ [key]: value }));
        },
        set: (items: Record<string, unknown>, callback?: () => void) => {
          Object.assign(state.storage, items);
          defer(() => callback?.());
        },
        remove: (keys: string | string[], callback?: () => void) => {
          for (const key of Array.isArray(keys) ? keys : [keys]) delete state.storage[key];
          defer(() => callback?.());
        },
      },
    },
    scripting: {
      getRegisteredContentScripts: (
        _filter: Record<string, never>,
        callback: (scripts: RegisteredScript[]) => void,
      ) => {
        callback([...state.registered]);
      },
      registerContentScripts: (scripts: RegisteredScript[], callback?: () => void) => {
        state.registerCalls.push(scripts);
        if (options.rejectFallback && scripts[0]?.matchOriginAsFallback) {
          state.lastError = 'Unexpected property: matchOriginAsFallback';
        } else if (options.registerError) {
          state.lastError = options.registerError;
        } else {
          state.registered.push(...scripts);
        }
        callback?.();
        state.lastError = null;
      },
      unregisterContentScripts: (filter: { ids: string[] }, callback?: () => void) => {
        state.unregisterCalls.push(...filter.ids);
        const missing = filter.ids.find(
          (id) => !state.registered.some((script) => script.id === id),
        );
        state.registered = state.registered.filter((script) => !filter.ids.includes(script.id));
        if (options.unregisterError) state.lastError = options.unregisterError;
        else if (missing) state.lastError = `Nonexistent script ID '${missing}'`;
        callback?.();
        state.lastError = null;
      },
      executeScript: (
        injection: { target: { tabId: number; allFrames?: boolean }; files: string[] },
        callback?: () => void,
      ) => {
        state.executeCalls.push({
          target: { ...injection.target },
          files: [...injection.files],
        });
        callback?.();
      },
    },
  });

  return state;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('site access helpers', () => {
  it('parses full links and bare hostnames into http(s) origins', () => {
    expect(parseSiteOrigin('https://Example.com/watch?ep=1#top')).toBe('https://example.com');
    expect(parseSiteOrigin('  http://localhost:8096/web/index.html ')).toBe(
      'http://localhost:8096',
    );
    expect(parseSiteOrigin('example.com/movie')).toBe('https://example.com');
    expect(parseSiteOrigin('//example.com/movie')).toBe('https://example.com');
    expect(parseSiteOrigin('https://user:pass@example.com')).toBeNull();
    expect(parseSiteOrigin('ftp://example.com/file')).toBeNull();
    expect(parseSiteOrigin('javascript:alert(1)')).toBeNull();
    expect(parseSiteOrigin('https://*.example.com/watch')).toBeNull();
    expect(parseSiteOrigin('https://*/*')).toBeNull();
    expect(parseSiteOrigin('chrome://extensions')).toBeNull();
    expect(parseSiteOrigin('')).toBeNull();
  });

  it('builds host-only match patterns and labels', () => {
    expect(siteLabel('http://localhost:8096')).toBe('localhost:8096');
    expect(sitePermissionOrigin('http://localhost:8096')).toBe('http://localhost');
    expect(sitePermissionOrigin('https://example.com')).toBe('https://example.com');
    expect(sitePermissionPattern('http://localhost:8096')).toBe('http://localhost/*');
    expect(sitePermissionPattern('https://example.com')).toBe('https://example.com/*');
    expect(siteOriginFromPattern('https://example.com/*')).toBe('https://example.com');
    expect(siteOriginFromPattern('http://localhost/*')).toBe('http://localhost');
    expect(siteOriginFromPattern('<all_urls>')).toBeNull();
    expect(siteOriginFromPattern('https://*/*')).toBeNull();
    expect(siteOriginFromPattern('*.example.com')).toBeNull();
    expect(isBuiltinSite(BUILTIN_SITE_ORIGIN)).toBe(true);
    expect(isBuiltinSite('https://example.com')).toBe(false);
  });

  it('derives stable, distinct, valid script ids', () => {
    const first = siteScriptId('https://example.com');
    expect(first).toBe(siteScriptId('https://example.com'));
    expect(first).toMatch(/^[a-z0-9-]+$/);
    expect(first).not.toBe(siteScriptId('https://example.org'));
    expect(siteScriptId('http://localhost:8096')).toBe(siteScriptId('http://localhost:5000'));
  });
});

describe('site access chrome wrappers', () => {
  it('checks, requests, and removes host permissions', async () => {
    const state = installChromeMock({ granted: false, requestGrant: true });
    expect(await hasSitePermission('https://example.com')).toBe(false);

    const granted = await requestSitePermission('https://example.com');
    expect(granted).toEqual({ ok: true, error: null });
    expect(await hasSitePermission('https://example.com')).toBe(true);

    const removed = await removeSitePermission('https://example.com');
    expect(removed).toEqual({ ok: true, error: null });
    expect(state.removeCalls).toEqual([['https://example.com/*']]);
    expect(await hasSitePermission('https://example.com')).toBe(false);
  });

  it('reports a denied permission request', async () => {
    installChromeMock({ granted: false, requestGrant: false });
    const result = await requestSitePermission('https://example.com');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('not granted');
  });

  it('surfaces runtime permission errors', async () => {
    const state = installChromeMock({ granted: false });
    state.lastError = 'Not allowed';
    vi.stubGlobal('chrome', {
      ...(globalThis.chrome as unknown as Record<string, unknown>),
      runtime: {
        get lastError() {
          return state.lastError ? { message: state.lastError } : undefined;
        },
      },
    });
    const result = await requestSitePermission('https://example.com');
    expect(result).toEqual({ ok: false, error: 'Not allowed' });
  });

  it('registers a content script once per site and skips existing registrations', async () => {
    const state = installChromeMock({});
    const first = await registerSiteScript('https://example.com');
    expect(first).toEqual({ ok: true, error: null });
    expect(state.registerCalls).toHaveLength(1);
    expect(state.registerCalls[0]?.[0]).toMatchObject({
      id: siteScriptId('https://example.com'),
      matches: ['https://example.com/*'],
      js: ['content.js'],
      runAt: 'document_idle',
      persistAcrossSessions: true,
      allFrames: true,
      matchOriginAsFallback: true,
    });

    const second = await ensureSiteScript('https://example.com');
    expect(second).toEqual({ ok: true, error: null });
    expect(state.registerCalls).toHaveLength(1);
  });

  it('upgrades an older top-frame-only registration to all frames', async () => {
    const state = installChromeMock({
      registered: [
        {
          id: siteScriptId('https://example.com'),
          matches: ['https://example.com/*'],
          js: ['content.js'],
          runAt: 'document_idle',
          persistAcrossSessions: true,
        },
      ],
    });
    const result = await ensureSiteScript('https://example.com');
    expect(result).toEqual({ ok: true, error: null });
    expect(state.unregisterCalls).toEqual([siteScriptId('https://example.com')]);
    expect(state.registerCalls).toHaveLength(1);
    expect(state.registerCalls[0]?.[0]).toMatchObject({
      allFrames: true,
      matchOriginAsFallback: true,
    });
  });

  it('retries without matchOriginAsFallback when the browser rejects it', async () => {
    const state = installChromeMock({ rejectFallback: true });
    const result = await ensureSiteScript('https://example.com');
    expect(result).toEqual({ ok: true, error: null });
    expect(state.registerCalls).toHaveLength(2);
    expect(state.registerCalls[0]?.[0]).toMatchObject({
      allFrames: true,
      matchOriginAsFallback: true,
    });
    expect(state.registerCalls[1]?.[0]).toMatchObject({ allFrames: true });
    expect(state.registerCalls[1]?.[0]?.matchOriginAsFallback).toBeUndefined();
    expect(state.registered[0]).toMatchObject({ allFrames: true });
  });

  it('treats an already-missing script registration as removed but keeps real errors', async () => {
    const state = installChromeMock({});
    const missing = await unregisterSiteScript('https://example.com');
    expect(missing).toEqual({ ok: true, error: null });
    expect(state.unregisterCalls).toEqual([siteScriptId('https://example.com')]);

    const failing = installChromeMock({ unregisterError: 'Permission denied' });
    const failed = await unregisterSiteScript('https://example.com');
    expect(failed).toEqual({ ok: false, error: 'Permission denied' });
    expect(failing.unregisterCalls).toEqual([siteScriptId('https://example.com')]);
  });

  it('activates a newly granted site by registering it and injecting matching open tabs', async () => {
    const state = installChromeMock({
      tabs: [
        { id: 11, url: 'https://example.com/watch' },
        { id: 12, url: 'https://example.com/other' },
        { url: 'https://example.com/no-id' },
        { id: 13, url: 'https://other.example/' },
      ],
    });
    const result = await activateGrantedSite('https://example.com');
    expect(result).toEqual({ ok: true, error: null });
    expect(state.tabQueries).toEqual([{ url: ['https://example.com/*'] }]);
    expect(state.registerCalls).toHaveLength(1);
    expect(state.executeCalls).toEqual([
      { target: { tabId: 11, allFrames: true }, files: ['content.js'] },
      { target: { tabId: 12, allFrames: true }, files: ['content.js'] },
    ]);
  });

  it('injects into open parent tabs when an embedded player permission is granted', async () => {
    const state = installChromeMock({
      storage: {
        [EMBEDDED_PLAYERS_STORAGE_KEY]: { 'https://player.example': ['https://example.com'] },
      },
      tabs: [
        { id: 31, url: 'https://example.com/watch' },
        { id: 32, url: 'https://other.example/' },
      ],
    });
    const result = await activateGrantedSite('https://player.example');
    expect(result).toEqual({ ok: true, error: null });
    expect(state.tabQueries).toEqual([
      { url: ['https://player.example/*'] },
      { url: ['https://example.com/*'] },
    ]);
    expect(state.executeCalls).toEqual([
      { target: { tabId: 31, allFrames: true }, files: ['content.js'] },
    ]);
  });

  it('does not register or inject the built-in Netflix site again', async () => {
    const state = installChromeMock({
      tabs: [{ id: 1, url: 'https://www.netflix.com/browse' }],
    });
    const result = await activateGrantedSite(BUILTIN_SITE_ORIGIN);
    expect(result).toEqual({ ok: true, error: null });
    expect(state.registerCalls).toEqual([]);
    expect(state.executeCalls).toEqual([]);
  });

  it('enables a site, registers it, and injects into the current matching tab', async () => {
    const state = installChromeMock({});
    const result = await enableSiteAccess('https://example.com', {
      tabId: 7,
      tabOrigin: 'https://example.com',
    });
    expect(result).toEqual({ ok: true, error: null });
    expect(state.registerCalls).toHaveLength(1);
    expect(state.executeCalls).toEqual([
      { target: { tabId: 7, allFrames: true }, files: ['content.js'] },
    ]);
  });

  it('does not inject when enabling a site other than the current tab', async () => {
    const state = installChromeMock({});
    const result = await enableSiteAccess('https://example.com', {
      tabId: 7,
      tabOrigin: 'https://other.example',
    });
    expect(result).toEqual({ ok: true, error: null });
    expect(state.executeCalls).toEqual([]);
  });

  it('rolls back the permission when registering the script fails', async () => {
    const state = installChromeMock({ registerError: 'Invalid match pattern' });
    const result = await enableSiteAccess('https://example.com');
    expect(result).toEqual({ ok: false, error: 'Invalid match pattern' });
    expect(state.removeCalls).toHaveLength(1);
  });

  it('returns a reload hint when injection fails after registration', async () => {
    const state = installChromeMock({});
    const originalExecute = (globalThis.chrome as any).scripting.executeScript;
    (globalThis.chrome as any).scripting.executeScript = (
      _injection: unknown,
      callback?: () => void,
    ) => {
      state.lastError = 'Cannot access contents of the page';
      callback?.();
      state.lastError = null;
    };
    const result = await enableSiteAccess('https://example.com', {
      tabId: 7,
      tabOrigin: 'https://example.com',
    });
    expect(result.ok).toBe(false);
    expect(result.error).toContain('reload this page');
    expect(state.registerCalls).toHaveLength(1);
    (globalThis.chrome as any).scripting.executeScript = originalExecute;
  });

  it('disables a site by unregistering its script and removing permission', async () => {
    const state = installChromeMock({ granted: true });
    const result: SiteActionResult = await disableSiteAccess('https://example.com');
    expect(result).toEqual({ ok: true, error: null });
    expect(state.unregisterCalls).toEqual([siteScriptId('https://example.com')]);
    expect(state.removeCalls).toEqual([['https://example.com/*']]);
  });

  it('ignores an already-missing permission when disabling', async () => {
    const state = installChromeMock({ granted: false, removeResult: false });
    const result: SiteActionResult = await disableSiteAccess('https://example.com');
    expect(result).toEqual({ ok: true, error: null });
    expect(state.unregisterCalls).toHaveLength(1);
  });

  it('enables an embedded player origin with all-frames access and injects it', async () => {
    const state = installChromeMock({
      grantedOrigins: ['https://example.com'],
    });
    const result = await enableEmbeddedPlayerAccess('https://player.example', {
      parentOrigin: 'https://example.com',
      tabId: 9,
    });
    expect(result).toEqual({ ok: true, error: null });
    expect(state.registerCalls).toHaveLength(1);
    expect(state.registerCalls[0]?.[0]).toMatchObject({
      id: siteScriptId('https://player.example'),
      matches: ['https://player.example/*'],
      allFrames: true,
      matchOriginAsFallback: true,
    });
    expect(state.executeCalls).toEqual([
      { target: { tabId: 9, allFrames: true }, files: ['content.js'] },
    ]);
    expect(state.storage[EMBEDDED_PLAYERS_STORAGE_KEY]).toEqual({
      'https://player.example': ['https://example.com'],
    });
  });

  it('requests the embedded player permission synchronously before awaiting anything', async () => {
    const state = installChromeMock({
      grantedOrigins: ['https://example.com'],
    });
    const pending = enableEmbeddedPlayerAccess('https://player.example', {
      parentOrigin: 'https://example.com',
      tabId: 9,
    });
    // No await has happened yet: the permission call must already be in flight.
    expect(state.requestCalls).toEqual([['https://player.example/*']]);
    await expect(pending).resolves.toEqual({ ok: true, error: null });
    expect(state.executeCalls).toEqual([
      { target: { tabId: 9, allFrames: true }, files: ['content.js'] },
    ]);
    expect(state.storage[EMBEDDED_PLAYERS_STORAGE_KEY]).toEqual({
      'https://player.example': ['https://example.com'],
    });
  });

  it('drops the link when the embedded player permission is denied', async () => {
    const state = installChromeMock({
      grantedOrigins: ['https://example.com'],
      requestGrant: false,
    });
    const result = await enableEmbeddedPlayerAccess('https://player.example', {
      parentOrigin: 'https://example.com',
      tabId: 9,
    });
    expect(result.ok).toBe(false);
    expect(state.registerCalls).toEqual([]);
    expect(state.executeCalls).toEqual([]);
    expect(state.storage[EMBEDDED_PLAYERS_STORAGE_KEY]).toEqual({});
  });

  it('rolls back permission and link when registering the embedded player fails', async () => {
    const state = installChromeMock({
      grantedOrigins: ['https://example.com'],
      registerError: 'Invalid match pattern',
    });
    const result = await enableEmbeddedPlayerAccess('https://player.example', {
      parentOrigin: 'https://example.com',
      tabId: 9,
    });
    expect(result.ok).toBe(false);
    expect(state.removeCalls).toEqual([['https://player.example/*']]);
    expect(state.storage[EMBEDDED_PLAYERS_STORAGE_KEY]).toEqual({});
  });

  it('disables linked embedded players when their parent site is disabled', async () => {
    const state = installChromeMock({
      grantedOrigins: ['https://example.com'],
    });
    await enableEmbeddedPlayerAccess('https://player.example', {
      parentOrigin: 'https://example.com',
      tabId: 9,
    });

    const result = await disableSiteAccess('https://example.com');
    expect(result).toEqual({ ok: true, error: null });
    expect(state.unregisterCalls).toEqual([
      siteScriptId('https://example.com'),
      siteScriptId('https://player.example'),
    ]);
    expect(state.removeCalls).toEqual([
      ['https://example.com/*'],
      ['https://player.example/*'],
    ]);
    expect(state.registered).toEqual([]);
    expect(state.storage[EMBEDDED_PLAYERS_STORAGE_KEY]).toEqual({});
  });

  it('keeps an embedded player that has another parent site', async () => {
    const state = installChromeMock({
      grantedOrigins: ['https://example.com', 'https://other.example'],
    });
    await enableEmbeddedPlayerAccess('https://player.example', {
      parentOrigin: 'https://example.com',
      tabId: 9,
    });
    await enableEmbeddedPlayerAccess('https://player.example', {
      parentOrigin: 'https://other.example',
      tabId: 10,
    });
    expect(state.storage[EMBEDDED_PLAYERS_STORAGE_KEY]).toEqual({
      'https://player.example': ['https://example.com', 'https://other.example'],
    });

    await disableSiteAccess('https://example.com');
    expect(state.registered.some((script) => script.id === siteScriptId('https://player.example'))).toBe(
      true,
    );
    expect(state.storage[EMBEDDED_PLAYERS_STORAGE_KEY]).toEqual({
      'https://player.example': ['https://other.example'],
    });

    await disableSiteAccess('https://other.example');
    expect(state.registered).toEqual([]);
    expect(state.storage[EMBEDDED_PLAYERS_STORAGE_KEY]).toEqual({});
  });

  it('keeps a linked player after it is promoted to direct site access', async () => {
    const state = installChromeMock({
      grantedOrigins: ['https://example.com'],
    });
    const embedded = await enableEmbeddedPlayerAccess('https://player.example', {
      parentOrigin: 'https://example.com',
      tabId: 1,
    });
    expect(embedded).toEqual({ ok: true, error: null });
    expect(state.storage[EMBEDDED_PLAYERS_STORAGE_KEY]).toEqual({
      'https://player.example': ['https://example.com'],
    });

    const direct = await enableSiteAccess('https://player.example');
    expect(direct).toEqual({ ok: true, error: null });
    expect(state.storage[EMBEDDED_PLAYERS_STORAGE_KEY]).toEqual({});

    await disableSiteAccess('https://example.com');
    expect(
      state.registered.some((script) => script.id === siteScriptId('https://player.example')),
    ).toBe(true);
    expect(state.removeCalls).toEqual([['https://example.com/*']]);
  });

  it('normalizes ported origins in embedded-player links and cleanup', async () => {
    const state = installChromeMock({
      grantedOrigins: ['http://parent.example:8080'],
    });
    const result = await enableEmbeddedPlayerAccess('http://player.example:9090', {
      parentOrigin: 'http://parent.example:8080',
      tabId: 4,
    });
    expect(result).toEqual({ ok: true, error: null });
    expect(state.storage[EMBEDDED_PLAYERS_STORAGE_KEY]).toEqual({
      'http://player.example': ['http://parent.example'],
    });

    const disabled = await disableSiteAccess('http://parent.example:8080');
    expect(disabled).toEqual({ ok: true, error: null });
    expect(state.removeCalls).toEqual([
      ['http://parent.example/*'],
      ['http://player.example/*'],
    ]);
    expect(state.storage[EMBEDDED_PLAYERS_STORAGE_KEY]).toEqual({});
  });

  it('merges legacy ported link entries under the canonical permission origin', async () => {
    const state = installChromeMock({
      grantedOrigins: ['http://player.example', 'http://parent.example'],
      storage: {
        [EMBEDDED_PLAYERS_STORAGE_KEY]: {
          'http://player.example:9090': ['http://parent.example:8080'],
          'http://player.example': ['http://other.example:7070'],
        },
      },
      tabs: [{ id: 12, url: 'http://parent.example:8080/watch' }],
    });
    const activated = await activateGrantedSite('http://player.example');
    expect(activated).toEqual({ ok: true, error: null });
    expect(state.tabQueries).toEqual([
      { url: ['http://player.example/*'] },
      { url: ['http://parent.example/*'] },
      { url: ['http://other.example/*'] },
    ]);
    expect(state.executeCalls).toEqual([
      { target: { tabId: 12, allFrames: true }, files: ['content.js'] },
    ]);

    const linked = await enableEmbeddedPlayerAccess('http://player.example:9090', {
      parentOrigin: 'http://third.example:6060',
      tabId: 12,
    });
    expect(linked).toEqual({ ok: true, error: null });
    expect(state.storage[EMBEDDED_PLAYERS_STORAGE_KEY]).toEqual({
      'http://player.example': [
        'http://parent.example',
        'http://other.example',
        'http://third.example',
      ],
    });
  });

  it('serializes concurrent embedded-player link updates', async () => {
    const state = installChromeMock({
      grantedOrigins: ['https://example.com', 'https://other.example'],
      asyncStorage: true,
    });
    const results = await Promise.all([
      enableEmbeddedPlayerAccess('https://player.example', {
        parentOrigin: 'https://example.com',
        tabId: 1,
      }),
      enableEmbeddedPlayerAccess('https://other-player.example', {
        parentOrigin: 'https://other.example',
        tabId: 2,
      }),
    ]);
    expect(results).toEqual([
      { ok: true, error: null },
      { ok: true, error: null },
    ]);
    expect(state.storage[EMBEDDED_PLAYERS_STORAGE_KEY]).toEqual({
      'https://player.example': ['https://example.com'],
      'https://other-player.example': ['https://other.example'],
    });
  });

  it('reconciles stale denied links while keeping valid embedded links', async () => {
    const state = installChromeMock({
      grantedOrigins: [
        'https://example.com',
        'https://valid-player.example',
        'https://other.example',
      ],
      storage: {
        [EMBEDDED_PLAYERS_STORAGE_KEY]: {
          'https://denied-player.example': ['https://example.com'],
          'https://valid-player.example': ['https://example.com'],
        },
      },
    });
    await reconcileEmbeddedPlayerLinks();
    expect(state.storage[EMBEDDED_PLAYERS_STORAGE_KEY]).toEqual({
      'https://valid-player.example': ['https://example.com'],
    });
    expect(state.unregisterCalls).toEqual([siteScriptId('https://denied-player.example')]);
    expect(state.removeCalls).toEqual([]);
  });

  it('cleans up linked players when their parent permission is already gone', async () => {
    const state = installChromeMock({
      grantedOrigins: ['https://player.example'],
      storage: {
        [EMBEDDED_PLAYERS_STORAGE_KEY]: {
          'https://player.example': ['https://example.com'],
        },
      },
    });
    await reconcileEmbeddedPlayerLinks();
    expect(state.storage[EMBEDDED_PLAYERS_STORAGE_KEY]).toEqual({});
    expect(state.unregisterCalls).toEqual([siteScriptId('https://player.example')]);
    expect(state.removeCalls).toEqual([['https://player.example/*']]);
  });

  it('cleans up linked player scripts when the parent permission is revoked externally', async () => {
    const state = installChromeMock({ grantedOrigins: ['https://example.com'] });
    await enableEmbeddedPlayerAccess('https://player.example', {
      parentOrigin: 'https://example.com',
      tabId: 9,
    });
    const result = await forgetSiteAccess('https://example.com');
    expect(result).toEqual({ ok: true, error: null });
    expect(state.unregisterCalls).toEqual([
      siteScriptId('https://example.com'),
      siteScriptId('https://player.example'),
    ]);
    expect(state.removeCalls).toEqual([['https://player.example/*']]);
    expect(state.storage[EMBEDDED_PLAYERS_STORAGE_KEY]).toEqual({});
  });

  it('lets async callbacks settle in tests', async () => {
    installChromeMock({});
    await Promise.all([registerSiteScript('https://example.com'), flush()]);
  });
});
