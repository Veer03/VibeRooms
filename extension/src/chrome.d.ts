// Minimal Chrome/Firefox WebExtension API surface used by VibeRooms Sync.
// Kept local so the extension needs no extra type dependency.

declare namespace chrome {
  namespace runtime {
    interface Port {
      name: string;
      postMessage(message: unknown): void;
      disconnect(): void;
      onMessage: {
        addListener(callback: (message: unknown, port: Port) => void): void;
      };
      onDisconnect: {
        addListener(callback: (port: Port) => void): void;
      };
    }

    const onConnect: {
      addListener(callback: (port: Port) => void): void;
    };

    const lastError: { message?: string } | undefined;

    function connect(info: { name?: string }): Port;

    interface Manifest {
      name: string;
      version: string;
    }

    function getManifest(): Manifest;
  }

  namespace storage {
    interface StorageArea {
      get(keys: string | string[] | null, callback: (items: Record<string, unknown>) => void): void;
      set(items: Record<string, unknown>, callback?: () => void): void;
      remove(keys: string | string[], callback?: () => void): void;
    }

    const local: StorageArea;
  }

  namespace tabs {
    interface Tab {
      id?: number;
      url?: string;
      active?: boolean;
      windowId?: number;
    }

    function query(
      queryInfo: { active?: boolean; currentWindow?: boolean; url?: string[] },
      callback: (tabs: Tab[]) => void,
    ): void;
  }

  namespace permissions {
    interface Permissions {
      permissions?: string[];
      origins?: string[];
    }

    function contains(permissions: Permissions, callback: (result: boolean) => void): void;
    function request(permissions: Permissions, callback: (granted: boolean) => void): void;
    function remove(permissions: Permissions, callback: (removed: boolean) => void): void;

    const onAdded: {
      addListener(callback: (permissions: Permissions) => void): void;
    };

    const onRemoved: {
      addListener(callback: (permissions: Permissions) => void): void;
    };
  }

  namespace scripting {
    interface RegisteredContentScript {
      id: string;
      matches: string[];
      js: string[];
      runAt?: string;
      persistAcrossSessions?: boolean;
      allFrames?: boolean;
      matchOriginAsFallback?: boolean;
    }

    interface InjectionResult<T = unknown> {
      frameId: number;
      result: T;
    }

    interface InjectionTarget {
      tabId: number;
      allFrames?: boolean;
    }

    function registerContentScripts(
      scripts: Array<Omit<RegisteredContentScript, 'id'> & { id: string }>,
      callback?: () => void,
    ): void;
    function unregisterContentScripts(
      filter: { ids?: string[] },
      callback?: () => void,
    ): void;
    function getRegisteredContentScripts(
      filter: Record<string, never>,
      callback: (scripts: RegisteredContentScript[]) => void,
    ): void;
    function executeScript(
      injection: { target: InjectionTarget; files: string[] },
      callback?: (results: InjectionResult<unknown>[]) => void,
    ): void;
    function executeScript<T, A extends unknown[] = []>(
      injection: { target: InjectionTarget; func: (...args: A) => T; args?: A },
      callback?: (results: InjectionResult<T>[]) => void,
    ): void;
  }
}
