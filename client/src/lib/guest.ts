const GUEST_KEY = 'viberooms.guest';

export type Guest = {
  /** Public id shown to other people in a room. */
  id: string;
  /** Private credential that proves this browser owns the guest id. */
  secret: string;
  nickname: string;
};

function randomNickname(): string {
  return `Guest ${Math.floor(1000 + Math.random() * 9000)}`;
}

function randomSecret(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return `${uuid}${globalThis.crypto.randomUUID()}`;
  return `guest-secret-${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random()
    .toString(36)
    .slice(2)}`;
}

export function getGuest(): Guest {
  const raw = localStorage.getItem(GUEST_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<Guest>;
      if (parsed.id) {
        const guest: Guest = {
          id: parsed.id,
          secret: parsed.secret?.trim() || randomSecret(),
          nickname: parsed.nickname?.trim() || randomNickname(),
        };
        // Upgrade older stored guests that predate the secret credential.
        if (!parsed.secret?.trim()) localStorage.setItem(GUEST_KEY, JSON.stringify(guest));
        return guest;
      }
    } catch {
      // fall through and create a fresh guest
    }
  }

  const guest: Guest = {
    id: globalThis.crypto?.randomUUID?.() ?? `guest-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    secret: randomSecret(),
    nickname: randomNickname(),
  };
  localStorage.setItem(GUEST_KEY, JSON.stringify(guest));
  return guest;
}

export function saveNickname(nickname: string): Guest {
  const guest = getGuest();
  const updated = { ...guest, nickname: nickname.trim().slice(0, 40) || guest.nickname };
  localStorage.setItem(GUEST_KEY, JSON.stringify(updated));
  return updated;
}
