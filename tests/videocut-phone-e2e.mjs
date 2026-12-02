// Режим телефона: перегляд завжди видно, таймлайн із курсором по центру, шторки, цілі дотику, горизонтальне положення.
import { execFileSync } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { startServer, launch, newPage, step } from './_harness.mjs';

const tmp = await mkdtemp(join(tmpdir(), 'vcph-')); const clip = join(tmp, 'v.webm');
execFileSync(process.env.FFMPEG || 'ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=30:duration=12', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=12', '-c:v', 'libvpx', '-b:v', '600k', '-c:a', 'libopus', '-shortest', clip]);
const srv = await startServer(); const browser = await launch(); const errors = [];
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
const open = async vp => {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true, bypassCSP: true, userAgent: UA });
  const p = await newPage(ctx, errors); await p.goto(srv.url); await p.waitForSelector('#menubar');
  await p.setInputFiles('#fileInput', clip); await p.waitForSelector('.it', { timeout: 20000 }); await p.waitForTimeout(500);
  return { ctx, p };
};
const box = (p, sel) => p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, b: r.bottom, r: r.right }; }, sel);
const time = p => p.evaluate(() => parseFloat(document.getElementById('trTime').textContent.replace(/[^\d.]/g, '')));

let { ctx, p } = await open({ width: 390, height: 844 });

await step('телефон: режим увімкнено, сторінка не прокручується вбік, бібліотека й параметри не займають екран', async () => {
  assert.ok(await p.evaluate(() => document.body.classList.contains('phone') && document.body.classList.contains('phone-tl')));
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  for (const s of ['.lib', '#inspector']) assert.equal(await p.evaluate(s => getComputedStyle(document.querySelector(s)).display, s), 'none', s);
});
await step('перегляд зверху: помітної висоти й над таймлайном', async () => {
  const v = await box(p, '#pv'), t = await box(p, '#tl');
  assert.ok(v.h > 150 && v.w > 300, JSON.stringify(v));
  assert.ok(v.b <= t.y + 1, 'перегляд не має заходити на таймлайн');
});
await step('цілі дотику: кнопки нижнього рядка, верхньої смуги й програвання не менші за 44 пікселі', async () => {
  for (const s of ['#phoneBar .pb-btn', '#btnPlay', '#btnUndo', '#btnExport', '.mb-burger', '#btnFrameBack']) {
    const b = await box(p, s); assert.ok(b.w >= 43.5 && b.h >= 43.5, s + ' ' + JSON.stringify(b));
  }
});
await step('прокрутка таймлайна перемотує: курсор по центру', async () => {
  const t0 = await time(p);
  await p.evaluate(() => { document.getElementById('tlScroll').scrollLeft = 150; });
  await p.waitForFunction(() => parseFloat(document.getElementById('trTime').textContent.replace(/[^\d.]/g, '')) > 1);
  const t1 = await time(p);
  assert.ok(t1 > t0 + 1, `час не змінився: ${t0} → ${t1}`);
  const sc = await box(p, '#tlScroll'), pl = await p.evaluate(() => { const r = document.querySelector('#tl .tl-main').getBoundingClientRect(); return r.x + r.width / 2; });
  assert.ok(Math.abs(pl - (sc.x + sc.w / 2)) < 2);
});
await step('перемотування кнопками рухає таймлайн під курсором', async () => {
  const s0 = await p.evaluate(() => document.getElementById('tlScroll').scrollLeft);
  await p.tap('#btnFrameFwd'); await p.tap('#btnFrameFwd'); await p.tap('#btnFrameFwd');
  await p.waitForTimeout(200);
  const s1 = await p.evaluate(() => document.getElementById('tlScroll').scrollLeft);
  assert.ok(s1 > s0, `прокрутка не змінилась ${s0} → ${s1}`);
});
await step('щипок двома пальцями змінює масштаб таймлайна', async () => {
  const w0 = (await box(p, '.it')).w;
  const c = await ctx.newCDPSession(p);
  const sc = await box(p, '#tlScroll'), y = sc.y + 90, cx = sc.x + sc.w / 2;
  const pts = d => [{ x: cx - d, y, id: 1 }, { x: cx + d, y, id: 2 }];
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(30) });
  for (let d = 30; d <= 90; d += 10) await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(d) });
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForTimeout(300);
  const w1 = (await box(p, '.it')).w;
  assert.ok(w1 > w0 * 1.5, `ширина кліпа ${w0} → ${w1}`);
});
await step('короткий дотик виділяє кліп, внизу з’являються дії; «Готово» знімає виділення', async () => {
  await p.evaluate(() => document.getElementById('tlScroll').scrollLeft = 200);
  await p.waitForTimeout(200);
  const b = await box(p, '.it'); const x = Math.max(b.x + 20, 30), y = b.y + b.h / 2;
  await p.touchscreen.tap(Math.min(x, 360), y);
  await p.waitForSelector('#phoneBar[data-mode=ctx]');
  assert.deepEqual(await p.$$eval('#phoneBar .pb-btn', e => e.map(x => x.dataset.act)), ['split', 'dup', 'props', 'del', 'done']);
  await p.tap('#phoneBar [data-act=done]');
  await p.waitForSelector('#phoneBar[data-mode=tools]');
});
await step('шторка «Текст»: відкривається знизу, перегляд лишається видно й не стискається', async () => {
  const v0 = await box(p, '#pv');
  await p.tap('#phoneBar [data-act=text]');
  await p.waitForSelector('body.show-lib');
  const v1 = await box(p, '#pv'), sh = await box(p, '.lib'), bar = await box(p, '#phoneBar');
  assert.ok(Math.abs(v1.h - v0.h) < 2, 'перегляд змінив розмір');
  assert.ok(v1.b <= sh.y + 46, `шторка закриває перегляд: ${v1.b} ${sh.y}`);
  assert.ok(sh.b <= bar.y + 1);
  await p.tap('#phoneBar [data-act=text]');
  await p.waitForFunction(() => !document.body.classList.contains('show-lib'));
});
await step('шторка параметрів кліпа з кнопкою «Готово»', async () => {
  await p.tap('#phoneBar [data-act=props]');
  await p.waitForSelector('body.show-insp');
  assert.ok((await box(p, '#sheetGrab')).h > 30);
  await p.tap('#sheetGrab button');
  await p.waitForFunction(() => !document.body.classList.contains('show-insp'));
});
await step('меню відкривається одним списком', async () => {
  await p.tap('.mb-burger'); await p.waitForSelector('.mb-dd');
  const d = await box(p, '.mb-dd'); assert.ok(d.r <= 392 && d.x >= 0);
  await p.keyboard.press('Escape'); await p.mouse.click(200, 300);
});
await step('сторінка «Колір»: граф, рецепти й параметри вузла по черзі, перегляд зверху', async () => {
  if (await p.$('#phoneBar[data-mode=ctx]')) await p.tap('#phoneBar [data-act=done]');
  await p.tap('#phoneBar [data-act=color]');
  await p.waitForFunction(() => document.body.dataset.page === 'color');
  assert.deepEqual(await p.$$eval('#phoneBar .pb-btn', e => e.map(x => x.dataset.act)), ['back', 'graph', 'recipes', 'node']);
  const v = await box(p, '#pv'), cg = await box(p, '#cgPanel');
  assert.ok(v.h > 120 && v.b <= cg.y + 1, 'перегляд має бути над графом');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'сторінка «Колір» не має прокручуватись убік');
  assert.equal(await p.evaluate(() => getComputedStyle(document.getElementById('cgRec')).display), 'none');
  await p.tap('#phoneBar [data-act=recipes]');
  assert.notEqual(await p.evaluate(() => getComputedStyle(document.getElementById('cgRec')).display), 'none');
  await p.tap('#phoneBar [data-act=node]'); await p.waitForSelector('body.show-insp');
  const sh = await box(p, '#clrInsp'); assert.ok(sh.h > 100 && (await box(p, '#pv')).b <= sh.y + 46);
  await p.tap('#sheetGrab button'); await p.waitForFunction(() => !document.body.classList.contains('show-insp'));
  await p.tap('#phoneBar [data-act=back]'); await p.waitForFunction(() => document.body.dataset.page === 'edit');
  assert.ok(await p.$('#phoneBar [data-act=color]'));
});
await step('вікна на телефоні: виїжджають знизу, вміщуються, без дрібних елементів; довідка з порадами замість клавіш', async () => {
  for (const [open, sel] of [[async () => p.tap('#btnExport'), '#exportModal'], [async () => { await p.tap('.mb-burger'); await p.locator('.mb-dd .mb-it', { hasText: 'Гарячі клавіші' }).first().tap(); }, '#helpModal']]) {
    await open(); await p.waitForSelector(sel + '.open'); await p.waitForTimeout(450);
    const r = await p.evaluate(s => { const m = document.querySelector(s + ' .modal'), b = m.getBoundingClientRect(); return { x: b.x, w: b.width, b: b.bottom, h: b.height, ox: m.scrollWidth > m.clientWidth + 1, small: [...m.querySelectorAll('button:not([data-icon])')].filter(x => x.getBoundingClientRect().height && x.getBoundingClientRect().height < 38).length }; }, sel);
    assert.ok(r.x === 0 && r.w === 390 && r.b >= 843, sel + ' не притиснуте до низу ' + JSON.stringify(r));
    assert.ok(!r.ox, sel + ' прокручується вбік');
    if (sel === '#helpModal') assert.ok(await p.evaluate(() => getComputedStyle(document.querySelector('.touch-help')).display !== 'none' && getComputedStyle(document.querySelector('.kgrid')).display === 'none'));
    await p.keyboard.press('Escape'); await p.evaluate(() => document.querySelectorAll('.overlay.open').forEach(o => o.classList.remove('open')));
  }
});
await ctx.close();

({ ctx, p } = await open({ width: 844, height: 390 }));
await step('горизонтально: перегляд ліворуч на всю висоту, таймлайн і інструменти праворуч', async () => {
  assert.ok(await p.evaluate(() => document.body.classList.contains('land')));
  const v = await box(p, '#pv'), t = await box(p, '#tl'), b = await box(p, '#phoneBar');
  assert.ok(v.r <= t.x + 1, 'перегляд має бути ліворуч від таймлайна');
  assert.ok(v.h > 150, JSON.stringify(v));
  assert.ok(b.x >= t.x - 1 && b.y >= t.b - 1);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.documentElement.scrollHeight <= innerHeight + 1));
});
await ctx.close();

await step('комп’ютер: розкладка без змін (режим телефона вимкнений)', async () => {
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 } }); const d = await newPage(c, errors);
  await d.goto(srv.url); await d.waitForSelector('#menubar');
  assert.ok(!(await d.evaluate(() => document.body.classList.contains('phone'))));
  assert.equal(await d.evaluate(() => getComputedStyle(document.querySelector('.lib')).display), 'flex');
  await c.close();
});
await step('без помилок у консолі', async () => assert.deepEqual(errors, []));
await browser.close(); srv.close();
