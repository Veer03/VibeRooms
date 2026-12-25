/** Pairing codes are 8 characters, uppercase, with O/0 and I/1 left out. */
export const CODE_LENGTH = 8;

/** Uppercase and strip every separator so "abcd efgh" becomes "ABCDEFGH". */
export function normalizeNetflixCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, CODE_LENGTH);
}

/** Show a code as ABCD-EFGH while typing or reading it aloud. */
export function formatNetflixCode(raw: string): string {
  const code = normalizeNetflixCode(raw);
  if (code.length <= 4) return code;
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export function isCompleteNetflixCode(raw: string): boolean {
  return normalizeNetflixCode(raw).length === CODE_LENGTH;
}
