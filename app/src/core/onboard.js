// 셀프 온보딩 (11단계): 고른 답 → 가게 장부. 숫자·의무 계산은 기존 엔진이 한다 (여기서는 칸만 채움)
import { buildPreset } from '../rhythm/blocks.js';
import { defaultFloorMap } from '../floor/shape.js';
import { applicableRules } from '../rules/engine.js';
import { MODULES, FOCUS, moduleOn } from './modules.js';

const KINDS = ['cafe', 'restaurant', 'takeaway'];
const CATEGORY = { cafe: 'cafe', restaurant: 'restaurant', takeaway: 'imbiss' };

// ob: { kind, name, me, open, close, state('SN'), city('leipzig'), alcohol, takeaway, pos, staff }
export function applyOnboarding(s, ob, today) {
  const kind = KINDS.includes(ob.kind) ? ob.kind : 'restaurant';
  const openHour = Number.isInteger(ob.open) ? ob.open : null;
  const closeHour = Number.isInteger(ob.close) && (!Number.isInteger(openHour) || ob.close > openHour) ? ob.close : null;
  const profile = {
    ...s.profile,
    shopName: String(ob.name || s.profile.shopName || '').trim().slice(0, 60),
    ownerName: String(ob.me || s.profile.ownerName || '').trim().slice(0, 30),
    category: CATEGORY[kind],
    country: 'DE',
    state: /^[A-Z]{2}$/.test(ob.state || '') ? ob.state : (s.profile.state || 'SN'),
    city: /^[a-z-]{2,30}$/.test(ob.city || '') ? ob.city : (s.profile.city || 'leipzig'),
    alcohol: ob.alcohol === true,
    takeaway: ob.takeaway === true,
    // 계산대: 쓴다/안 쓴다만 적는다. 산 날짜는 모르니 만들지 않는다 (가짜 기한 방지 → 의무 카드가 날짜를 묻는다)
    pos: ob.pos === true,
    employees: ob.staff === true,
    joinedOn: s.profile.joinedOn || today,
  };
  const settings = {
    ...s.settings,
    businessPreset: kind,
    ...(openHour !== null ? { openHour } : {}),
    ...(closeHour !== null ? { closeHour } : {}),
    timeBlocks: buildPreset(kind, { openHour, closeHour }),
    onboardingDone: true,
    welcome: { on: today, tempDone: false, closed: false },
    nudges: {},
    // 기능은 전부 켜고 시작한다 (끄지 않는다). 고른 '먼저 편해지고 싶은 것'은 첫 주 안내 순서만 바꾼다
    enabledModules: Object.fromEntries(MODULES.map((k) => [k, true])),
    focus: FOCUS.includes(ob.focus) ? ob.focus : null,
  };
  return { ...s, profile, settings, floorMap: defaultFloorMap(kind) };
}

// 환영 카드 ①: 우리 가게에 해당하는 관청·세무 의무 수
export const obligationCount = (s, today) => applicableRules(s, today).filter((x) => x.rule.kind === 'obligation').length;

// 제안을 숨겼나: 닫음(true) 또는 [나중에] 날짜 전
export const nudgeHidden = (v, today) => v === true || (typeof v === 'string' && today < v);
export const addDays = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// 습관 유도 카드: 기능을 켜는 것이 아니라, 이미 켜진 기능 중 아직 안 해 본 연관 습관 하나를 처음 해 보게 한다.
// 조건이 더 이상 맞지 않으면(그 습관을 해 봤으면) 저절로 사라진다. 숫자는 장부에 있는 값만 센다.
export const HABIT_FOCUS = { 'h-zbon': 'money', 'h-fixed': 'money', 'h-shifts': 'team' };
export function habitNudges(s, { canPro = () => true } = {}) {
  const cash = (s.cash || []).filter((c) => !c.stornoOf);
  const receipts = ((s.intake || {}).stats || {}).receipts || 0;
  const fixed = (s.fixedCosts || []).reduce((n, f) => n + (Number.isFinite(f.monthlyCents) && f.monthlyCents > 0 ? f.monthlyCents : 0), 0);
  const notes = Object.values(s.handovers || {}).reduce((n, d) => n + ((d && d.notes) || []).length, 0);
  const slots = ((s.shiftPlan || {}).slots || []).length;
  const out = [];
  if (moduleOn(s, 'receipts') && moduleOn(s, 'closingReceipt') && receipts >= 5 && !cash.some((c) => c.zbon)) {
    out.push({ id: 'h-zbon', habit: true, ko: '매입 영수증이 5건 쌓였어요. 오늘 마감 때 포스기 일마감표(Z-Bon)도 찍어 보세요.', de: '5 Einkaufsbelege erfasst. Fotografiere heute beim Abschluss auch den Z-Bon.', btn: { ko: '마감 영수증 찍기', de: 'Z-Bon fotografieren' }, act: 'hb-zbon' });
  }
  if (moduleOn(s, 'bep') && canPro('bep') && cash.length >= 1 && fixed <= 0) {
    out.push({ id: 'h-fixed', habit: true, ko: '매출이 기록되기 시작했어요. 월 고정비를 한 번 넣으면 이번 달 손익분기까지 남은 금액이 매일 계산돼요.', de: 'Umsätze sind erfasst. Trag einmal die Fixkosten ein – dann rechnet die App täglich, was bis zur Gewinnschwelle fehlt.', btn: { ko: '고정비 넣기', de: 'Fixkosten eintragen' }, go: '#cost' });
  }
  if (moduleOn(s, 'shifts') && moduleOn(s, 'handover') && notes >= 5 && slots === 0) {
    out.push({ id: 'h-shifts', habit: true, ko: '인수인계가 자리 잡았어요. 근무표를 넣어 두면 결근 때 대타 후보를 휴식시간·미니잡 경고와 함께 바로 볼 수 있어요.', de: 'Die Übergabe läuft. Mit Schichtplan siehst du bei Ausfällen sofort Vertretungen – mit Hinweisen zu Ruhezeit und Minijob.', btn: { ko: '근무표 넣기', de: 'Schichtplan anlegen' }, go: '#shifts' });
  }
  const f = s.settings.focus;
  return f ? [...out.filter((n) => HABIT_FOCUS[n.id] === f), ...out.filter((n) => HABIT_FOCUS[n.id] !== f)] : out;
}

// 점진 제안 카드: 조건이 처음 맞은 뒤 한 번만 (닫으면 끝, [나중에]는 7일 뒤 다시). 순서대로 하나만 보인다. 피크에는 없음
export function nextNudge(s, today, { owner = true, staffCount = 0, canPro = () => true, peak = false } = {}) {
  if (!owner || peak) return null;
  const seen = s.settings.nudges || {};
  const w = s.settings.welcome;
  if (!w || w.closed !== true) return null; // 환영 카드가 먼저
  const out = [...habitNudges(s, { canPro })];
  if ((s.ingredients || []).some((i) => (i.purchases || []).length) || ((s.intake || {}).stats || {}).receipts >= 1) out.push({ id: 'receipt', ko: '영수증이 쌓이면 [기록 > 장부]에서 세무사용 묶음으로 한 번에 내보낼 수 있어요.', de: 'Belege sammeln sich – unter Einträge › Buch gibt es das Steuerpaket.', go: '#records' });
  const closings = Object.values(s.rhythm || {}).filter((d) => d && d.close && d.close.done).length;
  if (closings >= 3) out.push(canPro('bep')
    ? { id: 'day3', ko: '마감 3번째예요. [기록]에서 이번 달 손익분기까지 남은 날을 보세요.', de: 'Dritter Abschluss – in Einträge siehst du die Tage bis zur Gewinnschwelle.', go: '#records' }
    : { id: 'day3', ko: '마감 3번째예요. [기록]에서 지난 마감을 날짜별로 다시 볼 수 있어요.', de: 'Dritter Abschluss – in Einträge findest du alle Abschlüsse.', go: '#records' });
  if (staffCount >= 1) out.push({ id: 'staff', ko: '직원이 들어왔어요. [가게 > 권한]에서 근무표·휴가 요청을 받을 수 있어요.', de: 'Dein Team ist da – unter Laden › Rechte laufen Schichten und Urlaub.', go: '#shop' });
  return out.find((n) => !nudgeHidden(seen[n.id], today)) || null;
}
