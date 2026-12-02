// Режим телефона (макет А): перегляд завжди зверху, під ним таймлайн із нерухомим курсором по центру,
// знизу рядок інструментів. Бібліотека й параметри відкриваються знизу шторкою, перегляд при цьому лишається видно.
import { S, on, select, outputSize } from './state.js';
import { $, icon, toast } from './ui.js';
import { showTab, showProject } from './panels.js';
import { splitAt, duplicateSel, deleteSel, addOverlay } from './ops.js';
import { setPhoneTimeline } from './timeline.js';
import { setPage } from './color-ui.js';

// телефон: вузький екран, або сенсорний до 900 пікселів завширшки, або сенсорний у горизонтальному положенні (низький)
export const PHONE_Q = '(max-width:700px), (pointer:coarse) and (max-width:900px), (pointer:coarse) and (max-height:500px)';
const TOOLS = [
  ['add', 'plus', 'Додати', 'lib', 'media'],
  ['text', 'text', 'Текст', 'lib', 'text'],
  ['elements', 'shapes', 'Елементи', 'lib', 'elements'],
  ['hide', 'blur', 'Приховати', 'act'],
  ['captions', 'cc', 'Субтитри', 'lib', 'captions'],
  ['color', 'wand', 'Колір', 'act'],
  ['props', 'sliders', 'Параметри', 'insp'],
];
// сторінка «Колір»: граф, рецепти й параметри вузла показуємо по одному, перегляд лишається зверху
const COLOR_TABS = [
  ['back', 'film', 'Монтаж'],
  ['graph', 'grip', 'Вузли'],
  ['recipes', 'sparkle', 'Рецепти'],
  ['node', 'sliders', 'Вузол'],
];
const onColor = () => document.body.dataset.page === 'color';
const ACTIONS = [
  ['split', 'split', 'Розділити'],
  ['dup', 'copy', 'Дублювати'],
  ['props', 'sliders', 'Параметри'],
  ['del', 'trash', 'Видалити'],
  ['done', 'check', 'Готово'],
];
let bar, grab, sheet = null; // sheet: { kind, tab }
let hasBar = false;

export const isPhone = () => document.body.classList.contains('phone');

function closeSheet() {
  if (onColor() && document.body.dataset.ctab === 'node') { setColorTab('graph'); return; }
  document.body.classList.remove('show-lib', 'show-insp');
  sheet = null; paint();
}
export function openSheet(kind, tab) {
  if (sheet && sheet.kind === kind && sheet.tab === tab) return closeSheet();
  document.body.classList.toggle('show-lib', kind === 'lib');
  document.body.classList.toggle('show-insp', kind === 'insp');
  if (kind === 'lib') showTab(tab);
  else if (!S.sel) showProject(true);
  sheet = { kind, tab };
  const label = TOOLS.find(t => t[4] === tab)?.[2] || '';
  grab.querySelector('b').textContent = kind === 'insp' ? (S.sel ? 'Параметри' : 'Параметри проєкту') : label;
  paint();
}

function paint() {
  if (!bar) return;
  const color = onColor();
  const hasSel = !color && !!S.sel && !document.body.classList.contains('recording');
  const mode = color ? 'color' : hasSel ? 'ctx' : 'tools';
  const key = mode + '|' + (sheet ? sheet.kind + sheet.tab : '');
  if (bar.dataset.key !== key) {
    bar.dataset.key = key; bar.dataset.mode = mode;
    const list = color ? COLOR_TABS : hasSel ? ACTIONS : TOOLS;
    bar.innerHTML = list.map(([id, ic, label]) => `<button type="button" class="pb-btn" data-act="${id}" aria-label="${label}"><span data-icon="${ic}"></span><i>${label}</i></button>`).join('');
    bar.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
  }
  if (color) { const t = document.body.dataset.ctab || 'graph'; for (const b of bar.querySelectorAll('.pb-btn')) b.classList.toggle('on', b.dataset.act === t); return; }
  for (const b of bar.querySelectorAll('.pb-btn')) {
    const t = TOOLS.find(x => x[0] === b.dataset.act);
    const act = !hasSel && t ? sheet && sheet.kind === t[3] && (t[3] === 'insp' || sheet.tab === t[4]) : hasSel && b.dataset.act === 'props' && sheet && sheet.kind === 'insp';
    b.classList.toggle('on', !!act);
  }
}

function setColorTab(tab) {
  document.body.dataset.ctab = tab;
  document.body.classList.toggle('show-insp', tab === 'node');
  sheet = tab === 'node' ? { kind: 'insp', tab: 'node' } : null;
  if (tab === 'node') grab.querySelector('b').textContent = 'Параметри вузла';
  paint();
}
function onBar(e) {
  const b = e.target.closest('.pb-btn'); if (!b) return;
  const a = b.dataset.act, t = TOOLS.find(x => x[0] === a);
  if (bar.dataset.mode === 'color') {
    if (a === 'back') { document.body.dataset.ctab = 'graph'; document.body.classList.remove('show-insp'); sheet = null; return setPage('edit'); }
    setColorTab(a); return;
  }
  if (bar.dataset.mode === 'tools' && a === 'color') return setPage('color');
  if (bar.dataset.mode === 'tools' && a === 'hide') { // розмиття чи піксельність: область з’являється на перегляді, параметри — у шторці
    if (!S.project.clips.length) return toast('Спершу додайте відео');
    closeSheet(); addOverlay('blur'); if (S.sel) openSheet('insp'); return;
  }
  if (bar.dataset.mode === 'tools' && t) return openSheet(t[3], t[4]);
  if (a === 'split') splitAt();
  else if (a === 'dup') duplicateSel();
  else if (a === 'del') deleteSel();
  else if (a === 'props') openSheet('insp');
  else if (a === 'done') { closeSheet(); select(null); }
}

function build() {
  if (hasBar) return;
  hasBar = true;
  bar = document.createElement('nav'); bar.id = 'phoneBar'; bar.setAttribute('aria-label', 'Інструменти');
  grab = document.createElement('div'); grab.id = 'sheetGrab'; grab.innerHTML = '<span class="sg-handle"></span><b></b><button type="button" class="btn btn-sm btn-primary">Готово</button>';
  document.body.append(grab, bar);
  bar.addEventListener('click', onBar);
  grab.querySelector('button').addEventListener('click', closeSheet);
  new MutationObserver(() => { if (onColor()) { if (!document.body.dataset.ctab || document.body.dataset.ctab === 'node') setColorTab('graph'); else setColorTab(document.body.dataset.ctab); } else { document.body.classList.remove('show-insp'); sheet = null; delete document.body.dataset.ctab; paint(); } }).observe(document.body, { attributes: true, attributeFilter: ['data-page'] });
  on('select', () => { paint(); if (sheet && sheet.kind === 'insp') grab.querySelector('b').textContent = S.sel ? 'Параметри' : 'Параметри проєкту'; });
  on('project', () => { if (S.sel && !document.querySelector('.it.sel')) paint(); });
}

// висота перегляду підлаштовується під кадр: широке відео не лишає порожнього чорного поля, а вертикальне отримує більше місця;
// усе, що лишилось, віддаємо таймлайну
function fitStage() {
  const b = document.body;
  if (!b.classList.contains('phone') || b.classList.contains('land')) { b.style.removeProperty('--stage-h'); return; }
  const { W, H } = outputSize(), vh = innerHeight, w = innerWidth;
  const want = Math.max(0.28 * vh, Math.min(0.5 * vh, w * H / W + 36));
  const v = Math.round(want) + 'px';
  if (b.style.getPropertyValue('--stage-h') !== v) { b.style.setProperty('--stage-h', v); requestAnimationFrame(() => window.dispatchEvent(new Event('vc-stage'))); }
}
export function initPhone() {
  const mq = matchMedia(PHONE_Q), land = matchMedia('(orientation:landscape)');
  const apply = () => {
    const ph = mq.matches || /[?&]phone=1/.test(location.search);
    document.body.classList.toggle('phone', ph);
    document.body.classList.toggle('land', ph && land.matches);
    if (ph) { build(); paint(); } else { closeSheet(); }
    setPhoneTimeline(ph);
    fitStage();
    window.dispatchEvent(new Event('resize')); // перегляд і таймлайн перераховують розміри
  };
  on('project', fitStage); addEventListener('resize', fitStage);
  mq.addEventListener?.('change', apply); land.addEventListener?.('change', apply);
  apply();
}
