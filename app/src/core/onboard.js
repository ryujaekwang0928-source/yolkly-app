// 셀프 온보딩 (11단계): 고른 답 → 가게 장부. 숫자·의무 계산은 기존 엔진이 한다 (여기서는 칸만 채움)
import { buildPreset } from '../rhythm/blocks.js';
import { defaultFloorMap } from '../floor/shape.js';
import { applicableRules } from '../rules/engine.js';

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
  };
  return { ...s, profile, settings, floorMap: defaultFloorMap(kind) };
}

// 환영 카드 ①: 우리 가게에 해당하는 관청·세무 의무 수
export const obligationCount = (s, today) => applicableRules(s, today).filter((x) => x.rule.kind === 'obligation').length;

// 점진 제안 카드: 조건이 처음 맞은 뒤 한 번만 (닫으면 끝). 순서대로 하나만 보인다
export function nextNudge(s, today, { owner = true, staffCount = 0, canPro = () => true } = {}) {
  if (!owner) return null;
  const seen = s.settings.nudges || {};
  const w = s.settings.welcome;
  if (!w || w.closed !== true) return null; // 환영 카드가 먼저
  const out = [];
  if ((s.ingredients || []).some((i) => (i.purchases || []).length) || ((s.intake || {}).stats || {}).receipts >= 1) out.push({ id: 'receipt', ko: '영수증이 쌓이면 [기록 > 장부]에서 세무사용 묶음으로 한 번에 내보낼 수 있어요.', de: 'Belege sammeln sich – unter Einträge › Buch gibt es das Steuerpaket.', go: '#records' });
  const closings = Object.values(s.rhythm || {}).filter((d) => d && d.close && d.close.done).length;
  if (closings >= 3) out.push(canPro('bep')
    ? { id: 'day3', ko: '마감 3번째예요. [기록]에서 이번 달 손익분기까지 남은 날을 보세요.', de: 'Dritter Abschluss – in Einträge siehst du die Tage bis zur Gewinnschwelle.', go: '#records' }
    : { id: 'day3', ko: '마감 3번째예요. [기록]에서 지난 마감을 날짜별로 다시 볼 수 있어요.', de: 'Dritter Abschluss – in Einträge findest du alle Abschlüsse.', go: '#records' });
  if (staffCount >= 1) out.push({ id: 'staff', ko: '직원이 들어왔어요. [가게 > 권한]에서 근무표·휴가 요청을 받을 수 있어요.', de: 'Dein Team ist da – unter Laden › Rechte laufen Schichten und Urlaub.', go: '#shop' });
  return out.find((n) => !seen[n.id]) || null;
}
