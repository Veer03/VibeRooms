/**
 * Provider responses are untrusted input. Only allow https URLs for media we
 * hand back to the browser, so a bad/compromised upstream cannot inject
 * non-https, local, or script-ish values into the room state.
 */
export function httpsUrl(value: unknown, maxLength = 1000): string | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw || raw.length > maxLength) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || !url.hostname) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** True when the input is a URL on the given domain (or one of its subdomains). */
export function isHttpsDomainUrl(input: string, domain: string): URL | null {
  const raw = input.trim();
  if (!raw || raw.length > 500) return null;
  try {
    const url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    if (url.username || url.password) return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (host !== domain && !host.endsWith(`.${domain}`)) return null;
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url;
  } catch {
    return null;
  }
}
