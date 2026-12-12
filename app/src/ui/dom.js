// 화면 공통 도구. 사용자가 넣은 글자는 언제나 esc()를 거친다.

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let uid = 0;
export const nid = (p = 'x') => `${p}${(uid += 1)}`;

// '!' 버튼 + 숨은 설명. html은 이 앱이 만든 안전한 문자열만 넣는다.
export function bang(html, label = '설명 보기') {
  const id = nid('tip');
  return `<button type="button" class="bang" aria-expanded="false" aria-controls="${id}" aria-label="${esc(label)}">!</button><div class="tip" id="${id}" hidden>${html}</div>`;
}

// 아코디언. key가 있으면 다시 그려도 열림 상태를 기억한다.
export const openKeys = new Set();
export function acc(key, summaryHtml, bodyHtml, { open = false, cls = '' } = {}) {
  const isOpen = openKeys.has(key) || (open && !openKeys.has('closed:' + key));
  return `<details class="acc ${cls}" data-key="${esc(key)}"${isOpen ? ' open' : ''}><summary>${summaryHtml}<span class="chev" aria-hidden="true"></span></summary><div class="acc-body">${bodyHtml}</div></details>`;
}

export function trackAccordions(root) {
  root.addEventListener(
    'toggle',
    (e) => {
      const d = e.target;
      if (!(d instanceof HTMLDetailsElement) || !d.dataset.key) return;
      const k = d.dataset.key;
      if (d.open) {
        openKeys.add(k);
        openKeys.delete('closed:' + k);
      } else {
        openKeys.delete(k);
        openKeys.add('closed:' + k);
      }
    },
    true,
  );
  root.addEventListener('click', (e) => {
    const b = e.target.closest('.bang');
    if (!b) return;
    e.preventDefault();
    const tip = document.getElementById(b.getAttribute('aria-controls'));
    if (!tip) return;
    const open = b.getAttribute('aria-expanded') === 'true';
    b.setAttribute('aria-expanded', String(!open));
    tip.hidden = open;
  });
}

const pad = (n) => String(n).padStart(2, '0');
import { shopClock, SHOP_TZ } from '../core/clock.js';
export { shopClock, SHOP_TZ };
export function todayIso(d = new Date()) { return shopClock(d).day; }
export const shopHour = (d = new Date()) => shopClock(d).hour;
export function daysBetween(aIso, bIso) {
  const [ay, am, ad] = aIso.split('-').map(Number);
  const [by, bm, bd] = bIso.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 864e5);
}
const WD = ['일', '월', '화', '수', '목', '금', '토'];
export function koDate(isoStr, withWeekday = true) {
  const [y, m, d] = isoStr.split('-').map(Number);
  const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${m}월 ${d}일${withWeekday ? ` (${WD[w]})` : ''}`;
}
export function dday(n) {
  if (n === 0) return '오늘';
  if (n === 1) return '내일';
  return n > 0 ? `${n}일 남음` : `${-n}일 지남`;
}

// 한 장씩 넘기는 카드 묶음. 휴대폰 사진첩·스토리와 같은 손버릇:
// 다음 카드 끝이 살짝 보이고(넘길 수 있다는 신호), 아래 점이 위치를 알려 준다.
export function carousel(id, slides, { start = 0, sync = '', label = '' } = {}) {
  const n = slides.length;
  const s = Math.max(0, Math.min(start, n - 1));
  const dots = n > 1
    ? `<div class="dots" role="group" aria-label="${esc(label || '카드 위치')}">${slides
        .map((_, i) => `<button type="button" class="dot${i === s ? ' on' : ''}" data-act="car-go" data-car="${esc(id)}" data-i="${i}" aria-label="${i + 1}번째 / ${n}"${i === s ? ' aria-current="true"' : ''}></button>`)
        .join('')}</div>`
    : '';
  return `<ul class="car${n > 1 ? ' peek' : ''}" id="${esc(id)}" data-start="${s}"${sync ? ` data-sync="${esc(sync)}"` : ''}${label ? ` aria-label="${esc(label)}"` : ''}>${slides.join('')}</ul>${dots}`;
}

// 기록 시각은 UTC로 저장하고, 화면에는 그 기기의 현지 시각으로 보여 준다 (독일: UTC+1/+2).
export function localDay(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso || '').slice(0, 10);
  return shopClock(d).day; // 가게(베를린) 날짜
}
export function hhmm(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso || '').slice(11, 16);
  const c = shopClock(d); // 가게(베를린) 시각
  return `${String(c.hour).padStart(2, '0')}:${String(c.minute).padStart(2, '0')}`;
}
