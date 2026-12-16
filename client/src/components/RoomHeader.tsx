import { Link } from 'react-router-dom';
import type { PublicRoom } from '@viberooms/shared';

export default function RoomHeader({ room, joined }: { room: PublicRoom; joined: boolean }) {
  return (
    <header className="rounded-xl border border-slate-800 bg-slate-900 px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/" className="text-xs text-indigo-400 hover:underline">
            ← Back to lobby
          </Link>
          <h1 className="mt-1 text-2xl font-bold">{room.name}</h1>
          <p className="mt-0.5 text-sm text-slate-400">
            {[room.genre, room.language].filter(Boolean).join(' · ') || 'No tags'} · {room.listenerCount} listening
          </p>
        </div>
        <div className="text-right text-xs text-slate-500">
          <p>{joined ? 'Connected' : 'Connecting…'}</p>
          <p className="mt-1">Room id: {room.id.slice(0, 8)}</p>
        </div>
      </div>
    </header>
  );
}
