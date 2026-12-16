# Phase 0 — Testing

## Automated
From repo root:
```bash
npm install
npm run typecheck
npm test
npm run build
```

Expected:
- Server test: `GET /health` returns `{ ok: true, service: 'viberooms-server', ... }`; unknown routes 404; config defaults/validation pass.
- Client test: `apiUrl` joins cleanly; lobby renders and shows server online.
- Both workspaces typecheck and build.

## Manual
1. Copy `.env.example` -> `server/.env` and `client/.env` (values optional for Phase 0).
2. Run `npm run dev` from repo root.
3. Open http://localhost:5173 — should show VibeRooms lobby with "Online (viberooms-server)".
4. Open http://localhost:4000/health — should return JSON `ok: true`.
5. Stop the server and refresh client — lobby should show "Offline".

## Optional DB check
1. Create a Supabase project.
2. SQL Editor -> run contents of `supabase/migrations/0001_init.sql`.
3. Put `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` in `server/.env`.
4. Restart server; log should say `supabase configured: yes`.
