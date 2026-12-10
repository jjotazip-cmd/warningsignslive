import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const output = new URL('cloudflare-preview-assets/', root);
await mkdir(output, { recursive: true });

const page = await readFile(new URL('index.html', root), 'utf8');
const accountStartup = "setAccountMode('login');refreshAccount();";
if (page.split(accountStartup).length !== 2 || !page.includes('</head>')) {
  throw new Error('O HTML mudou. Confira a inicialização das contas antes de publicar a prévia.');
}
const guestPage = page
  .replace(accountStartup, "setAccountMode('login');")
  .replace('</head>', '<style>#account-button{display:none!important}</style>\n</head>');
await writeFile(new URL('index.html', output), guestPage);

await Promise.all([
  cp(new URL('assets/', root), new URL('assets/', output), { recursive: true }),
  cp(new URL('icon-512.png', root), new URL('icon-512.png', output)),
]);

const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', root), 'utf8'));
manifest.icons = [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }];
await writeFile(new URL('manifest.webmanifest', output), JSON.stringify(manifest, null, 2) + '\n');
