import { copyFile, mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const serverUrl = (
  process.env.VIBEROOMS_SERVER_URL ||
  process.env.VITE_SERVER_URL ||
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
  await copyFile(path.join(root, 'src', file), path.join(dist, file));
}

const manifest = JSON.parse(await readFile(path.join(dist, 'manifest.json'), 'utf8'));
console.log(
  `Built ${manifest.name} v${manifest.version} for ${serverUrl} -> ${path.relative(process.cwd(), dist)}`,
);
