// Список файлів для офлайн-режиму й версія service worker: версія — хеш усіх цих файлів, тож будь-яка правка дає оновлення.
//   node scripts/sw-build.mjs          — оновити sw.js
//   node scripts/sw-build.mjs --check  — лише перевірити (код виходу 1, якщо застаріло)
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, relative, join } from 'node:path';
const ROOT = new URL('..', import.meta.url).pathname;
const walk = d => readdirSync(d).flatMap(n => { const f = join(d, n); return statSync(f).isDirectory() ? walk(f) : [f]; });
const files = new Set(['index.html', 'manifest.webmanifest', 'favicon.ico', 'favicon.svg', 'videocut-app/app.css', 'videocut-app/theme.js', 'fonts/fonts.css']);
for (const f of walk(resolve(ROOT, 'videocut-app/js'))) files.add(relative(ROOT, f));
for (const f of walk(resolve(ROOT, 'videocut-app/vendor'))) if (/\.(m?js|wasm)$/.test(f)) files.add(relative(ROOT, f));
for (const f of walk(resolve(ROOT, 'icons'))) if (/\.(png|svg|ico)$/.test(f)) files.add(relative(ROOT, f));
// шрифти з fonts.css: беремо лише ті, що справді підключені
for (const m of readFileSync(resolve(ROOT, 'fonts/fonts.css'), 'utf8').matchAll(/url\(\s*['"]?([^)'"]+)['"]?\s*\)/g)) files.add('fonts/' + m[1].replace(/^\.\//, ''));
const list = [...files].filter(f => { try { statSync(resolve(ROOT, f)); return true; } catch { console.error('немає файлу з переліку:', f); process.exitCode = 1; return false; } }).sort();
const h = createHash('sha256'); for (const f of list) { h.update(f); h.update(readFileSync(resolve(ROOT, f))); }
const version = h.digest('hex').slice(0, 12);
const urls = ['./', ...list.map(f => f === 'index.html' ? 'index.html' : f)];
const block = `/* precache */\nconst VERSION = '${version}';\nconst PRECACHE = ${JSON.stringify(urls)};\n/* /precache */`;
const src = readFileSync(resolve(ROOT, 'sw.js'), 'utf8'), next = src.replace(/\/\* precache \*\/[\s\S]*?\/\* \/precache \*\//, block);
if (process.argv.includes('--check')) { if (next !== src) { console.error('sw.js: список файлів чи версія застаріли. Запустіть node scripts/sw-build.mjs'); process.exit(1); } console.log(`sw.js актуальний (${urls.length} файлів, версія ${version})`); }
else { writeFileSync(resolve(ROOT, 'sw.js'), next); console.log(`sw.js: ${urls.length} файлів, версія ${version}`); }
