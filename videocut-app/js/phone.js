// Режим телефона (макет А): перегляд завжди зверху, під ним таймлайн із нерухомим курсором по центру,
// знизу рядок інструментів. Бібліотека й параметри відкриваються знизу шторкою, перегляд при цьому лишається видно.
import { S, on, select } from './state.js';
import { $, icon, toast } from './ui.js';
import { showTab, showProject } from './panels.js';
import { splitAt, duplicateSel, deleteSel, addOverlay } from './ops.js';
import { setPhoneTimeline } from './timeline.js';

// телефон: вузький екран, або сенсорний до 900 пікселів завширшки, або сенсорний у горизонтальному положенні (низький)
export const PHONE_Q = '(max-width:700px), (pointer:coarse) and (max-width:900px), (pointer:coarse) and (max-height:500px)';
const TOOLS = [
  ['add', 'plus', 'Додати', 'lib', 'media'],
  ['text', 'text', 'Текст', 'lib', 'text'],
  ['elements', 'shapes', 'Елементи', 'lib', 'elements'],
  ['hide', 'blur', 'Приховати', 'act'],
  ['captions', 'cc', 'Субтитри', 'lib', 'captions'],
  ['props', 'sliders', 'Параметри', 'insp'],
];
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
  const hasSel = !!S.sel && !document.body.classList.contains('recording');
  const mode = hasSel ? 'ctx' : 'tools';
  const key = mode + '|' + (sheet ? sheet.kind + sheet.tab : '');
  if (bar.dataset.key !== key) {
    bar.dataset.key = key; bar.dataset.mode = mode;
    const list = hasSel ? ACTIONS : TOOLS;
    bar.innerHTML = list.map(([id, ic, label]) => `<button type="button" class="pb-btn" data-act="${id}" aria-label="${label}"><span data-icon="${ic}"></span><i>${label}</i></button>`).join('');
    bar.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
  }
  for (const b of bar.querySelectorAll('.pb-btn')) {
    const t = TOOLS.find(x => x[0] === b.dataset.act);
    const act = !hasSel && t ? sheet && sheet.kind === t[3] && (t[3] === 'insp' || sheet.tab === t[4]) : hasSel && b.dataset.act === 'props' && sheet && sheet.kind === 'insp';
    b.classList.toggle('on', !!act);
  }
}

function onBar(e) {
  const b = e.target.closest('.pb-btn'); if (!b) return;
  const a = b.dataset.act, t = TOOLS.find(x => x[0] === a);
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
  on('select', () => { paint(); if (sheet && sheet.kind === 'insp') grab.querySelector('b').textContent = S.sel ? 'Параметри' : 'Параметри проєкту'; });
  on('project', () => { if (S.sel && !document.querySelector('.it.sel')) paint(); });
}

export function initPhone() {
  const mq = matchMedia(PHONE_Q), land = matchMedia('(orientation:landscape)');
  const apply = () => {
    const ph = mq.matches || /[?&]phone=1/.test(location.search);
    document.body.classList.toggle('phone', ph);
    document.body.classList.toggle('land', ph && land.matches);
    if (ph) { build(); paint(); } else { closeSheet(); }
    setPhoneTimeline(ph);
    window.dispatchEvent(new Event('resize')); // перегляд і таймлайн перераховують розміри
  };
  mq.addEventListener?.('change', apply); land.addEventListener?.('change', apply);
  apply();
}
