import type { RoomKind } from '@viberooms/shared';

export type RoomSearchSource = 'all' | 'youtube';

export type RoomKindMeta = {
  id: RoomKind;
  /** Short choice label in the create sheet. */
  label: string;
  /** Label for the lobby type filter chips. */
  filterLabel: string;
  /** Badge shown on room cards and in the room header. */
  badge: string;
  /** Which view the YouTube player opens in for this room type. */
  playerMode: 'music' | 'video';
  /** Which search source tab the add dialog opens on. */
  defaultSource: RoomSearchSource;
  description: string;
  icon: 'disc' | 'theater' | 'sparkles';
  roomPlaceholder: string;
  searchPlaceholder: string;
  searchHeading: string;
};

export const ROOM_KINDS: RoomKindMeta[] = [
  {
    id: 'listen',
    label: 'Listen',
    filterLabel: 'Listening',
    badge: 'Listening room',
    playerMode: 'music',
    defaultSource: 'all',
    description: 'Music first. Vinyl visuals and audio sources welcome.',
    icon: 'disc',
    roomPlaceholder: 'Friday Punjabi night',
    searchPlaceholder: 'Punjabi, Arijit Singh, lo-fi…',
    searchHeading: 'Search songs',
  },
  {
    id: 'watch',
    label: 'Watch',
    filterLabel: 'Watch',
    badge: 'Watch party',
    playerMode: 'video',
    defaultSource: 'youtube',
    description: 'Video first. Opens as video, with Theater one click away.',
    icon: 'theater',
    roomPlaceholder: 'Friday movie night',
    searchPlaceholder: 'A movie, trailer, concert, music video…',
    searchHeading: 'Search videos',
  },
  {
    id: 'mix',
    label: 'Both',
    filterLabel: 'Music + video',
    badge: 'Music + video',
    playerMode: 'video',
    defaultSource: 'all',
    description: 'Anything goes. Songs and videos share the stage.',
    icon: 'sparkles',
    roomPlaceholder: 'Friday Punjabi night',
    searchPlaceholder: 'Songs, videos, artists…',
    searchHeading: 'Search songs & videos',
  },
];

/** New rooms are for music and video alike. */
export const DEFAULT_ROOM_KIND: RoomKind = 'mix';

export function roomKindMeta(kind: RoomKind | undefined | null): RoomKindMeta {
  return ROOM_KINDS.find((entry) => entry.id === kind) ?? ROOM_KINDS[2]!;
}
