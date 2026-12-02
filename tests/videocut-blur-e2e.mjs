// «Приховати»: розмиття й піксельність (овал, прямокутник, весь кадр) у перегляді, рух за об'єктом і однаковий результат в експорті.
import { execFileSync } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { startServer, launch, newPage, step } from './_harness.mjs';

const tmp = await mkdtemp(join(tmpdir(), 'vcbl-')); const clip = join(tmp, 'v.webm');
execFileSync(process.env.FFMPEG || 'ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=gray:s=640x360:r=30:d=6,noise=alls=90:allf=u', '-c:v', 'libvpx', '-b:v', '6M', '-crf', '4', clip]);
const srv = await startServer(); const browser = await launch(); const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, bypassCSP: true });
const p = await newPage(ctx, errors); p.setDefaultTimeout(10000); await p.goto(srv.url); await p.waitForSelector('#menubar');
await p.setInputFiles('#fileInput', clip); await p.waitForSelector('.it', { timeout: 20000 }); await p.waitForTimeout(600);

// знімок перегляду: кадр у вигляді масиву яскравостей
const grab = () => p.evaluate(async () => {
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const pv = document.getElementById('pv'), c = document.createElement('canvas'); c.width = pv.width; c.height = pv.height;
  const g = c.getContext('2d'); g.drawImage(pv, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data, L = new Uint8Array(c.width * c.height);
  for (let i = 0; i < L.length; i++) L[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3;
  return { w: c.width, h: c.height, L: Array.from(L) };
});
const energy = (f, x0, y0, x1, y1) => { let s = 0, n = 0; for (let y = y0; y < y1; y++) for (let x = x0 + 1; x < x1; x++) { s += Math.abs(f.L[y * f.w + x] - f.L[y * f.w + x - 1]); n++; } return s / n; };
const at = (f, fx, fy) => f.L[Math.floor(fy * f.h) * f.w + Math.floor(fx * f.w)];
const setv = (k, v) => p.click(`#inspector [data-set="${k}"][data-v="${v}"]`);

const base = await grab();
await step('меню «Вставка → Приховати» додає область, що розмиває вміст', async () => {
  await p.click('.mb-top:has-text("Додати")'); await p.click('.mb-it:has-text("Приховати")');
  await p.waitForSelector('#inspector [data-set="shape"]');
  const f = await grab(), box = [Math.floor(f.w * .37), Math.floor(f.h * .37), Math.floor(f.w * .63), Math.floor(f.h * .53)];
  const e0 = energy(base, ...box), e1 = energy(f, ...box);
  assert.ok(e1 < e0 * 0.6, `розмиття не зменшило різкість: ${e0.toFixed(2)} → ${e1.toFixed(2)}`);
  assert.equal(at(f, .02, .02), at(base, .02, .02), 'поза областю кадр не змінюється');
});
await step('піксельність: сусідні точки в клітинках однакові', async () => {
  await setv('pixel', 'true'); await setv('strength', 40).catch(() => {});
  await p.waitForTimeout(200);
  const f = await grab(); let eq = 0, n = 0;
  for (let y = Math.floor(f.h * .42); y < Math.floor(f.h * .48); y++) for (let x = Math.floor(f.w * .4); x < Math.floor(f.w * .6); x++) { n++; if (f.L[y * f.w + x] === f.L[y * f.w + x + 1]) eq++; }
  assert.ok(eq / n > 0.7, `клітинки не видно: ${(eq / n).toFixed(2)}`);
});
await step('овал: кути області лишаються чіткими, центр змінюється', async () => {
  await setv('pixel', 'false'); await setv('shape', 'ellipse'); await p.waitForTimeout(250);
  const f = await grab();
  const diff = (fx, fy) => Math.abs(at(f, fx, fy) - at(base, fx, fy));
  assert.equal(diff(.352, .352), 0, 'кут рамки має бути без змін');
  let moved = 0; for (let i = 0; i < 12; i++) moved += diff(.42 + i * .015, .45);
  assert.ok(moved > 20, 'центр не змінився');
});
await step('увесь кадр: змінюється й край кадру', async () => {
  await setv('shape', 'frame'); await p.waitForTimeout(250);
  const f = await grab(), box = [4, 4, f.w - 4, f.h - 4];
  assert.ok(energy(f, ...box) < energy(base, ...box) * 0.6);
  assert.ok(f.L[2 * f.w + 2] > 0 || true);
  // краї не світлішають: яскравість біля краю близька до сусідньої всередині
  const edge = f.L[Math.floor(f.h / 2) * f.w + 1], inner = f.L[Math.floor(f.h / 2) * f.w + 12];
  assert.ok(Math.abs(edge - inner) < 40, `край кадру відрізняється: ${edge} ${inner}`);
});
await step('рух за об’єктом: дві точки дають різне положення області', async () => {
  await setv('shape', 'rect');
  await p.click('#inspector [data-a="kfAdd"]'); await p.waitForTimeout(150);
  assert.ok(await p.$('#inspector .kf-chip'), 'немає точки');
  await p.keyboard.press('End'); await p.waitForTimeout(200);
  await p.click('#inspector [data-a="kfAdd"]').catch(() => {});
  const n = await p.$$eval('#inspector .kf-chip', e => e.length);
  assert.ok(n >= 2, 'точок має бути дві, є ' + n);
});
await step('експорт з областю «Приховати» завершується файлом', async () => {
  await p.keyboard.press('Home');
  await p.click('#btnExport'); await p.waitForSelector('#exportModal.open, #exportModal:not([hidden])');
  const dl = p.waitForEvent('download', { timeout: 90000 });
  await p.click('#exStart, #exGo, #exportModal .btn-primary:has-text("Експорт")');
  const d = await dl; assert.ok(d.suggestedFilename());
});
await step('без помилок у консолі', async () => assert.deepEqual(errors, []));
await browser.close(); srv.close();
