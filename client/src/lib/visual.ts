/** Deterministic hue from a string so rooms/people keep the same colour everywhere. */
export function hueFor(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % 360;
}

export function initialsFor(name: string, max = 2): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, max).toUpperCase();
  return parts
    .slice(0, max)
    .map((part) => part[0]!.toUpperCase())
    .join('');
}

export function avatarColor(name: string): { background: string; color: string } {
  const hue = hueFor(name);
  return {
    background: `hsl(${hue} 46% 34%)`,
    color: `hsl(${hue} 70% 92%)`,
  };
}
