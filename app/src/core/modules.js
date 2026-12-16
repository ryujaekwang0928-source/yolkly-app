// 가게별 기능 켜기/끄기 (enabledModules). 기본은 전부 켜짐 — 값이 없거나 이상하면 켜진 것으로 본다.
// 끄면 화면에서만 사라진다: 기록은 지우지 않고, 다시 켜면 그대로 보인다.
// 루틴 항목은 새로 만들지 않고, 이미 있는 항목에 모듈을 '판정'만 한다 (판정 안 되는 항목은 늘 보인다).
// 순수 함수만 (schema.js·blocks.js가 불러 쓰므로 이 둘을 불러오지 않는다).

export const MODULES = ['haccp', 'handover', 'shifts', 'receipts', 'closingReceipt', 'bep'];
export const MODULE_INFO = {
  haccp: { ko: '위생 온도', de: 'Hygiene-Temperaturen', sub: { ko: '냉장·냉동 온도 기록과 위생 PDF', de: 'Kühltemperaturen und Hygiene-PDF' } },
  handover: { ko: '인수인계', de: 'Übergabe', sub: { ko: '교대 메모·오픈 브리핑·마감 피드백', de: 'Schichtnotizen, Briefing, Abschluss-Feedback' } },
  shifts: { ko: '근무·대타', de: 'Schichten · Vertretung', sub: { ko: '근무표·바꾸기·결근 대타 찾기', de: 'Plan, Tausch, Vertretung' } },
  receipts: { ko: '매입 영수증', de: 'Einkaufsbelege', sub: { ko: '납품·영수증 찍기와 단가', de: 'Lieferungen, Belege, Preise' } },
  closingReceipt: { ko: '마감 영수증', de: 'Tagesabschluss', sub: { ko: '현금 세기·Z-Bon 찍기', de: 'Kasse zählen, Z-Bon' } },
  bep: { ko: '손익분기', de: 'Gewinnschwelle', sub: { ko: '이번 달 손익분기까지 남은 금액', de: 'Was bis zur Gewinnschwelle fehlt' } },
};
// 사장만 쓰는 모듈 (직원 화면에는 원래 없음 — 권한은 perm.js가 따로 막는다)
export const OWNER_MODULES = ['receipts', 'closingReceipt', 'bep'];

export const normalizeModules = (m) => Object.fromEntries(MODULES.map((k) => [k, !(m && typeof m === 'object' && m[k] === false)]));
export const moduleOn = (s, k) => {
  const m = s && s.settings && s.settings.enabledModules;
  return !m || typeof m !== 'object' || m[k] !== false;
};

// 루틴 항목 → 모듈 (연결된 기록 종류로만 판정). null = 어느 모듈에도 속하지 않음 → 늘 보인다
export function moduleOf(item) {
  if (!item) return null;
  if (item.linkedAction === 'temp') return 'haccp';
  if (item.linkedAction === 'cash') return 'closingReceipt';
  if (item.linkedAction === 'delivery') return 'receipts';
  if (typeof item.id === 'string' && /-hand$/.test(item.id)) return 'handover';
  return null;
}
export const itemShown = (item, mods) => {
  const k = moduleOf(item);
  return !k || !mods || typeof mods !== 'object' || mods[k] !== false;
};

// 화면 기능 이름 → 모듈 (plan.js canHere가 함께 본다)
export const FEATURE_MODULE = { cover: 'shifts', baton: 'handover', bep: 'bep', zbon: 'closingReceipt', receipts: 'receipts', haccp: 'haccp', shifts: 'shifts', handover: 'handover' };

// 온보딩에서 고르는 '가장 먼저 편해지고 싶은 것' (끄는 것이 아니라 첫 주 안내 순서만 바꾼다)
export const FOCUS = ['hygiene', 'team', 'money'];
export const FOCUS_INFO = {
  hygiene: { ko: '위생·인수인계', de: 'Hygiene · Übergabe' },
  team: { ko: '근무·대타', de: 'Schichten · Vertretung' },
  money: { ko: '원가·마감', de: 'Kosten · Abschluss' },
};
