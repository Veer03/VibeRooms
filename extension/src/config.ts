declare const __VIBEROOMS_SERVER_URL__: string;

/** Compile-time VibeRooms server URL, injected by scripts/build.mjs. */
export function serverUrl(): string {
  const configured =
    typeof __VIBEROOMS_SERVER_URL__ === 'string' && __VIBEROOMS_SERVER_URL__.trim().length > 0
      ? __VIBEROOMS_SERVER_URL__
      : 'http://localhost:4000';
  return configured.trim().replace(/\/+$/, '');
}
