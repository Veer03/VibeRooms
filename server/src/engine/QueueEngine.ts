import { randomUUID } from 'node:crypto';
import type { Playable, QueueItem, Song } from '@viberooms/shared';

export const MAX_QUEUE_LENGTH = 100;

export type AddToQueueInput = {
  roomId: string;
  song: Song;
  source: Playable;
  addedBy: string;
  addedByNickname: string;
  isAuto?: boolean;
  createdAt?: number;
};

export class QueueEngine {
  private readonly items: QueueItem[] = [];

  add(input: AddToQueueInput): QueueItem {
    const item: QueueItem = {
      id: randomUUID(),
      roomId: input.roomId,
      song: input.song,
      source: input.source,
      addedBy: input.addedBy,
      addedByNickname: input.addedByNickname,
      isAuto: input.isAuto ?? false,
      score: 0,
      createdAt: input.createdAt ?? Date.now(),
    };
    this.items.push(item);
    return item;
  }

  /** Highest score wins; ties keep queue order (earliest first). */
  next(): QueueItem | null {
    if (this.items.length === 0) return null;
    let bestIndex = 0;
    for (let i = 1; i < this.items.length; i++) {
      if ((this.items[i]?.score ?? 0) > (this.items[bestIndex]?.score ?? 0)) {
        bestIndex = i;
      }
    }
    const [item] = this.items.splice(bestIndex, 1);
    return item ?? null;
  }

  find(queueItemId: string): QueueItem | undefined {
    return this.items.find((item) => item.id === queueItemId);
  }

  remove(queueItemId: string): boolean {
    const index = this.items.findIndex((item) => item.id === queueItemId);
    if (index === -1) return false;
    this.items.splice(index, 1);
    return true;
  }

  list(): QueueItem[] {
    return [...this.items];
  }

  /** Replace the queue with persisted items (used on boot). */
  restore(items: QueueItem[]): void {
    this.items.length = 0;
    for (const item of items) {
      this.items.push({ ...item, song: { ...item.song }, source: { ...item.source } });
    }
  }

  get length(): number {
    return this.items.length;
  }

  clear(): void {
    this.items.length = 0;
  }
}
