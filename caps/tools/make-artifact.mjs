// Copies the game into a folder ready to be published as a Claude artifact:
//   node tools/make-artifact.mjs <empty folder>
// Two things differ from the PWA. Three.js comes from a public CDN (the same version, byte for byte, as vendor/),
// and the parts that only make sense when installed (service worker, manifest, the way back to the list of games,
// licence copy, tools) stay out.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';
const from = fileURLToPath(new URL('..', import.meta.url)), to = process.argv[2];
if (!to) { console.error('usage: node tools/make-artifact.mjs <empty folder>'); process.exit(1); }
if (existsSync(to) && readdirSync(to).length) { console.error(`${to} is not empty`); process.exit(1); }

mkdirSync(join(to, 'vendor'), { recursive: true });
for (const name of ['js', 'style.css', 'icons/icon-180.png', 'icons/icon-192.png']) cpSync(join(from, name), join(to, name), { recursive: true });
writeFileSync(join(to, 'vendor/three.module.min.js'), `// Three.js r170 (MIT licence, © three.js authors), from its public CDN.\nexport * from '${THREE_URL}';\n`);

const cut = (text, piece) => { if (!text.includes(piece)) throw new Error(`index.html no longer has: ${piece}`); return text.replace(piece, ''); };
let page = readFileSync(join(from, 'index.html'), 'utf8');
page = cut(page, '<link rel="manifest" href="manifest.webmanifest">\n');
page = cut(page, '<script src="../juegos.js" data-on="#title:not([hidden])" data-class="key small" defer></script>\n');
page = page.replace('<link rel="stylesheet" href="style.css">', `<link rel="stylesheet" href="style.css">\n<link rel="modulepreload" href="${THREE_URL}">`);
writeFileSync(join(to, 'index.html'), page);

const list = (dir, at = '') => readdirSync(join(dir, at), { withFileTypes: true }).flatMap(f => (f.isDirectory() ? list(dir, join(at, f.name)) : [join(at, f.name)]));
console.log(list(to).join('\n'));
