# VibeRooms Sync extension

Cross-browser (Chrome, Edge, Brave, Opera, Firefox) companion extension for private
VibeRooms rooms. It adds a chat/emoji overlay on `netflix.com` out of the box, and on
other sites the user explicitly enables from the popup, while keeping playback in sync
with the paired private room. Voice stays in the VibeRooms tab; once paired, the tab
can be closed.

## Build

From the repository root:

```bash
npm run build -w @viberooms/extension
```

The build writes:

- `extension/dist/` — the unpacked extension (`manifest.json` at the root). The build
  stamps `EXTENSION_VERSION` from `shared/src/extension.ts` into the manifest.
- `client/public/viberooms-netflix-sync.zip` — the same files zipped at the archive root,
  including `INSTALL.txt`. The client's **Watch night** dialog serves this ZIP from
  `/viberooms-netflix-sync.zip` so anyone can sideload it for free (no Chrome Web Store
  fee or account). The ZIP is generated and gitignored; `npm run dev`, `npm run build`,
  and `npm run test:e2e` rebuild it automatically before the client starts.

The server URL is baked in at build time. It defaults to `http://localhost:4000` and
can be overridden with `VIBEROOMS_SERVER_URL` (or `VITE_SERVER_URL`, which Vercel
already sets for production builds):

```bash
VIBEROOMS_SERVER_URL=https://your-viberooms-server.example npm run build -w @viberooms/extension
```

`VITE_EXTENSION_ZIP_URL` is an optional HTTPS override if the ZIP is hosted elsewhere;
otherwise the in-app guide downloads the bundled copy. If a production deployment needs
the extension to talk to the deployed server, rebuild the extension with that server URL
before deploying the client (Vercel's build command does this automatically).

**Firefox / Edge store builds** must be built with the production server URL so the
packaged extension connects to production. See [`PUBLISHING.md`](./PUBLISHING.md) for the
full AMO and Edge submission steps, listing copy, and store assets.

## Version and the new-version notice

- `EXTENSION_VERSION` in `shared/src/extension.ts` is the single source of truth
  (currently `0.4.1`). The extension build stamps it into `manifest.json`; the client
  guide/landing page read it through `@viberooms/shared`; the server reports it as
  `latestVersion`.
- The popup footer shows the installed version (read from the running manifest). On every
  socket connect the background worker sends `extension:hello { version }`; the server
  acks `{ ok, latestVersion, downloadUrl }`. `downloadUrl` is
  `<first http(s) CLIENT_ORIGIN>/viberooms-netflix-sync.zip`.
- If `latestVersion` is strictly newer than the installed version (see
  `extension/src/version.ts`), the popup shows **“New version vX.Y.Z is ready”** with a
  **Get latest ZIP** link and instructions to unzip over the same extension folder and
  click **Reload** (pairing stays). UI copy deliberately avoids the word “update”.
- To ship a newer version: bump `EXTENSION_VERSION`, rebuild, redeploy server + client,
  and upload the newly built ZIP (and the store listings if using AMO/Edge).
- `manifest.json` declares Firefox `data_collection_permissions` (`authenticationInfo`,
  `personalCommunications`, `websiteActivity`) and requires Firefox 142+; the Mozilla
  privacy page in the app (`/privacy`) documents the same data. `web-ext lint` reports 0
  errors and 2 expected warnings (Firefox ignores `background.service_worker`;
  `DANGEROUS_EVAL` in a dead bundled `engine.io-client` fallback).

## Load unpacked (free sideload)

- **Chrome / Edge / Brave / Opera:** open `chrome://extensions` (or `edge://extensions`,
  `brave://extensions`, `opera://extensions`), enable Developer mode, choose **Load
  unpacked**, and select the unzipped folder that contains `manifest.json`.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, choose **Load Temporary
  Add-on…**, and pick `manifest.json`. Temporary add-ons are removed when Firefox
  closes. A permanent unsigned build needs Firefox Developer Edition / Nightly with
  signature checks disabled, or a free signature on addons.mozilla.org.

The same steps (with a download button) live in the app under **Watch night → How to
install** and inside the ZIP's `INSTALL.txt`. The **Watch night** entry point is hidden
on mobile/tablet-sized screens since mobile browsers can't load extensions; use a laptop
or desktop browser (the desktop room header shows it at `lg` and up).

The manifest contains both `background.service_worker` (Chrome/Edge) and
`background.scripts` (Firefox), plus `browser_specific_settings.gecko` for Firefox.
Each browser may warn about the other's background key; that is expected. After
rebuilding, reload the extension and refresh the Netflix or enabled-site tab so the
updated content script is injected.

## Pair and watch

1. In a **private** VibeRooms room, click **Watch night** and copy the one-time code.
2. Click the **VibeRooms Sync** toolbar icon, enter the code, and press **Pair**.
   The code expires after 10 minutes and works only once.
3. Open a movie or episode on Netflix. The overlay launcher appears in the corner; open
   it to chat, use emojis, and see playback sync status.
4. Every paired member in the private room can play, pause, or seek; updates relay
   through the VibeRooms server and apply at the shared clock position.
5. Use **Disconnect** in the popup to leave the paired session. Keep the VibeRooms tab
   open if you want voice; playback and chat keep working without it.

## Other sites (user-enabled)

Netflix needs no setup. For any other http(s) site, the user opts in per site:

1. Open the site in a desktop tab and click the **VibeRooms Sync** toolbar icon.
2. In the popup's **Site access** card, click **Enable on this site** — or use
   **Enable a different site…** and paste a site link (e.g.
   `https://example.com/watch`). The link is reduced to its scheme and hostname, and
   the browser asks you to confirm access to that site only. The prompt normally
   closes the popup.
3. Once you confirm, the background worker registers the bundled `content.js` for that
   origin in all frames and injects it into any matching open tabs, so the overlay appears
   without a reload. Future loads pick it up automatically. The normal pairing UI works
   unchanged. (If a browser keeps the popup open, the popup performs the same
   registration and injection as a fallback.)
4. If the page loads its video from an embedded iframe on another origin, the popup's
   **Embedded player** card lists those player origins. Click **Enable** next to a player
   to grant that player origin only. Disabling the parent site removes linked player
   access unless the player was also enabled as its own site.
5. Click **Disable on this site** to unregister the script and drop the permission (and
   any linked embedded-player permissions). Revoking site access from the browser's
   extension settings is also cleaned up by the background worker
   (`permissions.onRemoved`). Reload an already-open tab after enabling or disabling so
   the overlay loads or disappears.

The watcher covers top-frame light-DOM `<video>`, open shadow roots, same-origin iframes,
and enabled cross-origin iframe players. Only the top frame mounts the chat overlay; each
permitted frame runs playback sync for its own player. Closed shadow roots and non-HTML5
players are not controllable.

## Permissions

The minimal permission set is:

- `storage` — pairing session, recent emoji, and chat panel size.
- `activeTab` — read the current tab's URL when the popup opens so it can offer to
  enable that site. No background tab history is collected.
- `scripting` — register the bundled `content.js` for user-enabled origins and inject
  it into the current tab after enabling.
- `content_scripts` for `https://www.netflix.com/*` — the built-in Netflix experience.
- `optional_host_permissions` for `http://*/*` and `https://*/*` — not granted at
  install time. The browser prompts for one origin only when the user clicks
  **Enable on this site**, submits a site link in the popup, or enables an embedded
  player origin.

No remote code is loaded. Chat, pairing, and sync run over a WebSocket from the extension
background worker to the VibeRooms server.

## Store assets

`extension/store-assets/` contains ready-to-upload listing artwork: `logo-300.png`,
1280×800 screenshots (landing feature, pair dialog, install guide, light + dark), and the
optional `promo-440x280.png` tile. See `store-assets/README.md` for the file list.
