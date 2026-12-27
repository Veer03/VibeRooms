import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  activateGrantedSite,
  BUILTIN_SITE_ORIGIN,
  disableSiteAccess,
  enableSiteAccess,
  ensureSiteScript,
  hasSitePermission,
  isBuiltinSite,
  parseSiteOrigin,
  registerSiteScript,
  removeSitePermission,
  requestSitePermission,
  siteLabel,
  siteOriginFromPattern,
  sitePermissionPattern,
  siteScriptId,
  type SiteActionResult,
} from './siteAccess';

type RegisteredScript = {
  id: string;
  matches: string[];
  js: string[];
  runAt: string;
  persistAcrossSessions: boolean;
};

function flush() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function installChromeMock(options: {
  granted?: boolean;
  requestGrant?: boolean;
  removeResult?: boolean;
  lastError?: string | null;
  registered?: RegisteredScript[];
  registerError?: string | null;
  tabs?: Array<{ id?: number; url?: string }>;
}) {
  const state = {
    granted: options.granted ?? false,
    requestGrant: options.requestGrant ?? true,
    removeResult: options.removeResult ?? true,
    removeCalls: [] as string[][],
    registerCalls: [] as RegisteredScript[][],
    unregisterCalls: [] as string[],
    executeCalls: [] as Array<{ tabId: number; files: string[] }>,
    tabQueries: [] as Array<{ url?: string[] }>,
    tabs: [...(options.tabs ?? [])],
    registered: [...(options.registered ?? [])],
    lastError: options.lastError ?? null,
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
        callback(state.granted && details.origins.includes(sitePermissionPattern('https://example.com')));
      },
      request: (_details: { origins: string[] }, callback: (granted: boolean) => void) => {
        callback(state.requestGrant);
        if (state.requestGrant) state.granted = true;
      },
      remove: (details: { origins: string[] }, callback: (removed: boolean) => void) => {
        state.removeCalls.push(details.origins);
        if (state.removeResult) state.granted = false;
        callback(state.removeResult);
      },
    },
    scripting: {
      getRegisteredContentScripts: (
        _filter: Record<string, never>,
        callback: (scripts: RegisteredScript[]) => void,
      ) => {
        callback(state.registered);
      },
      registerContentScripts: (scripts: RegisteredScript[], callback?: () => void) => {
        state.registerCalls.push(scripts);
        if (options.registerError) {
          state.lastError = options.registerError;
        } else {
          state.registered.push(...scripts);
        }
        callback?.();
        state.lastError = null;
      },
      unregisterContentScripts: (filter: { ids: string[] }, callback?: () => void) => {
        state.unregisterCalls.push(...filter.ids);
        state.registered = state.registered.filter((script) => !filter.ids.includes(script.id));
        callback?.();
      },
      executeScript: (
        injection: { target: { tabId: number }; files: string[] },
        callback?: () => void,
      ) => {
        state.executeCalls.push({
          tabId: injection.target.tabId,
          files: injection.files,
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
    });

    const second = await ensureSiteScript('https://example.com');
    expect(second).toEqual({ ok: true, error: null });
    expect(state.registerCalls).toHaveLength(1);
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
      { tabId: 11, files: ['content.js'] },
      { tabId: 12, files: ['content.js'] },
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
    expect(state.executeCalls).toEqual([{ tabId: 7, files: ['content.js'] }]);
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
    const result = await disableSiteAccess('https://example.com');
    expect(result).toEqual({ ok: true, error: null });
    expect(state.unregisterCalls).toHaveLength(1);
  });

  it('lets async callbacks settle in tests', async () => {
    installChromeMock({});
    await Promise.all([registerSiteScript('https://example.com'), flush()]);
  });
});
