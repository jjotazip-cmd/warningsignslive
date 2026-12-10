import { stageLiveKit } from './stage-livekit.mjs';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const root = new URL('../', import.meta.url);
const output = new URL('cloudflare-preview-assets/', root);
await mkdir(output, { recursive: true });

const page = await stageLiveKit(await readFile(new URL('index.html', root), 'utf8'));
const accountStartup = "setAccountMode('login');refreshAccount();";
if (page.split(accountStartup).length !== 2 || !page.includes('</head>')) {
  throw new Error('O HTML mudou. Confira a inicialização das contas antes de publicar a prévia.');
}
const cloudflarePage = page
  .replace('id="account-button"', 'id="account-button" hidden')
  .replace(accountStartup, `setAccountMode('login');
fetch('/.netlify/functions/account-capabilities', { cache: 'no-store' })
  .then(response => response.ok ? response.json() : null)
  .then(config => {
    if (config?.accountsEnabled) {
      $('#account-button').hidden = false;
      refreshAccount();
    }
  }).catch(() => {});`)
  .replace('</head>', '<style>#account-button[hidden]{display:none!important}</style>\n</head>');
const embeddedAssets = new Map();
const extensions = { 'image/png': 'png', 'image/jpeg': 'jpg', 'audio/mpeg': 'mp3' };
const stagedPage = cloudflarePage.replace(/data:(image\/png|image\/jpeg|audio\/mpeg);base64,([A-Za-z0-9+/=]{100000,})/g,
  (_, mime, base64) => {
    const bytes = Buffer.from(base64, 'base64');
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 24);
    const filename = `${hash}.${extensions[mime]}`;
    embeddedAssets.set(filename, bytes);
    return `/preview-assets/${filename}`;
  });
if (Buffer.byteLength(stagedPage) > 5 * 1024 * 1024) {
  throw new Error('O HTML excede o limite de 5 MiB da prévia temporária.');
}
await mkdir(new URL('preview-assets/', output), { recursive: true });
await Promise.all([...embeddedAssets].map(([name, bytes]) =>
  writeFile(new URL(`preview-assets/${name}`, output), bytes)));
await writeFile(new URL('index.html', output), stagedPage);

await Promise.all([
  cp(new URL('assets/', root), new URL('assets/', output), { recursive: true }),
  cp(new URL('icon-512.png', root), new URL('icon-512.png', output)),
]);

const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', root), 'utf8'));
manifest.icons = [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }];
await writeFile(new URL('manifest.webmanifest', output), JSON.stringify(manifest, null, 2) + '\n');
