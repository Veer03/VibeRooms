# Publishing VibeRooms Sync (AMO + Edge, free)

This guide covers the two free stores that give the extension permanent installs and
automatic browser-managed versions:

- **Firefox** → [addons.mozilla.org](https://addons.mozilla.org) (AMO) — free account, free signing.
- **Edge** → Microsoft Edge Add-ons via Partner Center — free registration, no listing fee.

Chrome / Brave / Opera still use the free sideload ZIP (`client/public/viberooms-netflix-sync.zip`).
The extension popup shows the installed version and tells users when a newer version is ready.

> **Before you submit:** the store build must point at your **production** server, not
> `http://localhost:4000`. See [Build the production ZIP](#1-build-the-production-zip) first.

---

## 1. Build the production ZIP

The build bakes `VIBEROOMS_SERVER_URL` (or `VITE_SERVER_URL`) into `background.js` and
`INSTALL.txt`. Use your deployed server URL (Render or wherever the server runs), with no
trailing slash.

**PowerShell**

```powershell
$env:VIBEROOMS_SERVER_URL = 'https://<your-render-service>.onrender.com'
npm run build -w @viberooms/extension
New-Item -ItemType Directory -Force extension/store-assets | Out-Null
Copy-Item client/public/viberooms-netflix-sync.zip extension/store-assets/viberooms-netflix-sync-v0.4.2.zip
Remove-Item Env:VIBEROOMS_SERVER_URL
```

**bash / macOS / Linux**

```bash
VIBEROOMS_SERVER_URL='https://<your-render-service>.onrender.com' npm run build -w @viberooms/extension
mkdir -p extension/store-assets
cp client/public/viberooms-netflix-sync.zip extension/store-assets/viberooms-netflix-sync-v0.4.2.zip
```

Alternatively, if Vercel already builds with `VITE_SERVER_URL` set, download the deployed ZIP:
`https://<your-vercel-domain>/viberooms-netflix-sync.zip` and upload that file.

**Verify the ZIP before uploading**

1. Unzip it and open `INSTALL.txt` — the `Server:` line must show your production server.
2. `background.js` must not contain `localhost:4000` (`Select-String -Path background.js -Pattern 'localhost:4000'` should be empty).
3. `manifest.json` must show `"version": "0.4.2"` and
   `"data_collection_permissions": { "required": ["authenticationInfo", "personalCommunications", "websiteActivity"] }`.

The copy in `extension/store-assets/` is just a saved artifact for upload. Rebuild without
`VIBEROOMS_SERVER_URL` if you want `client/public/viberooms-netflix-sync.zip` to point back at
your local server for development.

---

## 2. Firefox — addons.mozilla.org (AMO)

AMO is Mozilla's official add-on gallery and signing service. It is free and has nothing to
do with npm. A listed (signed) add-on installs permanently in regular Firefox and updates
automatically when you upload a new version.

### One-time account setup

1. Create a free Mozilla account at <https://accounts.firefox.com> (or sign in at
   <https://addons.mozilla.org/developers/>).
2. Open the **Developer Hub**: <https://addons.mozilla.org/developers/>.
3. Complete the developer profile if prompted (name/email; an email is needed for review
   notifications).

### Submit version 0.4.2

1. In the Developer Hub, click **Submit a New Add-on** (may be labelled **Submit New Add-on**).
2. Choose **On this site** (listed) — recommended: it gives a public listing, permanent
   install, and automatic updates. (**On your own** gives only a signed file for you to host;
   it still installs permanently.)
3. Upload `extension/store-assets/viberooms-netflix-sync-v0.4.2.zip`.
4. If AMO asks about source code / build steps: the extension is built with esbuild (not
   minified). Either link the public GitHub repository with the build command
   `npm run build -w @viberooms/extension`, or upload a source archive:
   `git archive --format=zip -o ../viberooms-source.zip HEAD` (commit your changes first; this
   excludes `node_modules`, `.env`, and generated files). Add a note: “UI source lives in
   `extension/src`; shared constants/types in `shared/src`; build with
   `npm run build -w @viberooms/extension`.”
5. **Name:** `VibeRooms Sync`
6. **Summary (up to 250 characters):**

   ```text
   Watch in sync with your private VibeRooms room on Netflix or sites you enable — chat, reactions, and playback control in one overlay.
   ```

7. **Description:**

   ```text
   VibeRooms Sync keeps a private VibeRooms watch party in step while you watch Netflix or any site you choose to enable on desktop.

   PAIR ONCE
   In a private VibeRooms room, open Watch night and copy the one-time 8-character code. Click the VibeRooms Sync toolbar icon on netflix.com, enter the code, and press Pair. You can close the VibeRooms tab after pairing if you only want chat and playback sync — keep it open if you want voice chat.

   WATCH TOGETHER
   - Play, pause, and seek sync through your private VibeRooms room.
   - Chat and emoji reactions live in the VibeRooms Sync overlay.
   - Works on Netflix automatically. For another site, open its page, click the extension icon, and choose "Enable on this site" (or paste its link in the popup). You confirm access for that site only and can disable it at any time. If the player is inside an embedded iframe, the popup's "Embedded player" card lets you enable that player origin too; disabling the parent site removes linked access.
   - Voice stays in the VibeRooms room tab.
   - The popup shows the installed version and tells you when a newer version is ready.

   PRIVATE AND LIGHTWEIGHT
   - Works only with private VibeRooms rooms.
   - No VibeRooms account or password.
   - Requests storage, activeTab, and scripting, plus optional per-site host access only when you enable a site or embedded player. No remote code, analytics, ads, or data sold to anyone.

   Works on desktop/laptop Chrome, Edge, Brave, Opera, and Firefox. Mobile browsers cannot load extensions.
   ```

8. **Category:** choose the closest match (e.g. **Social & Communication** or
   **Photos, Music & Videos → Video**, depending on what AMO offers).
9. **Privacy policy URL:** `https://<your-vercel-domain>/privacy` (the deployed VibeRooms
   Privacy & Storage page already has a **VibeRooms Sync extension** section).
10. **Data collection:** the manifest already declares the required permissions for AMO:
    `authenticationInfo`, `personalCommunications`, `websiteActivity`. If the form asks why:

    - `authenticationInfo` — the one-time pairing code/token that connects the extension to a private VibeRooms room.
    - `personalCommunications` — chat messages and emoji reactions sent in the room.
    - `websiteActivity` — playback state (play, pause, seek, position) on netflix.com and on sites and embedded players the user explicitly enables, sent only to the paired VibeRooms server.

11. **Notes to reviewer** (adjust URLs):

    ```text
    To test: open https://<your-vercel-domain>/, create a private room (no account needed) on a desktop-width window, click "Watch night" in the room header, and copy the 8-character pairing code. Open https://www.netflix.com, click the extension toolbar icon, enter the code, and press Pair. Start any video on netflix.com to see the VibeRooms Sync launcher in the bottom-right corner. To test optional site access, open any other https:// page, click the toolbar icon, click "Enable on this site", and confirm the browser prompt for that site only. The prompt may close the popup; once you click Allow, the overlay loads in any matching open tab. If that page embeds its player from another origin, enable it in the popup's "Embedded player" card (same one-origin prompt). Chat and playback sync need a second participant in the same private room.

    The extension requests storage, activeTab (to read the current tab URL when the popup opens), and scripting (to register the bundled content script on sites and embedded players the user enables). Host access for other sites and embedded players is optional and requested one origin at a time only after the user clicks Enable, submits a site link, or enables an embedded player. It loads no remote code and connects only to https://<your-render-service>.onrender.com over WebSocket. Source: <public GitHub URL or "source ZIP attached">. Build: npm run build -w @viberooms/extension.
    ```

12. **License:** choose your own license (or “All Rights Reserved” if the repo has no LICENSE file).
13. Submit for review. Mozilla runs automated checks plus human review for new add-ons; a small
    extension usually clears within hours to a few days. Watch the email tied to your Mozilla
    account for reviewer questions.
14. After approval, open **Developer Hub → My Add-ons → VibeRooms Sync** and copy the
    public listing URL (`https://addons.mozilla.org/firefox/addon/<slug>/`). Send that URL over
    so the in-app Firefox install guide can link straight to it.

### Shipping a newer version on AMO

1. Bump `EXTENSION_VERSION` in `shared/src/extension.ts` (e.g. `0.3.1`). Rebuild the ZIP with
   the production server URL.
2. In the AMO Developer Hub, open the add-on → **Upload New Version** (or **New Version**) and
   upload the new ZIP. AMO requires the version number to be higher than the previous one.
3. After review/signing, Firefox auto-updates listed add-ons. Users on the sideload ZIP get the
   in-popup “New version vX.Y.Z is ready” notice instead.

---

## 3. Microsoft Edge Add-ons

### One-time account setup

1. Go to <https://partner.microsoft.com/dashboard/microsoftedge/overview> and sign in with a
   Microsoft account.
2. Register as an Edge extension developer (Partner Center → **Register**). Registration for
   Edge extensions is free; if a checkout or fee screen appears, stop and check before paying.
3. Complete company/individual details and verification if prompted.

### Submit version 0.4.2

1. In Partner Center, open **Microsoft Edge** → **Extensions** → **New extension** (or
   **Create new submission**).
2. **Packages:** upload `extension/store-assets/viberooms-netflix-sync-v0.4.2.zip`.
   Edge uses the Chromium MV3 manifest; the Firefox-only `browser_specific_settings` key is
   ignored.
3. **Properties / Store listing** (labels vary slightly by Partner Center revision):

   - **Display name:** `VibeRooms Sync`
   - **Short description (max 132 characters):**
     `Watch in sync with your private VibeRooms room on Netflix or sites you enable — chat, reactions, and playback control in one overlay.`
   - **Detailed description:** use the same description block as AMO above.
   - **Category:** `Entertainment` (or the closest category, e.g. Social / Communication).
   - **Search terms / keywords:** `Netflix watch party, watch together, VibeRooms, movie night, watch sync`
   - **Store logo (300×300):** `extension/store-assets/logo-300.png`
   - **Screenshots (1280×800, upload 3–4):**
     - `extension/store-assets/screenshot-landing-netflix-1280x800.png`
     - `extension/store-assets/screenshot-netflix-night-1280x800.png`
     - `extension/store-assets/screenshot-install-guide-1280x800.png`
     - `extension/store-assets/screenshot-netflix-night-dark-1280x800.png`
     - (dark install guide is also available: `screenshot-install-guide-dark-1280x800.png`)
   - **Small promotional tile (440×280):** `extension/store-assets/promo-440x280.png`
   - **Privacy policy URL:** `https://<your-vercel-domain>/privacy`
   - **Website URL (optional):** `https://<your-vercel-domain>/`
   - **Support / contact:** `https://<your-vercel-domain>/contact` or your support email.
   - **Mature content:** No.
   - **Languages:** English.

4. **Permissions / notes for certification:** Edge shows storage, activeTab, scripting,
   the `netflix.com` content-script match, and optional host access (requested per site
   only after the user enables it). Justification text:

   ```text
   storage — keeps the private room pairing token, recent emoji, and the chat panel size so pairing and layout survive browser restarts.
   activeTab — reads the current tab URL when the popup opens so it can offer "Enable on this site" for that page. No browsing history is collected.
   scripting — registers the bundled content.js script for a site or embedded player after the user enables it and injects it into open matching tabs (all reachable frames).
   netflix.com content script — shows the chat and playback-sync overlay on netflix.com after the user pairs with a private VibeRooms room. Works out of the box.
   optional host permissions (http/https) — not granted at install. The browser prompt asks for one origin only when the user clicks "Enable on this site", submits a site link in the popup, or enables an embedded player origin; users can disable it anytime. No remote code is loaded; all scripts are bundled in the package. Connects only to the user's VibeRooms server.
   ```

   Add the same reviewer test steps as the AMO section (with your URLs).
5. **Submit** for certification. Edge review is typically a few business days (up to 7).
6. After approval, open the extension in Partner Center and copy the public listing URL
   (`https://microsoftedge.microsoft.com/addons/detail/<id>`). Send it over so the in-app
   install guide can link to it.

### Shipping a newer version on Edge

1. Bump `EXTENSION_VERSION` in `shared/src/extension.ts` and rebuild the ZIP with the
   production server URL.
2. In Partner Center, open the existing extension → **New submission** (or **New version**),
   upload the new ZIP, and submit for certification. Keep the same listing. Edge auto-updates
   installed users after certification.

---

## 4. Deploy order for the version notice + “Get latest ZIP”

The popup learns the latest version from the **server** (`extension:hello` handshake) and links
“Get latest ZIP” to the **first http(s) entry in `CLIENT_ORIGIN`**:

```env
# server environment
CLIENT_ORIGIN=https://<your-vercel-domain>,https://<preview>.vercel.app
```

1. Make sure the first `CLIENT_ORIGIN` entry is the public production Vercel URL (the one that
   serves `/viberooms-netflix-sync.zip`).
2. Set `VITE_SERVER_URL` to the production server URL in Vercel so the redeployed ZIP bakes the
   right server.
3. Redeploy **server** and **client** after bumping `EXTENSION_VERSION` so both build from the
   same `shared` version. The server reports `latestVersion` from `shared/src/extension.ts`;
   the client guide and landing section show the same version.
4. If you host the ZIP somewhere else instead, update `CLIENT_ORIGIN` / put the ZIP at the first
   origin; `VITE_EXTENSION_ZIP_URL` only affects the in-app guide button, not the popup link.

---

## 5. Store listing copy (copy-paste)

**Short description (≤132 chars)**

```text
Watch in sync with your private VibeRooms room on Netflix or sites you enable — chat, reactions, and playback control in one overlay.
```

**Long description**

Use the AMO description block in section 2 above (it works for both stores).

**What’s new / release notes for 0.4.2**

```text
- Embedded player access stays consistent on sites with custom ports, and linked player entries are stored in the same canonical form used by browser permissions.
- Declining an embedded player permission prompt no longer leaves stale linked-player state behind; it is reconciled the next time the popup opens.
- Disabling a site now tolerates missing script registrations and concurrent permission changes, and cleans up linked players reliably.
- Embedded player setup handles overlapping permission flows without losing links.
```

**Release notes for 0.4.1**

```text
- Fixed enabling an embedded player from the popup: the browser permission prompt now opens from the click instead of failing with "permissions.request may only be called from a user input handler".
```

**Release notes for 0.4.0**

```text
- Embedded iframe players now sync: same-origin iframes, open shadow roots, and cross-origin player origins enabled from the popup's "Embedded player" card.
- Content scripts register for all frames, and the popup scans reachable frames for visible player iframes.
- Disabling a parent site cleans up linked player permissions; standalone-enabled players stay on. Revoking access from browser settings is cleaned up too.
```

**Release notes for 0.3.0**

```text
- Chat bubbles are grouped by sender: own messages are right-aligned, other members show a colored name once per group, and system lines appear as subtle centered pills.
- Chat history scrolls cleanly with a stable thin scrollbar; auto-scroll pauses while you read older messages and a “New messages” pill jumps back down.
- The overlay panel can be resized from its top-left corner (double-click resets; size is remembered).
- The launcher shows the room member count next to the unread badge, and a short message peek appears above it when minimized (including your own echoed messages).
- Updated brand mark: the dark-tile VibeRooms arch + orange play icon is now used in the extension icon, popup, overlay header, and launcher; renamed to VibeRooms Sync and Watch night.
- Works on Netflix out of the box. On other sites, open the popup and click "Enable on this site" (or paste a site link under "Enable a different site…"); the browser asks to confirm that site only, and "Disable on this site" removes it.
- Includes the popup installed-version badge, “New version is ready” notice with latest ZIP link, and desktop-only Watch night entry point.
```

---

## 6. Checklist before hitting submit

- [ ] `npm run typecheck` passes.
- [ ] `npm test` passes.
- [ ] `npm run build` passes and `client/public/viberooms-netflix-sync.zip` is fresh.
- [ ] Production ZIP built with `VIBEROOMS_SERVER_URL=https://<your-render-service>.onrender.com`.
- [ ] `manifest.json` has version `0.4.2`, `activeTab` + `scripting` permissions,
      `optional_host_permissions` for http/https, and the `data_collection_permissions`
      required list.
- [ ] `npx --yes web-ext lint --source-dir extension/dist` → 0 errors (2 expected warnings:
      Firefox ignores `background.service_worker`; `DANGEROUS_EVAL` in bundled
      `engine.io-client` fallback).
- [ ] Privacy policy URL live: `https://<your-vercel-domain>/privacy`.
- [ ] `extension/store-assets/` logo, screenshots, and promo tile look right.
- [ ] Store builds uploaded from `extension/store-assets/viberooms-netflix-sync-v0.4.2.zip`.
- [ ] After approval, send both store URLs back so the guide can link them.

## 7. After both stores approve

Once the listings are live, the next small change is to link them from the in-app guide:

- Firefox tab: primary **Install from Firefox Add-ons** button linking to the AMO listing
  (sideload stays as fallback).
- Chrome/Edge tab: **Install from Microsoft Edge Add-ons** link for Edge users, with the ZIP
  still covering Chrome, Brave, and Opera.
- Landing page VibeRooms Sync section: mention the store listings.

Send the two URLs and I’ll wire them in.
