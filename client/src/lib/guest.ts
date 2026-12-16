const GUEST_KEY = 'viberooms.guest';

export type Guest = {
  id: string;
  nickname: string;
};

function randomNickname(): string {
  return `Guest ${Math.floor(1000 + Math.random() * 9000)}`;
}

export function getGuest(): Guest {
  const raw = localStorage.getItem(GUEST_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<Guest>;
      if (parsed.id) {
        return { id: parsed.id, nickname: parsed.nickname?.trim() || randomNickname() };
      }
    } catch {
      // fall through and create a fresh guest
    }
  }

  const guest: Guest = {
    id: globalThis.crypto?.randomUUID?.() ?? `guest-${Date.now()}-${Math.random().toString(36).slice(2)}`,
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
