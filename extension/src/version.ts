/**
 * Parse a dot-separated extension version (an optional leading "v" and a
 * prerelease/build suffix are tolerated, e.g. "v0.2.0" or "0.2.0-beta.1").
 * Returns null for anything that is not a usable version.
 */
export function parseVersion(raw: string): number[] | null {
  const match = /^v?(\d+(?:\.\d+)*)(?:[-+].*)?$/i.exec(raw.trim());
  if (!match) return null;
  const parts = match[1]!.split('.').map(Number);
  return parts.every((part) => Number.isSafeInteger(part) && part >= 0) ? parts : null;
}

/** Numeric comparison of two parsed versions: -1 when a < b, 0 when equal, 1 when a > b. */
export function compareVersions(a: string, b: string): number | null {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return null;
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const diff = (left[index] ?? 0) - (right[index] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

/**
 * True only when the server reports a valid version newer than the installed
 * one. Missing or malformed versions never trigger the "new version" notice.
 */
export function isNewerVersion(
  latest: string | null | undefined,
  current: string | null | undefined,
): boolean {
  if (!latest || !current) return false;
  return compareVersions(latest, current) === 1;
}
