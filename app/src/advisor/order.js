// 발주 제안 (집 부엌: 장보기 목록).
// 시뮬레이션에서 사장님 시간을 가장 크게 줄인 지렛대: 기록된 재고·매입을 '다음 행동'으로 바꾼다.
// 원칙: 숫자는 기록에서만 나온다. 양을 모르면 지어내지 않고 '얼마나?'로 묻는다. 보내는 건 사람이 한다(메시지 복사).
import { isSnoozed } from './basket.js';
import { activePurchases } from '../core/cost.js';
import { shopDay } from '../core/clock.js';

const day = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const diff = (a, b) => Math.round((day(b) - day(a)) / 86400000);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };

// 그 재료를 그 단위로 산 기록: 영수증·사장님 말(가격 있음) + 인박스 '샀음'(가격 없어도)
export function buyHistory(state, ing, unit) {
  const out = [];
  for (const p of activePurchases(ing)) {
    if (p.packUnit !== unit || !Number.isFinite(p.packQty) || p.packQty <= 0 || !p.date) continue;
    if (p.source === 'owner' && p.note === '인박스') continue; // 인박스 사건과 겹치므로 사건 쪽을 쓴다
    out.push({ date: String(p.date).slice(0, 10), qty: p.packQty, supplier: p.source === 'receipt' && p.note ? p.note.split(' · ')[0] : '' });
  }
  for (const e of state.events || []) {
    if (e.kind !== 'purchase' || e.status !== 'confirmed' || e.name !== ing.name || e.unit !== unit || !Number.isFinite(e.qty) || e.qty <= 0) continue;
    out.push({ date: shopDay(e.at), qty: e.qty, supplier: '' });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export function orderSuggestions(state, today, { leadDays = 2 } = {}) {
  const out = [];
  for (const ing of state.ingredients) {
    const st = (state.stock || {})[ing.id];
    if (!st || !Number.isFinite(st.qty)) continue;
    const reportDay = (st.at || today).slice(0, 10);
    const ordered = (state.orders || {})[ing.id];
    if (ordered && ordered >= reportDay) continue;          // 마지막 재고 보고 뒤에 이미 주문함
    if (isSnoozed(state, `order:${ing.id}`, today)) continue;
    const hist = buyHistory(state, ing, st.unit).filter((h) => diff(h.date, today) <= 120);
    const typical = hist.length ? median(hist.slice(-5).map((h) => h.qty)) : null;
    let rate = null;
    if (hist.length >= 2) {
      const span = diff(hist[0].date, hist[hist.length - 1].date);
      const used = hist.slice(0, -1).reduce((a, h) => a + h.qty, 0);
      if (span >= 3) rate = used / span;                        // 하루에 쓰는 양 (산 간격으로 추정)
    }
    const supplier = [...hist].reverse().find((h) => h.supplier)?.supplier || '';
    if (st.qty === 0) {
      out.push({ ingredientId: ing.id, name: ing.name, de: ing.de || '', qty: typical, unit: st.unit, urgency: 'out', supplier,
        reason: `다 떨어짐 · ${reportDay.slice(5).replace('-', '.')} ${st.by || ''}`.trim(),
        how: typical !== null ? `평소 한 번에 ${fmt(typical)}${unitWord(st.unit)} 샀음` : '평소 사는 양을 아직 모릅니다' });
      continue;
    }
    if (rate && rate > 0) {
      const sinceReport = Math.max(0, diff(reportDay, today));
      const left = st.qty - rate * sinceReport;
      const daysLeft = left / rate;
      if (daysLeft <= leadDays) {
        out.push({ ingredientId: ing.id, name: ing.name, de: ing.de || '', qty: typical, unit: st.unit, urgency: 'low', supplier,
          reason: `약 ${Math.max(0, Math.round(daysLeft * 10) / 10)}일분 남음`,
          how: `${reportDay.slice(5).replace('-', '.')}에 ${fmt(st.qty)}${unitWord(st.unit)} · 하루 약 ${fmt(rate)}${unitWord(st.unit)} 씀 (산 간격으로 추정)` });
      }
    }
  }
  return out.sort((a, b) => (a.urgency === 'out' ? 0 : 1) - (b.urgency === 'out' ? 0 : 1) || a.name.localeCompare(b.name));
}

const fmt = (x) => String(Math.round(x * 10) / 10).replace('.', ',');
const KO_UNIT = { pc: '개' };
export const unitWord = (u) => KO_UNIT[u] || u || '';
const DE_UNIT = { 팩: 'Packung', 망: 'Netz', 병: 'Flasche', 캔: 'Dose', 상자: 'Kiste', 봉지: 'Beutel', pc: 'Stück', 판: 'Lage', 단: 'Bund', 통: 'Becher', 모: 'Block', 근: '× 600 g' };

// 가게 이름에서 괄호 안 메모(예: '(체험)')는 손님·거래처에게 보내지 않는다
export const shopTitle = (n) => String(n || '').replace(/\s*[(（][^)）]*[)）]\s*/g, ' ').trim();
// 독일어 글에 한글 이름이 그대로 들어갔는지
export const hasHangul = (t) => /[\u3131-\uD79D]/.test(String(t || ''));

// 공급업체에 보낼 문장. 가게는 독일어(공급업체가 독일 업체), 집은 한국어 장보기 목록.
export function orderMessage(items, lang = 'de', shopName = '') {
  const groups = {};
  for (const it of items) (groups[it.supplier || ''] ||= []).push(it);
  const parts = [];
  for (const [sup, list] of Object.entries(groups)) {
    if (lang === 'de') {
      parts.push([
        `Hallo${sup ? ` ${sup}` : ''},`,
        'wir möchten bitte bestellen:',
        // 거래처는 독일 업체: 독일어 이름을 쓰고, 양을 모르면 물음표 대신 '평소만큼'
        ...list.map((it) => (it.qty !== null ? `- ${fmt(it.qty)} ${DE_UNIT[it.unit] || it.unit} ${it.de || it.name}` : `- ${it.de || it.name} (Menge wie üblich)`).replace(/\s+/g, ' ')),
        'Vielen Dank!',
        shopTitle(shopName),
      ].filter(Boolean).join('\n'));
    } else {
      parts.push([`${sup ? `[${sup}] ` : ''}장보기 목록`, ...list.map((it) => `- ${it.name} ${it.qty !== null ? `${fmt(it.qty)}${unitWord(it.unit)}` : '(얼마나?)'}`)].join('\n'));
    }
  }
  return parts.join('\n\n');
}

// 거래처 한 곳에 보낼 글 (주문 방식에 따라): 보내는 곳 = 주문 · 정해진 날 오는 곳 = 다음 배달에 더해 달라는 부탁 · 가서 사는 곳 = 장보기 목록
export function supplierMessage(group, lang = 'de', shopName = '') {
  const name = group.card ? group.card.name : '';
  const items = group.items.map((it) => ({ ...it, supplier: name }));
  if (group.mode === 'pickup') {
    return [`[${name || '장보기'}] 장보기 목록`, ...items.map((it) => `- ${it.name}${it.de ? ` (${it.de})` : ''} ${it.qty !== null ? `${fmt(it.qty)}${unitWord(it.unit)}` : '(얼마나?)'}`)].join('\n');
  }
  if (group.mode === 'standing' && lang === 'de') {
    return [
      `Hallo${name ? ` ${name}` : ''},`,
      'bitte bei der nächsten Lieferung zusätzlich:',
      ...items.map((it) => (it.qty !== null ? `- ${fmt(it.qty)} ${DE_UNIT[it.unit] || it.unit} ${it.de || it.name}` : `- ${it.de || it.name} (Menge wie üblich)`).replace(/\s+/g, ' ')),
      'Vielen Dank!',
      shopTitle(shopName),
    ].filter(Boolean).join('\n');
  }
  return orderMessage(items, lang, shopName);
}
