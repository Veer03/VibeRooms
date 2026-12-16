import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@viberooms/shared';
import { SERVER_URL } from './api';

export type VibeSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: VibeSocket | null = null;

export function getSocket(): VibeSocket {
  if (!socket) {
    socket = io(SERVER_URL, { autoConnect: true, withCredentials: true });
  }
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}
