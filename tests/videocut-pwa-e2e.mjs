// PWA: манифест і значки, повнота кешу service worker, робота без мережі, прийом файлів зі «Поділитися».
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { startServer, launch, newPage, step, ROOT } from './_harness.mjs';

const tmp = await mkdtemp(join(tmpdir(), 'vcpwa-'));
const clip = join(tmp, 'клип.webm');
execFileSync(process.env.FFMPEG || 'ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=30:duration=2', '-c:v', 'libvpx', '-b:v', '300k', clip]);
const srv = await startServer();
const browser = await launch();
const errors = [];

await step('манифест: поля, значки, ярлики, обмін файлами', async () => {
  const m = JSON.parse(readFileSync(join(ROOT, 'manifest.webmanifest'), 'utf8'));
  assert.equal(m.display, 'standalone');
  assert.ok(m.name && m.short_name && m.lang === 'uk');
  assert.ok(m.theme_color && m.background_color);
  const sizes = new Set(m.icons.map(i => `${i.sizes}:${i.purpose || 'any'}`));
  for (const k of ['192x192:any', '512x512:any', '192x192:maskable', '512x512:maskable']) assert.ok(sizes.has(k), 'немає значка ' + k);
  for (const i of m.icons) assert.ok(statSync(join(ROOT, i.src)).size > 500, i.src);
  assert.ok(m.shortcuts.length >= 2);
  assert.equal(m.share_target.method, 'POST');
  assert.equal(m.share_target.enctype, 'multipart/form-data');
});

await step('кеш service worker охоплює всі модулі, стилі, шрифти й vendor', async () => {
  const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8');
  const list = JSON.parse(sw.match(/const PRECACHE = (\[.*?\]);/s)[1]);
  const walk = d => readdirSync(join(ROOT, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
  for (const f of walk('videocut-app/js')) assert.ok(list.includes(f) || list.includes('./' + f), 'не в кеші: ' + f);
  for (const f of ['index.html', 'manifest.webmanifest', 'videocut-app/app.css', 'videocut-app/theme.js', 'fonts/fonts.css']) assert.ok(list.some(x => x.replace(/^\.\//, '') === f), 'не в кеші: ' + f);
});

const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, acceptDownloads: true, bypassCSP: true });
const page = await newPage(ctx, errors);
await page.goto(srv.url + '/?sw=1');
await page.waitForFunction(() => document.querySelector('#menubar'));

await step('service worker запускається й кешує оболонку', async () => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  const n = await page.evaluate(async () => (await (await caches.open((await caches.keys()).find(k => k.startsWith('vc-core-')))).keys()).length);
  assert.ok(n > 80, 'у кеші лише ' + n);
});

await step('без мережі редактор відкривається з кешу', async () => {
  await page.reload(); // щоб сторінка вже керувалась воркером
  await page.evaluate(() => navigator.serviceWorker.controller || new Promise(r => navigator.serviceWorker.addEventListener('controllerchange', r)));
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForSelector('#menubar');
  assert.ok(await page.evaluate(() => document.body.classList.contains('offline')));
  await ctx.setOffline(false);
});

await step('«Поділитися»: файл потрапляє в проєкт', async () => {
  const buf = readFileSync(clip).toString('base64');
  const status = await page.evaluate(async b64 => {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const fd = new FormData(); fd.append('media', new File([bytes], 'клип.webm', { type: 'video/webm' }));
    const r = await fetch('share-target', { method: 'POST', body: fd });
    return r.url + ' ' + r.status;
  }, buf);
  assert.match(status, /share=1/);
  const keys = await page.evaluate(async () => (await (await caches.open('vc-share')).keys()).length);
  assert.equal(keys, 1);
  await page.goto(srv.url + '/?sw=1&share=1');
  await page.waitForFunction(() => document.querySelector('.clip, .tl-clip, [data-clip]'), null, { timeout: 15000 });
  assert.equal(await page.evaluate(async () => (await (await caches.open('vc-share')).keys()).length), 0);
  assert.ok(!page.url().includes('share='));
});

await step('без помилок у консолі', async () => assert.deepEqual(errors, []));
await browser.close(); srv.close();
