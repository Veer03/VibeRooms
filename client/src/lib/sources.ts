import type { MusicSourceId } from '@viberooms/shared';

export const SOURCE_LABELS: Record<MusicSourceId, string> = {
  youtube: 'YouTube',
  audius: 'Audius',
  jamendo: 'Jamendo',
};

export function sourceLabel(source: MusicSourceId | string): string {
  return SOURCE_LABELS[source as MusicSourceId] ?? source;
}

/** Label shown on the audio stage, e.g. "Audius audio". */
export function audioSourceLabel(source: MusicSourceId): string {
  return `${sourceLabel(source)} audio`;
}
