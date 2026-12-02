// Іконки застосунку (PWA): звичайні 192/512, «маскувальні» 192/512 з безпечною зоною і 180 для iOS із icons/videocut.svg.
//   node scripts/make-icons.mjs        (потрібні Playwright і Chromium)
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const ROOT = new URL('..', import.meta.url).pathname;
const svg = readFileSync(resolve(ROOT, 'icons/videocut.svg'), 'utf8');
// маскувальна версія: фон на весь квадрат без закруглень, знак зменшений, щоб його не обрізала маска (безпечна зона 80%)
const maskable = svg.replace(/<rect x="\.8"[^>]*\/>/, '').replace(/rx="(15|14\.2)"/g, 'rx="0"').replace('translate(32 33.5) scale(1.1)', 'translate(32 33.5) scale(.9)');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox'] });
const p = await b.newPage();
async function shot(markup, size, file, transparent) {
  await p.setViewportSize({ width: size, height: size });
  await p.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${markup}`);
  writeFileSync(resolve(ROOT, file), await p.screenshot({ omitBackground: transparent, clip: { x: 0, y: 0, width: size, height: size } }));
  console.log('записано', file);
}
await shot(svg, 192, 'icons/videocut-192.png', true); await shot(svg, 512, 'icons/videocut-512.png', true);
await shot(maskable, 192, 'icons/videocut-maskable-192.png', false); await shot(maskable, 512, 'icons/videocut-maskable-512.png', false);
await shot(maskable, 180, 'icons/videocut-180.png', false); // iOS сам заокруглює кути: потрібен суцільний квадрат
// значки для вкладки браузера й Windows: 16/32/48 у одному .ico (PNG усередині) та favicon.svg
const ico = [];
for (const n of [16, 32, 48]) { await p.setViewportSize({ width: 256, height: 256 }); await p.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${n}px;height:${n}px}</style>${svg}`); ico.push({ n, png: await p.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: n, height: n } }) }); }
const head = Buffer.alloc(6); head.writeUInt16LE(1, 2); head.writeUInt16LE(ico.length, 4);
let off = 6 + 16 * ico.length; const dirs = [];
for (const { n, png } of ico) { const d = Buffer.alloc(16); d[0] = n; d[1] = n; d.writeUInt16LE(1, 4); d.writeUInt16LE(32, 6); d.writeUInt32LE(png.length, 8); d.writeUInt32LE(off, 12); off += png.length; dirs.push(d); }
const icoBuf = Buffer.concat([head, ...dirs, ...ico.map(i => i.png)]);
writeFileSync(resolve(ROOT, 'icons/videocut.ico'), icoBuf); writeFileSync(resolve(ROOT, 'favicon.ico'), icoBuf); writeFileSync(resolve(ROOT, 'favicon.svg'), svg);
console.log('записано icons/videocut.ico, favicon.ico, favicon.svg');
await b.close();
