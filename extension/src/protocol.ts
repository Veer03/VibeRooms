import type {
  ChatMessage,
  NetflixSyncAction,
  NetflixSyncPayload,
  RoomMember,
} from '@viberooms/shared';

export const PORT_NAME = 'viberooms-netflix';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected';

export type PublicSession = {
  roomId: string;
  roomName: string;
  guestId: string;
  nickname: string;
};

/** Public state broadcast from the background worker to the popup and page overlay. */
export type ExtensionPublicState = {
  connection: ConnectionStatus;
  serverUrl: string;
  clockOffsetMs: number;
  session: PublicSession | null;
  pairing: boolean;
  error: string | null;
  messages: ChatMessage[];
  members: RoomMember[];
  latestSync: NetflixSyncPayload | null;
};

export type PortClientMessage =
  | { type: 'hello' }
  | { type: 'pair'; code: string }
  | { type: 'unpair' }
  | { type: 'chat:send'; body: string }
  | { type: 'sync:send'; action: NetflixSyncAction; positionMs: number; playing: boolean }
  | { type: 'clear-error' };

export type PortServerMessage =
  | { type: 'state'; state: ExtensionPublicState }
  | { type: 'toast'; kind: 'info' | 'error'; text: string; id: number };

export function emptyState(serverUrl: string): ExtensionPublicState {
  return {
    connection: 'disconnected',
    serverUrl,
    clockOffsetMs: 0,
    session: null,
    pairing: false,
    error: null,
    messages: [],
    members: [],
    latestSync: null,
  };
}
