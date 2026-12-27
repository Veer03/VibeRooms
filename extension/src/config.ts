declare const __VIBEROOMS_SERVER_URL__: string;

/** Compile-time VibeRooms server URL, injected by scripts/build.mjs. */
export function serverUrl(): string {
  const configured =
    typeof __VIBEROOMS_SERVER_URL__ === 'string' ? __VIBEROOMS_SERVER_URL__ : '';
  return configured.trim().replace(/\/+$/, '');
}
