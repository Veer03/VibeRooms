import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@viberooms/shared';
import { SERVER_URL } from './api';
import { wakeServer } from './wake';

export type VibeSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** Give a sleeping server (Render free tier) time to wake before giving up. */
export const SOCKET_CONNECT_TIMEOUT_MS = 60_000;

let socket: VibeSocket | null = null;

export function getSocket(): VibeSocket {
  if (!socket) {
    // Trigger wake-up right alongside the socket handshake.
    void wakeServer();
    socket = io(SERVER_URL, {
      autoConnect: true,
      withCredentials: true,
      timeout: SOCKET_CONNECT_TIMEOUT_MS,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1_000,
      reconnectionDelayMax: 10_000,
      randomizationFactor: 0.5,
    });
  }
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}
