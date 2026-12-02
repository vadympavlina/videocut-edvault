// PWA: реєстрація service worker, оновлення з повідомленням, встановлення на екран, прийом файлів зі «Поділитися»
// й «Відкрити через…», постійне сховище, стан мережі, екран, що не гасне під час довгих операцій.
import { toast } from './ui.js';

const isStandalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches || navigator.standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let deferred = null, reg = null, reloading = false;
const listeners = new Set();
export const onPwa = fn => listeners.add(fn);
const ping = () => listeners.forEach(f => { try { f(); } catch { /* слухач не повинен ламати решту */ } });

export const standalone = isStandalone;
// чи є сенс показувати «Встановити»: браузер дав подію або це iOS Safari поза встановленим застосунком
export const canInstall = () => !isStandalone() && (!!deferred || isIos());
export async function install() {
  if (deferred) { const d = deferred; deferred = null; d.prompt(); try { await d.userChoice; } catch { /* закрили вікно */ } ping(); return true; }
  if (isIos()) { showBar('Щоб встановити: натисніть «Поділитися» у Safari, потім «На початковий екран».', [['Зрозуміло', null]], 9000); return true; }
  toast('Браузер не пропонує встановлення. Відкрийте меню браузера й оберіть «Встановити застосунок».', '', 5000);
  return false;
}

/* ── смуга-сповіщення з кнопками (toast без кнопок для оновлення не годиться) ── */
let barEl = null, barT = 0;
function showBar(text, buttons, ms = 0) {
  barEl?.remove(); clearTimeout(barT);
  const el = document.createElement('div');
  el.className = 'pwa-bar'; el.setAttribute('role', 'status');
  const s = document.createElement('span'); s.textContent = text; el.appendChild(s);
  for (const [label, fn] of buttons) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-sm' + (fn ? ' btn-primary' : ''); b.textContent = label; b.addEventListener('click', () => { el.remove(); if (barEl === el) barEl = null; fn?.(); }); el.appendChild(b); }
  document.body.appendChild(el); barEl = el;
  if (ms) barT = setTimeout(() => { el.remove(); if (barEl === el) barEl = null; }, ms);
}

/* ── service worker та оновлення ── */
const swAllowed = () => 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')
  && !(navigator.webdriver && !/[?&]sw=1/.test(location.search)); // у браузерних тестах service worker вимкнений, якщо його не просили
export async function initPwa({ busy = () => false, importFiles = async () => {}, newProject = () => {}, pickFiles = () => {} } = {}) {
  document.body.classList.toggle('standalone', isStandalone());
  matchMedia('(display-mode: standalone)').addEventListener?.('change', () => { document.body.classList.toggle('standalone', isStandalone()); ping(); });
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; ping(); });
  addEventListener('appinstalled', () => { deferred = null; toast('Редактор встановлено: його тепер можна відкривати з екрана телефона', 'ok', 4500); ping(); });
  const net = () => document.body.classList.toggle('offline', !navigator.onLine);
  addEventListener('offline', () => { net(); toast('Мережі немає. Редактор працює без неї, проєкт зберігається на пристрої.', '', 4500); });
  addEventListener('online', () => { net(); toast('Мережа повернулась', 'ok', 2500); });
  net();

  // файли, передані в застосунок: «Поділитися», «Відкрити через…», ярлики
  const params = new URLSearchParams(location.search);
  const clean = () => history.replaceState(null, '', location.pathname);
  if (params.has('share')) { clean(); const files = await takeShared(); if (files.length) { await importFiles(files); toast(`Додано файлів: ${files.length}`, 'ok'); } }
  else if (params.has('new')) { clean(); newProject(); }
  else if (params.has('pick')) { clean(); pickFiles(); }
  if ('launchQueue' in window) launchQueue.setConsumer(async lp => { const files = []; for (const h of lp.files || []) { try { files.push(await h.getFile()); } catch { /* файл недоступний */ } } if (files.length) { await importFiles(files); } });

  if (!swAllowed()) return;
  const hadController = !!navigator.serviceWorker.controller; // перше встановлення лише бере сторінку під керування, без перезавантаження
  try { reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }); } catch (e) { console.warn('service worker не запустився', e); return; }
  const offer = w => showBar('Є нова версія редактора.', [['Оновити', () => apply(w)], ['Пізніше', null]]);
  const apply = w => { if (busy()) { toast('Спершу дочекайтесь завершення експорту', '', 3500); setTimeout(() => offer(w), 4000); return; } w.postMessage({ type: 'SKIP_WAITING' }); };
  if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
  reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); }); });
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading || !hadController) return; if (busy()) return; reloading = true; location.reload(); });
  // перевіряти оновлення, коли користувач повертається в застосунок (не частіше за раз на півгодини)
  let last = Date.now();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - last > 30 * 60e3) { last = Date.now(); reg.update().catch(() => {}); } });
}

async function takeShared() {
  try {
    const c = await caches.open('vc-share'), out = [];
    for (const req of await c.keys()) { const r = await c.match(req); if (!r) continue; const b = await r.blob(); out.push(new File([b], decodeURIComponent(r.headers.get('x-name') || 'media'), { type: b.type })); await c.delete(req); }
    return out;
  } catch { return []; }
}

/* ── постійне сховище: проєкти й кеш медіа не мають зникати, коли в телефоні мало місця ── */
export async function persistStorage() {
  try {
    if (!navigator.storage?.persist) return null;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch { return null; }
}
export async function storageInfo() {
  try { const e = await navigator.storage.estimate(); return { usage: e.usage || 0, quota: e.quota || 0, persisted: await navigator.storage.persisted?.() }; } catch { return null; }
}

/* ── екран не гасне, поки йде експорт чи відтворення ── */
const locks = new Set(); let sentinel = null;
async function acquire() {
  if (sentinel || !locks.size || !navigator.wakeLock) return;
  try { sentinel = await navigator.wakeLock.request('screen'); sentinel.addEventListener('release', () => { sentinel = null; }); } catch { /* немає дозволу чи вкладка прихована */ }
}
export function holdAwake() {
  const k = {}; locks.add(k); acquire();
  return () => { locks.delete(k); if (!locks.size) { sentinel?.release().catch(() => {}); sentinel = null; } };
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') acquire(); });
