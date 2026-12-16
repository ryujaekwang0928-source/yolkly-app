// 거래처 장부: 사장이 미리 입력하지 않는다. 영수증·전자 인보이스·말로 남긴 매입의 판매처 이름에서 저절로 생기고,
// 재료마다 '주로 사는 곳'을 매입 기록에서 배운다. 사장은 처음 [보내기]를 누를 때 주문 방식·연락처·마감만 한 번 정한다.
// 원칙: 보내는 것은 사람(버튼 1탭). 어디서 살지는 앱이 바꾸지 않는다(다른 곳 단가는 보여 주기만).
// 순수 함수만 (schema.js가 불러 쓰므로 schema를 불러오지 않는다).

export const SUP_MODES = ['send', 'pickup', 'standing'];       // 보내서 받는 곳 · 가서 사 오는 곳 · 정해진 날 오는 곳
export const SUP_CHANNELS = ['whatsapp', 'email', 'phone', 'web'];
export const MODE_INFO = {
  send: { ko: '보내서 받아요', de: 'Bestellung senden' },
  pickup: { ko: '직접 가서 사요', de: 'Selbst einkaufen' },
  standing: { ko: '정해진 날 와요', de: 'Feste Lieferung' },
};
export const CHANNEL_INFO = {
  whatsapp: { ko: 'WhatsApp', de: 'WhatsApp' },
  email: { ko: '메일', de: 'E-Mail' },
  phone: { ko: '전화', de: 'Telefon' },
  web: { ko: '웹샵·앱', de: 'Webshop/App' },
};
const DOW_KO = ['일', '월', '화', '수', '목', '금', '토'];
const DOW_DE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
export const dowKo = (d) => DOW_KO[d];
export const dowDe = (d) => DOW_DE[d];

// 판매처 이름 → 비교용 열쇠 (회사 형태·기호를 떼고 소문자)
const LEGAL = /\b(gmbh|mbh|ug|ag|kg|ohg|gbr|ek|e k|co|kgaa|se|ltd|inc|haftungsbeschränkt|deutschland|germany)\b/g;
export function supplierKey(name) {
  return String(name || '').normalize('NFKC').toLowerCase()
    .replace(/[&.,()'"/+_\-–·:;]/g, ' ').replace(LEGAL, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
}
// 같은 거래처인가: 열쇠가 같거나, 짧은 쪽의 낱말이 긴 쪽 앞부분과 같을 때 ("metro" = "metro cash carry")
export function sameSupplier(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  if (s.length < 3) return false;
  const sw = s.split(' ');
  const lw = l.split(' ');
  return sw.length <= lw.length && sw.every((w, i) => lw[i] === w);
}
// 고정 아이디 (저장하기 전에도 같은 거래처는 같은 아이디)
export function supplierId(key) {
  let h = 5381;
  for (const ch of String(key)) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0;
  return `sx_${h.toString(36)}`;
}

// 매입 한 건의 판매처 이름 (영수증: "판매처 · 품목", 말·사진 제안: "판매처 · 출처"). 확실할 때만.
const SOURCE_LABELS = new Set(['사진', '음성', '전자 인보이스', 'AI 에이전트', '이메일 자동 수신', '인박스']);
export function purchaseSupplier(p) {
  if (!p || p.stornoOf || typeof p.note !== 'string') return '';
  const parts = p.note.split(' · ').map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2 || SOURCE_LABELS.has(parts[0])) return '';
  return parts[0].slice(0, 60);
}

// 취소되지 않은 매입만 (취소 전표와 그 원본은 빼고)
const livePurchases = (ing) => { const list = ing.purchases || []; const cancelled = new Set(list.filter((p) => p.stornoOf).map((p) => p.stornoOf)); return list.filter((p) => !p.stornoOf && !cancelled.has(p.id)); };

// 매입 기록에서 본 거래처들
export function seenSuppliers(state) {
  const by = new Map();
  for (const ing of state.ingredients || []) {
    for (const p of livePurchases(ing)) {
      const name = purchaseSupplier(p);
      const key = supplierKey(name);
      if (!key) continue;
      const hit = [...by.keys()].find((k) => sameSupplier(k, key)) || key;
      const cur = by.get(hit) || { key: hit, name, count: 0, last: '', ings: new Set() };
      cur.count += 1;
      if ((p.date || '') >= cur.last) { cur.last = p.date || cur.last; cur.name = cur.name || name; }
      cur.ings.add(ing.id);
      by.set(hit, cur);
    }
  }
  return [...by.values()];
}

const cleanCard = (c) => ({
  id: c.id, name: c.name, key: c.key, mode: SUP_MODES.includes(c.mode) ? c.mode : null,
  channel: SUP_CHANNELS.includes(c.channel) ? c.channel : '', phone: c.phone || '', email: c.email || '', url: c.url || '',
  cutoff: c.cutoff || '', days: Array.isArray(c.days) ? c.days : [], hidden: c.hidden === true, saved: c.saved === true,
  count: c.count || 0, last: c.last || '',
});

// 거래처 카드 전체: 저장한 카드 + 매입 기록에서 저절로 생긴 카드 (저장 전)
export function suppliersOf(state) {
  const stored = (state.suppliers || []).map((c) => ({ ...c, saved: true }));
  const out = stored.map((c) => ({ ...c, count: 0, last: '' }));
  for (const seen of seenSuppliers(state)) {
    const hit = out.find((c) => sameSupplier(c.key, seen.key));
    if (hit) { hit.count += seen.count; if (seen.last > hit.last) hit.last = seen.last; continue; }
    out.push({ id: supplierId(seen.key), name: seen.name, key: seen.key, mode: null, count: seen.count, last: seen.last });
  }
  return out.map(cleanCard).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
export const findSupplier = (state, id) => suppliersOf(state).find((c) => c.id === id) || null;
export const supplierByName = (state, name) => { const k = supplierKey(name); return k ? suppliersOf(state).find((c) => sameSupplier(c.key, k)) || null : null; };

// 재료마다 '주로 사는 곳': 사장이 고른 곳 > 최근 매입 5건 중 가장 자주 산 곳(같으면 최근) · 다른 곳은 마지막 값과 함께
export function supplierOptions(state, ing) {
  const cards = suppliersOf(state);
  const recent = livePurchases(ing).filter((p) => purchaseSupplier(p)).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const per = new Map();
  for (const p of recent) {
    const card = cards.find((c) => sameSupplier(c.key, supplierKey(purchaseSupplier(p))));
    if (!card) continue;
    const cur = per.get(card.id) || { card, n: 0, last: null };
    cur.n += 1;
    cur.last = p;
    per.set(card.id, cur);
  }
  const last5 = recent.slice(-5).map((p) => cards.find((c) => sameSupplier(c.key, supplierKey(purchaseSupplier(p))))).filter(Boolean);
  const tally = new Map();
  last5.forEach((c, i) => { const t = tally.get(c.id) || { n: 0, at: -1 }; tally.set(c.id, { n: t.n + 1, at: i }); });
  const learned = [...tally.entries()].sort((a, b) => b[1].n - a[1].n || b[1].at - a[1].at)[0];
  const chosen = ing.supplierId && cards.find((c) => c.id === ing.supplierId);
  const main = chosen || (learned ? cards.find((c) => c.id === learned[0]) : null) || null;
  const lastOf = (x) => (x && x.last ? { date: x.last.date || '', grossCents: Number.isInteger(x.last.grossCents) ? x.last.grossCents : null, qty: x.last.packQty, unit: x.last.packUnit || '' } : null);
  return {
    main,
    picked: Boolean(chosen),
    others: [...per.values()].filter((x) => !main || x.card.id !== main.id).map((x) => ({ card: x.card, last: lastOf(x) })),
    mainLast: main && per.get(main.id) ? lastOf(per.get(main.id)) : null,
  };
}

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const toMin = (hm) => (HM.test(hm || '') ? Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3)) : null);
const dowOf = (day) => new Date(`${day}T12:00:00Z`).getUTCDay();
// 오늘 이 거래처에 주문하는 날인가 (요일을 안 정했으면 매일)
export const orderDayToday = (card, today) => !card || !card.days || !card.days.length || card.days.includes(dowOf(today));
export function nextOrderDay(card, today) {
  if (!card || !card.days || !card.days.length) return null;
  const d = dowOf(today);
  for (let i = 1; i <= 7; i += 1) if (card.days.includes((d + i) % 7)) return (d + i) % 7;
  return null;
}

// 연락처 다듬기 (저장·링크용)
export const cleanPhone = (v) => { const d = String(v || '').replace(/[^\d+]/g, ''); const n = d.startsWith('+') ? `+${d.slice(1).replace(/\+/g, '')}` : d.startsWith('00') ? `+${d.slice(2)}` : d.startsWith('0') ? `+49${d.slice(1)}` : d; return /^\+?\d{6,15}$/.test(n) ? n : ''; };
export const cleanEmail = (v) => { const e = String(v || '').trim().slice(0, 120); return /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(e) ? e : ''; };
export const cleanUrl = (v) => { const u = String(v || '').trim().slice(0, 200); return /^https:\/\/[^\s<>"]+$/i.test(u) ? u : ''; };

// 보내기 링크 (사람이 마지막에 보낸다): WhatsApp은 채워진 대화창, 메일은 메일 앱, 전화는 전화 걸기, 웹샵은 그 주소
export function sendLink(card, text, shopName = '') {
  if (!card) return '';
  if (card.channel === 'whatsapp' && card.phone) return `https://wa.me/${card.phone.replace('+', '')}?text=${encodeURIComponent(text)}`;
  if (card.channel === 'email' && card.email) return `mailto:${card.email}?subject=${encodeURIComponent(`Bestellung${shopName ? ` – ${shopName}` : ''}`)}&body=${encodeURIComponent(text)}`;
  if (card.channel === 'phone' && card.phone) return `tel:${card.phone}`;
  if (card.channel === 'web' && card.url) return card.url;
  return '';
}
// 보내기에 연락처가 더 필요한가
export const needsContact = (card) => Boolean(card && card.mode === 'send' && !sendLink(card, 'x'));

// 오늘 발주 계획: 발주 제안을 거래처별로 나눈다 (제안 계산은 advisor/order.js orderSuggestions)
export function orderPlan(state, today, suggestions, { minutes = null } = {}) {
  const groups = new Map();
  for (const it of suggestions) {
    const ing = (state.ingredients || []).find((i) => i.id === it.ingredientId);
    const opt = ing ? supplierOptions(state, ing) : { main: null, others: [] };
    const card = opt.main && !opt.main.hidden ? opt.main : null;
    const gid = card ? card.id : '';
    const g = groups.get(gid) || { id: gid, card, items: [] };
    g.items.push({ ...it, supplier: card ? card.name : '', others: opt.others, picked: opt.picked });
    groups.set(gid, g);
  }
  return [...groups.values()].map((g) => {
    const c = g.card;
    const cut = c ? toMin(c.cutoff) : null;
    const dayOk = orderDayToday(c, today);
    return {
      ...g,
      mode: c ? c.mode : null,
      dayOk,
      nextDay: dayOk ? null : nextOrderDay(c, today),
      cutoff: c && cut !== null ? c.cutoff : '',
      minutesLeft: cut !== null && minutes !== null && dayOk ? cut - minutes : null,
      late: cut !== null && minutes !== null && dayOk && minutes > cut,
    };
  }).sort((a, b) => (a.card ? 0 : 1) - (b.card ? 0 : 1) || ((a.minutesLeft ?? 9999) - (b.minutesLeft ?? 9999)) || String(a.card && a.card.name).localeCompare(String(b.card && b.card.name)));
}

// 홈 '지금'에 띄울 주문 마감 (사장): 오늘 주문하는 날이고 마감 전인 '보내는' 거래처만, 가까운 순 2곳까지
export function orderDeadlines(plan, { peak = false } = {}) {
  return plan
    .filter((g) => g.card && (g.mode === 'send' || g.mode === 'standing') && g.dayOk && g.cutoff && g.minutesLeft !== null && g.minutesLeft >= 0)
    .filter((g) => !peak || g.minutesLeft <= 60)
    .map((g) => ({ id: g.id, name: g.card.name, cutoff: g.cutoff, n: g.items.length, minutesLeft: g.minutesLeft, soon: g.minutesLeft <= 120 }))
    .slice(0, 2);
}

// 카드 저장 모양으로 다듬기 (schema.js · 가게 저장 공통)
export function normalizeSupplier(c) {
  if (!c || typeof c !== 'object') return null;
  const name = String(c.name || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 60);
  const key = supplierKey(name);
  if (!key) return null;
  return {
    id: /^s[x_][a-z0-9_]{1,30}$/i.test(c.id || '') ? c.id : supplierId(key),
    name, key,
    mode: SUP_MODES.includes(c.mode) ? c.mode : null,
    channel: SUP_CHANNELS.includes(c.channel) ? c.channel : '',
    phone: cleanPhone(c.phone), email: cleanEmail(c.email), url: cleanUrl(c.url),
    cutoff: HM.test(c.cutoff || '') ? c.cutoff : '',
    days: [...new Set((Array.isArray(c.days) ? c.days : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort(),
    hidden: c.hidden === true,
  };
}
