import { Link, Route, Routes } from 'react-router-dom';
import LobbyPage from './pages/LobbyPage';
import RoomPage from './pages/RoomPage';

function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-950 text-slate-100">
      <h1 className="text-3xl font-bold">404</h1>
      <Link className="text-indigo-400 underline" to="/">
        Back to lobby
      </Link>
    </main>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LobbyPage />} />
      <Route path="/room/:roomId" element={<RoomPage />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
