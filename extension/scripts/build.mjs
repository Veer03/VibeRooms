import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { EXTENSION_VERSION, EXTENSION_ZIP_FILENAME } from '../../shared/dist/index.js';
import { createZip } from './zip.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.resolve(root, '..', 'client', 'public');
const dist = path.join(root, 'dist');
const zipPath = path.join(publicDir, EXTENSION_ZIP_FILENAME);
const serverUrl = (
  process.env.VIBEROOMS_SERVER_URL?.trim() ||
  process.env.VITE_SERVER_URL?.trim() ||
  'http://localhost:4000'
).replace(/\/+$/, '');

const define = {
  __VIBEROOMS_SERVER_URL__: JSON.stringify(serverUrl),
};

const shared = {
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome110', 'firefox115'],
  define,
  logLevel: 'info',
  sourcemap: false,
  minify: false,
};

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

await Promise.all([
  build({
    ...shared,
    entryPoints: [path.join(root, 'src/background.ts')],
    outfile: path.join(dist, 'background.js'),
  }),
  build({
    ...shared,
    entryPoints: [path.join(root, 'src/content/index.ts')],
    outfile: path.join(dist, 'content.js'),
  }),
  build({
    ...shared,
    entryPoints: [path.join(root, 'src/popup.ts')],
    outfile: path.join(dist, 'popup.js'),
  }),
]);

for (const file of ['manifest.json', 'popup.html', 'popup.css']) {
  await cp(path.join(root, 'src', file), path.join(dist, file));
}
await cp(path.join(root, 'src/icons'), path.join(dist, 'icons'), { recursive: true });

const manifest = JSON.parse(await readFile(path.join(dist, 'manifest.json'), 'utf8'));
// Keep the packaged manifest, popup version badge, and server handshake on the
// same version defined in shared/src/extension.ts.
manifest.version = EXTENSION_VERSION;
await writeFile(path.join(dist, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

const installNote = `VibeRooms Sync v${EXTENSION_VERSION}
===========================

Server: ${serverUrl}

Free sideload install. No browser store account or developer fee.

CHROME, EDGE, BRAVE, OPERA (desktop)
1. Keep this folder unzipped somewhere permanent (it must contain manifest.json).
2. Open chrome://extensions
   Edge: edge://extensions - Brave: brave://extensions - Opera: opera://extensions
3. Turn on Developer mode.
4. Click "Load unpacked" and select this unzipped folder.
5. Pin "VibeRooms Sync" from the puzzle-piece menu.

FIREFOX (desktop)
1. Keep this folder unzipped.
2. Open about:debugging#/runtime/this-firefox
3. Click "Load Temporary Add-on..." and choose manifest.json in this folder.
4. Pin "VibeRooms Sync" from the extensions menu.
Note: Firefox clears temporary add-ons when it restarts. For a permanent free
install, sign the extension on addons.mozilla.org, or use Firefox Developer
Edition / Nightly with signature checks disabled.

A NEWER VERSION IS OUT?
The VibeRooms download link always serves the latest ZIP, and the popup shows
the version you are running. When a newer version is ready, the popup says so.
To move to it:
1. Download the latest ZIP and unzip it over the SAME folder you already loaded
   (replace the existing files).
2. Click Reload on chrome://extensions (Edge: edge://extensions). On Firefox,
   click Reload next to the temporary add-on in about:debugging.
Your browser keeps the same extension folder, so pairing and settings stay.

THEN PAIR
1. In a private VibeRooms room, open Watch night and copy the one-time code.
2. On Netflix, open the VibeRooms Sync popup, enter the code, and press Pair.
3. Start a movie or episode and open the VibeRooms Sync launcher on the page for chat
   and sync. Keep the VibeRooms tab open if you want voice chat. The code expires
   after 10 minutes and works once.

OTHER SITES
Netflix works automatically. For another site, open its page, click the VibeRooms Sync
icon, and click "Enable on this site" (or paste the site link under "Enable a
different site..."). Your browser asks you to confirm access to that site only, and
you can click "Disable on this site" later. Then pair or reload the page as usual.
If the page hosts its player in an embedded iframe, the popup shows an "Embedded
player" card - click "Enable" next to the player site and confirm access for that
origin too. Disabling the parent site removes linked player access.
`;
await writeFile(path.join(dist, 'INSTALL.txt'), installNote, 'utf8');

async function collect(dir, prefix = '') {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collect(full, relative)));
    } else {
      files.push({ name: relative, data: await readFile(full) });
    }
  }
  return files;
}

const files = await collect(dist);
await mkdir(publicDir, { recursive: true });
await writeFile(zipPath, createZip(files));

console.log(
  `Built ${manifest.name} v${manifest.version} for ${serverUrl} -> ${path.relative(process.cwd(), dist)}`,
);
console.log(
  `Packaged ${files.length} files -> ${path.relative(process.cwd(), zipPath)} (${(
    (await readFile(zipPath)).length / 1024
  ).toFixed(1)} KB)`,
);
