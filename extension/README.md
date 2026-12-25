# VibeRooms Netflix Sync extension

Cross-browser (Chrome, Edge, Firefox) companion extension for private VibeRooms rooms.
It adds a Netflix-styled chat/emoji overlay on `netflix.com` and keeps playback in sync
with the paired private room. Voice stays in the VibeRooms tab; once paired, the tab
can be closed.

## Build

From the repository root:

```bash
npm run build -w @viberooms/extension
```

The unpacked extension is written to `extension/dist/`.

The server URL is baked in at build time. It defaults to `http://localhost:4000` and
can be overridden with `VIBEROOMS_SERVER_URL` (or `VITE_SERVER_URL`):

```bash
VIBEROOMS_SERVER_URL=https://your-viberooms-server.example npm run build -w @viberooms/extension
```

## Load unpacked

- **Chrome / Edge:** open `chrome://extensions` (or `edge://extensions`), enable
  Developer mode, choose **Load unpacked**, and select `extension/dist/`.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, choose **Load Temporary
  Add-on**, and pick `extension/dist/manifest.json`. Temporary add-ons are removed when
  Firefox closes.

The manifest contains both `background.service_worker` (Chrome/Edge) and
`background.scripts` (Firefox). Each browser may warn about the other's background key;
that is expected. After rebuilding, reload the extension and refresh the Netflix tab so
the updated content script is injected.

## Pair and watch

1. In a **private** VibeRooms room, click **Netflix night** and copy the one-time code.
2. Click the **VibeRooms Netflix Sync** toolbar icon, enter the code, and press **Pair**.
   The code expires after 10 minutes and works only once.
3. Open a movie or episode on Netflix. The overlay launcher appears in the corner; open
   it to chat, use emojis, and see playback sync status.
4. Every paired member in the private room can play, pause, or seek; updates relay
   through the VibeRooms server and apply at the shared clock position.
5. Use **Disconnect** in the popup to leave the paired session.

The extension requests only the `storage` permission (pairing session and recent emoji)
and has no remote code. Chat, pairing, and sync run over a WebSocket from the extension
background worker to the VibeRooms server.
