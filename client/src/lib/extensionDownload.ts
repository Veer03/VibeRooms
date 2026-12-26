import { EXTENSION_ZIP_FILENAME } from '@viberooms/shared';

export { EXTENSION_VERSION, EXTENSION_ZIP_FILENAME } from '@viberooms/shared';

/** Only public HTTPS override links are accepted; anything else is ignored. */
export function publicHttpsUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Where the extension ZIP download lives. Uses the override from
 * `VITE_EXTENSION_ZIP_URL` when it is a valid HTTPS URL, otherwise the ZIP
 * bundled into the client's public folder at build time.
 */
export function extensionZipHref(configured: string | undefined): string {
  return publicHttpsUrl(configured?.trim()) ?? `/${EXTENSION_ZIP_FILENAME}`;
}
