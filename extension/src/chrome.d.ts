// Minimal Chrome/Firefox WebExtension API surface used by Netflix Sync.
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
}
