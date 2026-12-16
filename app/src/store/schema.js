// 가게 데이터의 모양과 검증. 저장소에서 읽은 값은 언제나 여기를 거친다.

import { normalizeModules, FOCUS } from '../core/modules.js';
import { normalizeSupplier } from '../core/suppliers.js';
import { DEFAULT_TAX_PROFILE } from '../tax/loop.js';
import { isStdUnit } from '../core/units.js';
import { SOURCE_KINDS } from '../core/cost.js';

export const SCHEMA_VERSION = 1;

export const DEPARTMENTS = [
  { id: 'stock', name: '재고·기록', status: 'active', line: '말한 재고, 버린 것, 메모, 모든 기록' },
  { id: 'control', name: '관제실', status: 'active', line: '오늘 상태와 다음 할 일' },
  { id: 'cost', name: '메뉴원가', status: 'active', line: '메뉴마다 남는 돈, 손익분기' },
  { id: 'tax', name: '세금 루프', status: 'active', line: '1년 동안 돌아오는 신고·납부' },
  { id: 'admin', name: '행정·일정', status: 'active', line: '관청에 낼 것, 기한, 놓치면 생기는 일' },
  { id: 'verify', name: '검증', status: 'active', line: '숫자의 출처와 사실 확인' },
  { id: 'intake', name: '영수증 입수', status: 'active', line: '영수증 사진을 읽어 확인 대기열로' },
  { id: 'sales', name: '판매분석', status: 'frozen', line: 'POS 정산표, 메뉴 네 칸', gate: 'G1 · 오픈 후' },
  { id: 'alert', name: '알림', status: 'frozen', line: '마감 전에 미리 알려줌', gate: 'G1 · 오픈 후' },
  { id: 'labor', name: '인력·시간', status: 'frozen', line: '인건비, 시간대별 가치', gate: 'G2 · 4개월째' },
  { id: 'marketing', name: '마케팅', status: 'active', line: '사진 게시물, 손님 리뷰, 인스타·메신저' },
  { id: 'ai', name: 'AI 참모', status: 'active', line: '먼저 제안하고, 물으면 우리 가게 숫자로 답함' },
  { id: 'external', name: '외부정보', status: 'frozen', line: '상권, 외식 트렌드', gate: 'G3' },
];

export function emptyState() {
  return {
    v: SCHEMA_VERSION,
    profile: { shopName: '', ownerName: '', country: null, state: null, city: null, alcohol: null, algI: null, takeaway: null, b2b: null, online: null, posOn: null, ...structuredClone(DEFAULT_TAX_PROFILE) },
    settings: { openDays: 26, costAlertRatio: 0.35 },
    ingredients: [],
    menus: [],
    fixedCosts: [],
    suppliers: [],
    tasks: {},
    adminPrep: {},
    adminRefs: {},
    reviews: {},
    snooze: {},
    taxSteps: {},
    team: [],
    orders: {},
    ideas: [],
    guestReviews: [],
    posts: [],
    agentRuns: [],
    aiLog: [],
    shiftPlan: { tpl: [], need: {}, slots: [] },
    availability: {},
    swaps: [],
    coverRequests: [],
    leaves: [],
    photoPosts: [],
    rhythm: {},
    shifts: [],
    hygiene: [],
    cash: [],
    log: [],
    inbox: [],
    events: [],
    stock: {},
    waste: [],
    notes: [],
    intake: { queue: [], stats: { receipts: 0, lines: 0, fields: 0, changed: 0 }, articles: {} },
    proposals: [],
    handovers: {},
    captureLog: [],
    floorMap: null,
    chat: [],
    advisor: { brief: '', at: null, key: '', unverified: [] },
    updatedAt: null,
    sample: false,
  };
}

import { PRESET_KINDS, presetFor, normalizeBlocks, buildPreset } from '../rhythm/blocks.js';
import { normalizeFloorMap } from '../floor/shape.js';
const num = (x) => (Number.isFinite(x) ? x : null);

// 구입 기록의 금액 (센트, 부호 있음: 크레딧 노트·취소 전표는 마이너스)
// 하위 호환: 옛 기록은 grossCents·vatRate만 있다 → 세전·세금을 계산해 채운다 (세전은 센트로 반올림, 세금 = 총액 − 세전).
// 세전 금액이 따로 있으면(전자 인보이스) 그것을 믿고, 세금은 총액과의 차이로 맞춘다. grossCents는 옛 코드를 위해 총액과 같게 둔다.
export const ENTRY_TYPES = ['purchase', 'credit_note', 'pfand'];
const intc = (x) => (Number.isFinite(x) ? Math.round(x) : null);
function purchaseAmounts(pu) {
  const rate = [0, 0.07, 0.19].includes(pu.vatRate) ? pu.vatRate : 0.07;
  const gross = intc(pu.grossAmount) ?? intc(pu.grossCents);
  let net = intc(pu.netAmount);
  if (gross === null) return { grossCents: null, grossAmount: null, netAmount: net, vatAmount: net === null ? null : intc(pu.vatAmount) };
  if (net === null) net = Math.round(gross / (1 + rate));
  return { grossCents: gross, grossAmount: gross, netAmount: net, vatAmount: gross - net };
}
const str = (x, max = 120) => (typeof x === 'string' ? x.slice(0, max) : '');
const oneOf = (x, list, dflt) => (list.includes(x) ? x : dflt);
const src = (x) => oneOf(x, Object.keys(SOURCE_KINDS), 'estimate');

export function newId(prefix) {
  const r = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${r}`;
}

// 저장소에서 온 값을 믿지 않고 하나씩 다시 만든다.
export function normalize(raw) {
  const s = emptyState();
  if (!raw || typeof raw !== 'object') return s;
  const p = raw.profile || {};
  s.profile = {
    kind: oneOf(p.kind, ['shop', 'home'], 'shop'),
    category: oneOf(p.category, ['', 'cafe', 'brunch', 'bakery', 'asian', 'restaurant', 'imbiss'], ''),
    // 행정 서류에 한 번만 적는 가게 정보 (생년월일·신분증 번호 같은 개인 식별 정보는 저장하지 않는다)
    biz: ((b) => ({ street: str(b.street, 80), zip: str(b.zip, 10), city: str(b.city, 40), activity: str(b.activity, 120), email: str(b.email, 80), phone: str(b.phone, 30) }))(p.biz && typeof p.biz === 'object' ? p.biz : {}),
    shopName: str(p.shopName, 60),
    ownerName: str(p.ownerName, 40),
    country: oneOf(p.country, ['DE', 'GB', 'IE'], null),
    state: typeof p.state === 'string' && /^[A-Z]{2}$/.test(p.state) ? p.state : null,
    city: typeof p.city === 'string' && /^[a-z-]{2,30}$/.test(p.city) ? p.city : null,
    alcohol: typeof p.alcohol === 'boolean' ? p.alcohol : null,
    algI: typeof p.algI === 'boolean' ? p.algI : null,
    takeaway: typeof p.takeaway === 'boolean' ? p.takeaway : null,
    b2b: typeof p.b2b === 'boolean' ? p.b2b : null,
    online: typeof p.online === 'boolean' ? p.online : null,
    posOn: typeof p.posOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.posOn) ? p.posOn : null,
    legalForm: oneOf(p.legalForm, ['klein', 'einzel', 'gbr', 'gmbh'], null),
    foundedOn: typeof p.foundedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.foundedOn) ? p.foundedOn : null,
    // Yolkly를 쓰기 시작한 날. 이보다 앞선 한 번짜리 기한은 '지남'이 아니라 '쓰기 전 일'로 본다
    joinedOn: typeof p.joinedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.joinedOn) ? p.joinedOn : null,
    advisor: p.advisor !== false,
    vatPeriod: oneOf(p.vatPeriod, ['auto', 'monthly', 'quarterly'], 'auto'),
    priorYearVatCents: num(p.priorYearVatCents),
    dauerfrist: p.dauerfrist === true,
    employees: p.employees === true,
    // 전자 계산대(POS)를 쓰는가 (온보딩 스위치). 모르면 null → 관청 규칙이 물어본다
    pos: typeof p.pos === 'boolean' ? p.pos : null,
    lstPeriod: oneOf(p.lstPeriod, ['auto', 'monthly', 'quarterly', 'annual'], 'auto'),
    priorYearLstCents: num(p.priorYearLstCents),
    prepay: {
      income: oneOf(p.prepay && p.prepay.income, ['yes', 'no', 'unknown'], 'unknown'),
      trade: oneOf(p.prepay && p.prepay.trade, ['yes', 'no', 'unknown'], 'unknown'),
    },
  };
  const st = raw.settings || {};
  // 함께 일하는 사람 (이름 칩). 보안 권한이 아니라 '누가 기록했나'를 남기는 용도. 서버 계정은 단계 2.
  s.team = (Array.isArray(raw.team) ? raw.team : []).slice(0, 20).filter((m) => m && typeof m.name === 'string' && m.name.trim())
    .map((m) => ({ id: str(m.id, 40) || newId('mb'), name: str(m.name, 30).trim(), role: oneOf(m.role, ['owner', 'staff'], 'staff'), minijob: m.minijob === true, marketing: m.marketing === true,
      // 시급(€/시간): 미니잡 상한 계산에만 쓴다 (급여 계산·송금 없음). 사장만 본다. 없으면 그해 최저임금
      ...(typeof m.wageEur === 'number' && m.wageEur >= 10 && m.wageEur <= 60 ? { wageEur: Math.round(m.wageEur * 100) / 100 } : {}) }));
  s.settings.activeMember = typeof st.activeMember === 'string' ? st.activeMember.slice(0, 40) : '';
  // 마케팅 채널: 인스타 계정 이름과 '비즈니스 계정으로 바꿈' 표시만 (로그인 정보·토큰은 저장하지 않는다)
  s.settings.insta = typeof st.insta === 'string' && /^[a-z0-9._]{1,30}$/.test(st.insta) ? st.insta : '';
  s.settings.instaPro = st.instaPro === true;
  // 게시 방식: owner = 담당이 준비하고 사장이 올림(기본) · delegate = 담당이 직접 올림(사장이 켰을 때만)
  s.settings.mkPost = st.mkPost === 'delegate' ? 'delegate' : 'owner';
  // v6: 영업시간·피크(지금 탭의 시간대), 마케팅 켜기, 이번 주 영수증 답(주 → 실제로 덜 한 분)
  // 셀프 온보딩 (11단계): 새 가게만 false 로 시작한다. 값이 없는 예전 가게는 끝난 것으로 본다
  s.settings.onboardingDone = st.onboardingDone !== false;
  // 첫날 환영 카드 · 점진 제안 카드(닫은 것)
  s.settings.welcome = st.welcome && typeof st.welcome === 'object' && /^\d{4}-\d{2}-\d{2}$/.test(st.welcome.on || '') ? { on: st.welcome.on, tempDone: st.welcome.tempDone === true, closed: st.welcome.closed === true } : null;
  // 닫은 제안은 true, [나중에]는 다시 보일 날짜(YYYY-MM-DD) — 가게 설정이라 모든 기기에서 같다
  s.settings.nudges = st.nudges && typeof st.nudges === 'object' ? Object.fromEntries(Object.entries(st.nudges).filter(([k, v]) => /^[a-z-]{2,20}$/.test(k) && (v === true || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)))).slice(0, 20)) : {};
  // 기능 켜기/끄기: 값이 없거나 이상하면 전부 켜짐 (옛 가게·테스트 픽스처 그대로)
  s.settings.enabledModules = normalizeModules(st.enabledModules);
  // 온보딩 '가장 먼저 편해지고 싶은 것' (첫 주 안내 순서만 바꾼다)
  s.settings.focus = FOCUS.includes(st.focus) ? st.focus : null;
  s.settings.openHour = Number.isInteger(st.openHour) && st.openHour >= 0 && st.openHour <= 23 ? st.openHour : null;
  s.settings.closeHour = Number.isInteger(st.closeHour) && st.closeHour >= 1 && st.closeHour <= 27 ? st.closeHour : null;
  s.settings.peak = Array.isArray(st.peak) ? st.peak.filter((p) => Array.isArray(p) && p.length === 2 && Number.isInteger(p[0]) && Number.isInteger(p[1]) && p[0] < p[1] && p[0] >= 0 && p[1] <= 24).slice(0, 4) : [];
  s.settings.mkOn = typeof st.mkOn === 'boolean' ? st.mkOn : null;
  // 시간대별 운영 시간표: 업종 프리셋 + 사장이 다듬은 블록. 아직 없으면(옛 가게·새 가게) 영업시간에 맞춰 프리셋을 깐다 (첫날 빈 화면 없음). 사장이 다 지운 빈 목록은 그대로 둔다
  s.settings.businessPreset = PRESET_KINDS.includes(st.businessPreset) ? st.businessPreset : presetFor(s.profile);
  s.settings.timeBlocks = s.profile.kind === 'home' ? [] : normalizeBlocks(st.timeBlocks);
  if (s.profile.kind !== 'home' && !Array.isArray(st.timeBlocks)) s.settings.timeBlocks = buildPreset(s.settings.businessPreset, { openHour: s.settings.openHour, closeHour: s.settings.closeHour });
  // 3D 가게 지도: 비어 있으면 업종 기본 공간 1개 (30KB 상한은 shape.js)
  s.floorMap = normalizeFloorMap(raw.floorMap, s.settings.businessPreset, s.profile.kind);
  // 근로시간·미니잡 기준을 가게가 바꾼 값 (없으면 shifts/plan.js LAW 의 그해 값). 사장만 본다.
  const lb = st.labor && typeof st.labor === 'object' ? st.labor : {};
  // costFactor: 시급 × 계수 = 사장이 실제로 내는 인건비 (사장 부담 사회보험 등). 손익분기 방어선에만 쓴다.
  const LB = { restH: [9, 12], dayMaxH: [6, 12], wageEur: [10, 60], minijobEur: [300, 1500], costFactor: [1, 1.6] };
  s.settings.labor = Object.fromEntries(Object.entries(LB).filter(([k, [a, b]]) => typeof lb[k] === 'number' && lb[k] >= a && lb[k] <= b).map(([k]) => [k, Math.round(lb[k] * 100) / 100]));
  // 날씨용 가게 좌표 (독일 안만, 소수 둘째 자리). 없으면 도시 → 라이프치히
  s.settings.coords = st.coords && typeof st.coords === 'object' && Number.isFinite(st.coords.lat) && Number.isFinite(st.coords.lon) && st.coords.lat >= 47 && st.coords.lat <= 55.2 && st.coords.lon >= 5.8 && st.coords.lon <= 15.1
    ? { lat: Math.round(st.coords.lat * 100) / 100, lon: Math.round(st.coords.lon * 100) / 100 } : null;
  s.settings.placeSeen = st.placeSeen === true;
  s.settings.holSeen = Array.isArray(st.holSeen) ? st.holSeen.filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(-20) : [];
  s.settings.receipt = Object.fromEntries(Object.entries(st.receipt && typeof st.receipt === 'object' ? st.receipt : {}).filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && Number.isFinite(v) && v >= 0 && v <= 2400).slice(-60));
  s.settings.trendsSeen = typeof st.trendsSeen === 'string' && /^\d{4}-\d{2}$/.test(st.trendsSeen) ? st.trendsSeen : '';
  // 아이디어 · 하루 리듬 · 근무/위생/현금 초안
  const finx = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  const IST = ['new', 'try', 'later', 'no', 'worked', 'meh'];
  s.ideas = (Array.isArray(raw.ideas) ? raw.ideas : []).slice(-300).filter((x) => x && typeof x.text === 'string' && x.text.trim()).map((x) => ({
    id: str(x.id, 40) || newId('id'), at: str(x.at, 30), by: str(x.by, 40), role: oneOf(x.role, ['owner', 'staff', 'office', 'ai'], 'staff'), anon: x.anon === true,
    text: str(x.text, 300), tag: oneOf(x.tag, ['menu', 'process', 'customer', 'cost', 'other'], 'other'), status: oneOf(x.status, IST, 'new'),
    reply: str(x.reply, 200), until: str(x.until, 10), decidedBy: str(x.decidedBy, 40), decidedAt: str(x.decidedAt, 10),
  }));
  // AI 호출 기록 (내용 없이: 시각·작업·걸린 시간·성공·검사 코드)
  s.aiLog = (Array.isArray(raw.aiLog) ? raw.aiLog : []).slice(-300).filter((x) => x && typeof x.task === 'string').map((x) => ({ at: str(x.at, 30), task: str(x.task, 20), ms: Number.isFinite(x.ms) ? Math.round(x.ms) : 0, ok: x.ok === true, codes: (Array.isArray(x.codes) ? x.codes : []).filter((c) => typeof c === 'string').map((c) => c.slice(0, 20)).slice(0, 6) }));
  // 서류 꾸러미: 준비물 체크, 접수 번호
  s.adminPrep = Object.fromEntries(Object.entries(raw.adminPrep && typeof raw.adminPrep === 'object' ? raw.adminPrep : {}).slice(0, 60)
    .map(([k, v]) => [k.slice(0, 40), (Array.isArray(v) ? v : []).filter((i) => Number.isInteger(i) && i >= 0 && i < 20)]));
  s.adminRefs = Object.fromEntries(Object.entries(raw.adminRefs && typeof raw.adminRefs === 'object' ? raw.adminRefs : {}).slice(0, 60)
    .filter(([, v]) => v && typeof v === 'object').map(([k, v]) => [k.slice(0, 40), { ref: str(v.ref, 80), at: str(v.at, 30), how: oneOf(v.how, ['online', 'mail', 'visit', 'advisor'], 'online') }]));
  // 근무표 · 근무 바꾸기
  const hm = (v, d) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d);
  const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const sp = raw.shiftPlan && typeof raw.shiftPlan === 'object' ? raw.shiftPlan : {};
  s.shiftPlan = {
    tpl: (Array.isArray(sp.tpl) ? sp.tpl : []).slice(0, 8).filter((t) => t && typeof t.label === 'string').map((t) => ({ id: str(t.id, 40) || newId('tp'), label: str(t.label, 20), start: hm(t.start, '10:00'), end: hm(t.end, '16:00') })),
    need: Object.fromEntries(Object.entries(sp.need && typeof sp.need === 'object' ? sp.need : {}).slice(0, 8).filter(([, v]) => Array.isArray(v) && v.length === 7)
      .map(([k, v]) => [k.slice(0, 40), v.map((n) => (Number.isInteger(n) && n >= 0 && n <= 20 ? n : 1))])),
    slots: (Array.isArray(sp.slots) ? sp.slots : []).slice(-1500).filter((x) => x && isDay(x.day)).map((x) => ({
      id: str(x.id, 40) || newId('sl'), day: x.day, start: hm(x.start, '10:00'), end: hm(x.end, '16:00'), label: str(x.label, 20), memberId: str(x.memberId, 40), open: x.open === true,
    })),
  };
  s.availability = Object.fromEntries(Object.entries(raw.availability && typeof raw.availability === 'object' ? raw.availability : {}).slice(0, 30)
    .map(([k, v]) => [k.slice(0, 40), { no: (Array.isArray(v && v.no) ? v.no : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6), note: str(v && v.note, 120) }]));
  s.swaps = (Array.isArray(raw.swaps) ? raw.swaps : []).slice(-300).filter((w) => w && typeof w.slotId === 'string').map((w) => ({
    id: str(w.id, 40) || newId('sw'), slotId: str(w.slotId, 40), kind: oneOf(w.kind, ['swap', 'give', 'sick'], 'give'), from: str(w.from, 40),
    to: typeof w.to === 'string' ? w.to.slice(0, 40) : null, taker: typeof w.taker === 'string' ? w.taker.slice(0, 40) : null,
    status: oneOf(w.status, ['asked', 'accepted', 'approved', 'rejected', 'cancelled'], 'asked'), reason: oneOf(w.reason, ['', 'sick', 'personal'], ''), at: str(w.at, 30), by: str(w.by, 40), note: str(w.note, 200), decidedAt: str(w.decidedAt, 30),
  }));
  // 긴급 대타 요청: 결근 사유는 담지 않는다. 응답은 물어본 사람 것만.
  const coverDay = (d) => (isDay(d) ? d : '');
  const hhmmOk = (t) => (/^\d{2}:\d{2}$/.test(t || '') ? t : '');
  s.coverRequests = (Array.isArray(raw.coverRequests) ? raw.coverRequests : []).slice(-100).filter((c) => c && typeof c.slotId === 'string' && coverDay(c.day)).map((c) => {
    const targets = [...new Set((Array.isArray(c.targetMemberKeys) ? c.targetMemberKeys : []).filter((k) => typeof k === 'string' && k).map((k) => k.slice(0, 40)))].slice(0, 20);
    const responses = {}; const respondedAt = {};
    for (const k of targets) {
      const v = c.responses && c.responses[k];
      if (v === 'available' || v === 'declined') { responses[k] = v; respondedAt[k] = str(c.respondedAt && c.respondedAt[k], 30); }
    }
    return { id: str(c.id, 40) || newId('cv'), slotId: str(c.slotId, 40), swapId: str(c.swapId, 40), day: c.day, start: hhmmOk(c.start), end: hhmmOk(c.end), targetMemberKeys: targets, responses, respondedAt,
      status: oneOf(c.status, ['open', 'approved', 'closed'], 'open'), approvedKey: str(c.approvedKey, 40), createdAt: str(c.createdAt, 30), closedAt: str(c.closedAt, 30), by: str(c.by, 40), urgent: c.urgent !== false };
  });
  s.leaves = (Array.isArray(raw.leaves) ? raw.leaves : []).slice(-300).filter((l) => l && isDay(l.from) && isDay(l.to) && l.from <= l.to).map((l) => ({
    id: str(l.id, 40) || newId('lv'), memberId: str(l.memberId, 40), from: l.from, to: l.to, note: str(l.note, 120),
    status: oneOf(l.status, ['asked', 'approved', 'rejected', 'cancelled'], 'asked'), at: str(l.at, 30), decidedAt: str(l.decidedAt, 30),
  }));
  // AI 참모 보고 (마감 점검 · 아침 브리핑 · 주간 참모)
  const lvOk = ['bad', 'warn', 'ok', 'info'];
  s.agentRuns = (Array.isArray(raw.agentRuns) ? raw.agentRuns : []).slice(-40).filter((r) => r && ['close', 'brief', 'weekly'].includes(r.agent) && typeof r.key === 'string').map((r) => ({
    agent: r.agent, key: str(r.key, 40), day: str(r.day, 10), at: str(r.at, 30), title: str(r.title, 80),
    lines: (Array.isArray(r.lines) ? r.lines : []).slice(0, 4).map((x) => str(x, 160)),
    findings: (Array.isArray(r.findings) ? r.findings : []).slice(0, 12).filter((x) => x && typeof x.text === 'string').map((x) => ({ level: oneOf(x.level, lvOk, 'info'), text: str(x.text, 200), link: /^#[a-z]+$/.test(x.link || '') ? x.link : '', why: str(x.why, 200) })),
    meta: ((m) => ({ ms: Number.isFinite(m.ms) ? Math.round(m.ms) : 0, reads: Number.isFinite(m.reads) ? m.reads : 0, days: Number.isFinite(m.days) ? m.days : 0 }))(r.meta && typeof r.meta === 'object' ? r.meta : {}),
    fb: ((f) => ({ helpful: f.helpful === true ? true : f.helpful === false ? false : null, wrong: (Array.isArray(f.wrong) ? f.wrong : []).filter((i) => Number.isInteger(i) && i >= 0 && i < 12) }))(r.fb && typeof r.fb === 'object' ? r.fb : {}),
    cards: (Array.isArray(r.cards) ? r.cards : []).slice(0, 3).filter((c) => c && typeof c.idea === 'string').map((c) => ({ key: str(c.key, 60), kind: str(c.kind, 10), seen: str(c.seen, 200), idea: str(c.idea, 200), effect: str(c.effect, 160), test: str(c.test, 160), link: /^#[a-z]+$/.test(c.link || '') ? c.link : '' })),
    acted: Object.fromEntries(Object.entries(r.acted && typeof r.acted === 'object' ? r.acted : {}).filter(([k, v]) => k.length <= 60 && ['try', 'no'].includes(v))),
  }));
  // 손님 리뷰(붙여 넣은 것) · 주간 게시물 기록
  s.guestReviews = (Array.isArray(raw.guestReviews) ? raw.guestReviews : []).slice(-300).filter((x) => x && typeof x.text === 'string' && x.text.trim()).map((x) => ({
    id: str(x.id, 40) || newId('rv'), at: str(x.at, 30), by: str(x.by, 40), rating: Number.isInteger(x.rating) && x.rating >= 1 && x.rating <= 5 ? x.rating : null,
    platform: oneOf(x.platform, ['google', 'insta', 'lieferando', 'wolt', 'uber', 'trip', 'other'], 'other'), lang: oneOf(x.lang, ['de', 'ko', 'en'], 'de'),
    text: str(x.text, 1200), themes: (Array.isArray(x.themes) ? x.themes : []).filter((t) => typeof t === 'string' && t.length <= 12).slice(0, 8),
    reply: str(x.reply, 1200), status: oneOf(x.status, ['new', 'replied', 'skip'], 'new'), doneAt: str(x.doneAt, 30),
  }));
  s.photoPosts = (Array.isArray(raw.photoPosts) ? raw.photoPosts : []).slice(-60).filter((p) => p && typeof p.id === 'string').map((p) => ({
    id: str(p.id, 40), at: str(p.at, 30), day: str(p.day, 10), by: str(p.by, 40), role: oneOf(p.role, ['owner', 'staff'], 'staff'), note: str(p.note, 120), caption: str(p.caption, 1000),
    lang: oneOf(p.lang, ['de', 'ko'], 'de'), status: oneOf(p.status, ['new', 'posted', 'skipped'], 'new'), postedAt: str(p.postedAt, 30), ai: p.ai === true, photo: p.photo !== false, subject: str(p.subject, 60), people: p.people === true,
    draft: str(p.draft, 1000), mediaId: str(p.mediaId, 40),
    jr: p.jr && typeof p.jr === 'object' ? { via: oneOf(p.jr.via, ['insta', 'export'], 'export'), min: Number.isFinite(p.jr.min) ? Math.max(0, Math.round(p.jr.min)) : 0, edit: Number.isFinite(p.jr.edit) ? Math.min(1, Math.max(0, p.jr.edit)) : 0 } : null,
    fails: (Array.isArray(p.fails) ? p.fails : []).slice(-5).map((f) => ({ step: oneOf(f && f.step, ['crop', 'relay', 'account', 'post', 'cleanup'], 'post'), code: str(f && f.code, 30) })),
  }));
  s.posts = (Array.isArray(raw.posts) ? raw.posts : []).slice(-200).filter((x) => x && typeof x.week === 'string').map((x) => ({
    id: str(x.id, 40) || newId('po'), week: str(x.week, 10), at: str(x.at, 30), by: str(x.by, 40), key: str(x.key, 60), kind: str(x.kind, 12), caption: str(x.caption, 1000), status: oneOf(x.status, ['posted', 'skipped'], 'posted'),
  }));
  s.rhythm = Object.fromEntries(Object.entries(raw.rhythm && typeof raw.rhythm === 'object' ? raw.rhythm : {})
    .filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && v && typeof v === 'object').slice(-90)
    .map(([k, v]) => [k, Object.fromEntries(Object.entries(v).filter(([rid, r]) => typeof rid === 'string' && rid.length <= 20 && r && typeof r === 'object')
      .map(([rid, r]) => [rid, { done: r.done === true, by: str(r.by, 40), at: str(r.at, 30), steps: Object.fromEntries(Object.entries(r.steps && typeof r.steps === 'object' ? r.steps : {}).filter(([a, b]) => a.length <= 20 && ['done', 'skip'].includes(b))) }]))]));
  s.shifts = (Array.isArray(raw.shifts) ? raw.shifts : []).slice(-1000).filter((x) => x && typeof x.start === 'string').map((x) => ({
    id: str(x.id, 40) || newId('sh'), memberId: str(x.memberId, 40), name: str(x.name, 40), role: oneOf(x.role, ['owner', 'staff'], 'staff'), start: str(x.start, 30), end: str(x.end, 30),
  }));
  s.hygiene = (Array.isArray(raw.hygiene) ? raw.hygiene : []).slice(-3000).filter((x) => x && typeof x.at === 'string' && finx(x.temp) !== null).map((x) => ({
    id: str(x.id, 40), at: str(x.at, 30), by: str(x.by, 40), device: str(x.device, 40), kind: oneOf(x.kind, ['fridge', 'freezer'], 'fridge'), temp: x.temp, ok: x.ok === true ? true : x.ok === false ? false : null, action: str(x.action, 200), context: str(x.context, 20),
  }));
  s.cash = (Array.isArray(raw.cash) ? raw.cash : []).slice(-800).filter((x) => x && /^\d{4}-\d{2}-\d{2}$/.test(x.day) && finx(x.countedCents) !== null).map((x) => ({
    id: str(x.id, 40), day: x.day, at: str(x.at, 30), by: str(x.by, 40), countedCents: x.countedCents, zCents: finx(x.zCents),
    // 일마감 영수증(Z-Bon) 내역 · 원본 증빙 (사장 전용: 직원 /state 에는 cash 자체가 없다)
    ...(x.zbon && typeof x.zbon === 'object' && ['cash', 'card', 'g7', 'g19', 'net', 'vat'].every((k) => Number.isInteger(x.zbon[k])) ? { zbon: { cash: x.zbon.cash, card: x.zbon.card, g7: x.zbon.g7, g19: x.zbon.g19, net: x.zbon.net, vat: x.zbon.vat } } : {}),
    ...(x.fromZ === true ? { fromZ: true } : {}),
    ...(/^ev_[A-Za-z0-9_-]{8,40}$/.test(x.evidenceId || '') ? { evidenceId: x.evidenceId } : {}),
    ...(typeof x.stornoOf === 'string' && x.stornoOf ? { stornoOf: str(x.stornoOf, 40) } : {}),
  }));
  s.settings.devices = (Array.isArray(st.devices) ? st.devices : []).slice(0, 8).filter((d) => d && typeof d.name === 'string' && d.name.trim())
    .map((d) => ({ id: str(d.id, 20) || newId('dv'), name: str(d.name, 30), kind: oneOf(d.kind, ['fridge', 'freezer'], 'fridge') }));
  // 발주 제안에서 '주문했어요'를 누른 날 (재료 id → 날짜)
  s.orders = Object.fromEntries(Object.entries(raw.orders && typeof raw.orders === 'object' ? raw.orders : {})
    .filter(([k, v]) => typeof k === 'string' && k.length <= 40 && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)));
  // 거래처 카드 (사장이 주문 방식·연락처·마감을 정한 곳만 저장 — 나머지는 매입 기록에서 그때그때 만든다)
  s.suppliers = (Array.isArray(raw.suppliers) ? raw.suppliers : []).map(normalizeSupplier).filter(Boolean)
    .filter((c, i, a) => a.findIndex((x) => x.id === c.id) === i).slice(0, 60);
  s.settings.openDays = Number.isFinite(st.openDays) && st.openDays > 0 && st.openDays <= 31 ? st.openDays : 26;
  s.settings.costAlertRatio = Number.isFinite(st.costAlertRatio) && st.costAlertRatio > 0 && st.costAlertRatio < 1 ? st.costAlertRatio : 0.35;

  s.ingredients = (Array.isArray(raw.ingredients) ? raw.ingredients : []).map((i) => ({
    id: str(i.id, 40) || newId('ing'),
    name: str(i.name, 60),
    de: str(i.de, 60).trim(), // 독일어 이름 (거래처 주문 메시지용)
    // 사장이 고른 '주로 사는 곳' (없으면 매입 기록에서 배운다 — core/suppliers.js)
    ...(typeof i.supplierId === 'string' && /^s[x_][a-z0-9_]{1,30}$/i.test(i.supplierId) ? { supplierId: i.supplierId } : {}),
    baseUnit: oneOf(i.baseUnit, ['g', 'ml', 'pc'], 'g'),
    shopUnits: Object.fromEntries(
      Object.entries(i.shopUnits || {})
        .filter(([k, v]) => typeof k === 'string' && k.length <= 12 && v && isStdUnit(v.unit))
        .map(([k, v]) => [k, { amount: num(v.amount), unit: v.unit }]),
    ),
    purchases: (Array.isArray(i.purchases) ? i.purchases : []).map((pu) => ({
      id: str(pu.id, 40) || newId('pur'),
      date: typeof pu.date === 'string' ? pu.date.slice(0, 10) : '',
      ...purchaseAmounts(pu),
      vatRate: oneOf(pu.vatRate, [0, 0.07, 0.19], 0.07),
      // purchase = 재료 구입 · credit_note = 거래처가 돌려준 금액(마이너스) · pfand = 보증금(원가에서 뺌)
      entryType: oneOf(pu.entryType, ENTRY_TYPES, 'purchase'),
      ...(typeof pu.stornoOf === 'string' && pu.stornoOf ? { stornoOf: str(pu.stornoOf, 40) } : {}),
      packQty: num(pu.packQty),
      packUnit: str(pu.packUnit, 12) || 'g',
      source: src(pu.source),
      note: str(pu.note, 200),
      ...(typeof pu.doc === 'string' && pu.doc ? { doc: str(pu.doc, 48), docSha: /^[0-9a-f]{64}$/.test(pu.docSha || '') ? pu.docSha : '' } : {}),
      ...(typeof pu.inv === 'string' && pu.inv ? { inv: str(pu.inv, 40) } : {}),
    })),
  }));

  s.menus = (Array.isArray(raw.menus) ? raw.menus : []).map((m) => ({
    id: str(m.id, 40) || newId('menu'),
    name: str(m.name, 60),
    de: str(m.de, 60).trim(), // 독일어 이름 (손님용 캡션·메뉴판)
    priceCents: num(m.priceCents),
    taxRate: oneOf(m.taxRate, [0.07, 0.19], 0.07),
    mix: num(m.mix),
    hidden: m.hidden === true,
    lines: (Array.isArray(m.lines) ? m.lines : []).map((l) => ({
      ingredientId: str(l.ingredientId, 40),
      qty: num(l.qty),
      unit: str(l.unit, 12),
      precision: oneOf(l.precision, ['exact', 'rough'], 'rough'),
      yieldPct: num(l.yieldPct) || 100,
    })),
    history: (Array.isArray(m.history) ? m.history : []).slice(-20),
    updatedAt: typeof m.updatedAt === 'string' ? m.updatedAt : null,
  }));

  s.fixedCosts = (Array.isArray(raw.fixedCosts) ? raw.fixedCosts : []).map((f) => ({
    id: str(f.id, 40) || newId('fix'),
    name: str(f.name, 60),
    monthlyCents: num(f.monthlyCents),
    source: src(f.source),
  }));
  s.tasks = Object.fromEntries(
    Object.entries(raw.tasks && typeof raw.tasks === 'object' ? raw.tasks : {})
      .filter(([k, v]) => typeof k === 'string' && k.length <= 60 && ['todo', 'doing', 'done', 'na'].includes(v)),
  );
  s.reviews = Object.fromEntries(
    Object.entries(raw.reviews && typeof raw.reviews === 'object' ? raw.reviews : {})
      .filter(([k, v]) => typeof k === 'string' && k.length <= 40 && v && v.status === 'human')
      .map(([k, v]) => [k, { status: 'human', by: str(v.by, 40), at: str(v.at, 10), note: str(v.note, 200) }]),
  );
  // 세금 일정마다 진행 단계 (0~4)
  s.taxSteps = Object.fromEntries(
    Object.entries(raw.taxSteps && typeof raw.taxSteps === 'object' ? raw.taxSteps : {})
      .filter(([k, v]) => typeof k === 'string' && k.length <= 60 && Number.isInteger(v) && v >= 0 && v <= 4),
  );
  // '나중에'로 미룬 카드: 키 → 다시 보일 날짜
  s.snooze = Object.fromEntries(
    Object.entries(raw.snooze && typeof raw.snooze === 'object' ? raw.snooze : {})
      .filter(([k, v]) => typeof k === 'string' && k.length <= 80 && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)),
  );
  // 자동 기록: 누가·언제·무엇을 (최근 300건)
  s.log = (Array.isArray(raw.log) ? raw.log : []).slice(-300)
    .filter((l) => l && typeof l.at === 'string' && typeof l.what === 'string')
    .map((l) => ({ at: l.at.slice(0, 30), by: str(l.by, 40), role: ['owner', 'staff', 'office', 'ai'].includes(l.role) ? l.role : 'owner', what: str(l.what, 200), kind: str(l.kind, 20) }));
  // 비서 인박스: 확인 전 초안(inbox) → 확정 사건(events) → 장부(stock, waste, notes)
  const fin = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  const KIND_OK = ['waste', 'stock', 'use', 'purchase', 'note', 'menu', 'idea', 'review'];
  s.inbox = (Array.isArray(raw.inbox) ? raw.inbox : []).slice(-30).filter((e) => e && KIND_OK.includes(e.kind)).map((e) => ({
    id: str(e.id, 40) || newId('ev'), kind: e.kind, name: str(e.name, 60), ingredientId: str(e.ingredientId, 40), qty: fin(e.qty), unit: str(e.unit, 12),
    candidates: (Array.isArray(e.candidates) ? e.candidates : []).filter((x) => typeof x === 'string').slice(0, 3), by: str(e.by, 40), role: oneOf(e.role, ['owner', 'staff', 'office', 'ai'], 'owner'),
    priceCents: fin(e.priceCents), text: str(e.text, e.kind === 'review' ? 1200 : 300), menuId: str(e.menuId, 40), from: str(e.from, 12),
    rating: Number.isInteger(e.rating) && e.rating >= 1 && e.rating <= 5 ? e.rating : null, platform: str(e.platform, 12), lang: str(e.lang, 2),
    themes: (Array.isArray(e.themes) ? e.themes : []).filter((t) => typeof t === 'string' && t.length <= 12).slice(0, 8),
    conf: Object.fromEntries(Object.entries(e.conf && typeof e.conf === 'object' ? e.conf : {}).filter(([, v]) => typeof v === 'number').slice(0, 8)),
    anon: e.anon === true,
    unitDef: e.unitDef && fin(e.unitDef.amount) && isStdUnit(e.unitDef.unit) ? { amount: e.unitDef.amount, unit: e.unitDef.unit } : null,
  }));
  s.events = (Array.isArray(raw.events) ? raw.events : []).slice(-500).filter((e) => e && typeof e.at === 'string' && KIND_OK.includes(e.kind)).map((e) => ({
    id: str(e.id, 40), at: e.at.slice(0, 30), by: str(e.by, 40), role: oneOf(e.role, ['owner', 'staff', 'office', 'ai'], 'owner'), kind: e.kind,
    text: str(e.text, 300), name: str(e.name, 60), qty: fin(e.qty), unit: str(e.unit, 12), priceCents: fin(e.priceCents), status: oneOf(e.status, ['confirmed', 'undone'], 'confirmed'), summary: str(e.summary, 200),
  }));
  s.stock = Object.fromEntries(Object.entries(raw.stock && typeof raw.stock === 'object' ? raw.stock : {})
    .filter(([k, v]) => typeof k === 'string' && v && fin(v.qty) !== null)
    .map(([k, v]) => [k.slice(0, 40), { qty: v.qty, unit: str(v.unit, 12), at: str(v.at, 30), by: str(v.by, 40) }]));
  s.waste = (Array.isArray(raw.waste) ? raw.waste : []).slice(-500).filter((w) => w && typeof w.at === 'string').map((w) => ({
    id: str(w.id, 40), at: w.at.slice(0, 30), by: str(w.by, 40), ingredientId: str(w.ingredientId, 40), qty: fin(w.qty), unit: str(w.unit, 12), lossCents: fin(w.lossCents),
  }));
  s.notes = (Array.isArray(raw.notes) ? raw.notes : []).slice(-200).filter((n) => n && typeof n.text === 'string').map((n) => ({
    id: str(n.id, 40) || newId('nt'), at: str(n.at, 30), by: str(n.by, 40), role: oneOf(n.role, ['owner', 'staff', 'office', 'ai'], 'owner'), text: str(n.text, 300), done: n.done === true,
  }));
  // 찍기·말하기 결과 기록: 무엇으로 들렸는지(받아쓴 글)와 무엇이 만들어졌는지. 본인 것만 직원에게 간다 (최근 30개)
  s.captureLog = (Array.isArray(raw.captureLog) ? raw.captureLog : []).slice(-30).filter((x) => x && typeof x.at === 'string').map((x) => ({
    id: str(x.id, 40) || newId('cl'), at: str(x.at, 30), actor: str(x.actor, 40), by: str(x.by, 40), kind: oneOf(x.kind, ['voice', 'photo', 'text'], 'voice'),
    transcript: str(x.transcript, 500), lang: oneOf(x.lang, ['', 'ko', 'de'], ''), group: str(x.group, 40), error: str(x.error, 40),
    counts: { proposals: Number.isInteger(x.counts && x.counts.proposals) ? x.counts.proposals : 0, inbox: Number.isInteger(x.counts && x.counts.inbox) ? x.counts.inbox : 0, handover: Number.isInteger(x.counts && x.counts.handover) ? x.counts.handover : 0 },
  }));
  // 바통 터치 메모: 날짜별, 마감 조 → 다음 오픈 조 (최근 14일, 하루 30개)
  s.handovers = Object.fromEntries(Object.entries(raw.handovers && typeof raw.handovers === 'object' ? raw.handovers : {})
    .filter(([d, v]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && v && Array.isArray(v.notes)).sort(([a], [b]) => a.localeCompare(b)).slice(-14)
    .map(([d, v]) => [d, { notes: v.notes.filter((n) => n && typeof n.text === 'string' && n.text.trim()).slice(-30).map((n) => ({
      id: str(n.id, 40) || newId('ho'), at: str(n.at, 30), by: str(n.by, 40), role: oneOf(n.role, ['owner', 'staff'], 'staff'),
      text: str(n.text, 200).trim(), kind: oneOf(n.kind, ['out', 'equip', 'note'], 'note'), source: oneOf(n.source, ['voice', 'text', 'ritual'], 'text'),
    })) }]));
  // 통합 제안 대기열 (사진·음성·전자 인보이스·에이전트) — 최근 300개
  s.proposals = (Array.isArray(raw.proposals) ? raw.proposals : []).slice(-300).map(normalizeProposal).filter(Boolean);
  const iq = raw.intake && typeof raw.intake === 'object' ? raw.intake : {};
  const ist = iq.stats || {};
  s.intake = {
    queue: (Array.isArray(iq.queue) ? iq.queue : []).slice(-20).map(normalizeDraft).filter(Boolean),
    stats: { receipts: num(ist.receipts) || 0, lines: num(ist.lines) || 0, fields: num(ist.fields) || 0, changed: num(ist.changed) || 0 },
    // 거래처 품번 → 재료 id (전자 인보이스 자동 맞추기)
    articles: Object.fromEntries(Object.entries(iq.articles && typeof iq.articles === 'object' ? iq.articles : {})
      .filter(([k, v]) => typeof k === 'string' && k.length <= 90 && typeof v === 'string').slice(-800).map(([k, v]) => [k, v.slice(0, 40)])),
  };
  s.chat = (Array.isArray(raw.chat) ? raw.chat : []).slice(-40)
    .filter((c) => c && (c.role === 'user' || c.role === 'assistant') && typeof c.content === 'string' && c.content.trim())
    .map((c) => ({ role: c.role, content: c.content.slice(0, 6000), at: str(c.at, 20), unverified: (Array.isArray(c.unverified) ? c.unverified : []).map((x) => str(String(x), 20)).slice(0, 10) }));
  const ad = raw.advisor && typeof raw.advisor === 'object' ? raw.advisor : {};
  s.advisor = { brief: str(ad.brief, 4000), at: typeof ad.at === 'string' ? ad.at.slice(0, 20) : null, key: str(ad.key, 64), unverified: (Array.isArray(ad.unverified) ? ad.unverified : []).map((x) => str(String(x), 20)).slice(0, 10) };
  s.updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : null;
  s.sample = raw.sample === true;
  return s;
}

function normalizeDraft(d) {
  if (!d || typeof d !== 'object') return null;
  const fin = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  const line = (l) => ({
    id: str(l.id, 40) || newId('rl'),
    include: l.include !== false,
    name: str(l.name, 80),
    amount: str(String(l.amount ?? ''), 20),
    unit: isStdUnit(l.unit) ? l.unit : 'kg',
    gross: str(String(l.gross ?? ''), 20),
    vatRate: oneOf(l.vatRate, [0.07, 0.19], 0.07),
    ingredientId: str(l.ingredientId, 40),
    newName: str(l.newName, 60),
    uncertain: (Array.isArray(l.uncertain) ? l.uncertain : []).map((x) => str(String(x), 20)).slice(0, 6),
    ...(l.articleId ? { articleId: str(l.articleId, 40) } : {}),
    ...(Number.isFinite(l.netCents) ? { netCents: l.netCents } : {}),
    ...(l.remembered === true ? { remembered: true } : {}),
    ...(l.extra === true ? { extra: true } : {}),
    ...(l.pfand === true ? { pfand: true } : {}),
  });
  const doc = d.doc && typeof d.doc === 'object' ? d.doc : null;
  const ev = d.evidence && typeof d.evidence === 'object' && typeof d.evidence.id === 'string' ? d.evidence : null;
  return {
    id: str(d.id, 40) || newId('rcpt'),
    createdAt: str(d.createdAt, 10),
    source: oneOf(d.source, ['ai', 'manual', 'einvoice'], 'manual'),
    supplier: str(d.supplier, 60),
    date: typeof d.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.date) ? d.date : '',
    total: str(String(d.total ?? ''), 20),
    lines: (Array.isArray(d.lines) ? d.lines : []).slice(0, 80).map(line),
    ai: Array.isArray(d.ai) ? d.ai.slice(0, 80).map((a) => ({ id: str(a.id, 40), name: str(a.name, 80), amount: str(String(a.amount ?? ''), 20), unit: str(a.unit, 4), gross: str(String(a.gross ?? ''), 20), vatRate: a.vatRate })) : null,
    ...(doc ? { doc: {
      format: oneOf(doc.format, ['CII', 'UBL'], 'CII'), invoiceNo: str(doc.invoiceNo, 40), vatId: str(doc.vatId, 20), seller: str(doc.seller, 40), credit: doc.credit === true,
      netCents: fin(doc.netCents), taxCents: fin(doc.taxCents), grossCents: fin(doc.grossCents),
      taxes: (Array.isArray(doc.taxes) ? doc.taxes : []).slice(0, 6).map((t) => ({ rate: fin(t && t.rate), base: fin(t && t.base), tax: fin(t && t.tax) })),
      ok: doc.ok === true, problems: (Array.isArray(doc.problems) ? doc.problems : []).map((x) => str(String(x), 80)).slice(0, 6),
    } } : {}),
    ...(ev ? { evidence: { id: str(ev.id, 48), sha: /^[0-9a-f]{64}$/.test(ev.sha || '') ? ev.sha : '', name: str(ev.name, 80) } } : {}),
    // 이메일로 자동 수신된 초안: 출처 배지용 (본문은 없다) · 원본만 왔고 사람이 읽어야 하면 manual
    ...(d.mail && typeof d.mail === 'object' ? { mail: { from: str(d.mail.from, 80), subject: str(d.mail.subject, 120), at: str(d.mail.at, 30), manual: d.mail.manual === true, flags: (Array.isArray(d.mail.flags) ? d.mail.flags : []).filter((f) => typeof f === 'string').map((f) => f.slice(0, 40)).slice(0, 8) } } : {}),
  };
}

// 메뉴를 고칠 때 이전 값을 지우지 않고 이력으로 남긴다.
export function upsertMenu(state, menu, nowIso) {
  const next = structuredClone(state);
  const i = next.menus.findIndex((m) => m.id === menu.id);
  if (i === -1) {
    next.menus.push({ ...menu, history: [], updatedAt: nowIso });
  } else {
    const prev = next.menus[i];
    const snapshot = { name: prev.name, priceCents: prev.priceCents, taxRate: prev.taxRate, lines: prev.lines, at: prev.updatedAt };
    next.menus[i] = { ...menu, history: [...(prev.history || []), snapshot].slice(-20), updatedAt: nowIso };
  }
  next.updatedAt = nowIso;
  return next;
}

// 출처 집계(검증부용)
export function sourceStats(state) {
  const counts = { receipt: 0, quote: 0, estimate: 0, owner: 0 };
  let rough = 0;
  let lines = 0;
  for (const i of state.ingredients) for (const p of i.purchases) counts[p.source] += 1;
  for (const f of state.fixedCosts) counts[f.source] += 1;
  for (const m of state.menus) for (const l of m.lines) {
    lines += 1;
    if (l.precision === 'rough') rough += 1;
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const soft = counts.estimate + counts.owner;
  return { counts, total, estimateRatio: total ? soft / total : null, rough, lines };
}

// ── 통합 제안(Proposal) 모양 (판정·반영은 core/proposals.js) ──
export const SOURCES = ['photo', 'voice', 'einvoice', 'agent', 'email'];
export const INTENTS = ['purchase', 'stock', 'order_draft', 'review_reply', 'shift_change', 'hygiene'];
export const STATUSES = ['pending', 'approved', 'rejected'];
export const ACTOR_ROLES = ['owner', 'staff', 'agent'];
export const REQ_ID = /^[A-Za-z0-9_-]{8,64}$/;

const pstr = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const pfin = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const pday = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const pone = (v, list, d) => (list.includes(v) ? v : d);

// 의도마다 받는 칸만 남긴다 (모르는 칸은 버린다)
export function cleanPayload(intent, p) {
  const x = p && typeof p === 'object' ? p : {};
  switch (intent) {
    case 'purchase': return {
      ingredientId: pstr(x.ingredientId, 40), name: pstr(x.name, 60), qty: pfin(x.qty), unit: pstr(x.unit, 12),
      grossCents: Number.isInteger(x.grossCents) ? x.grossCents : null, netCents: Number.isInteger(x.netCents) ? x.netCents : null,
      vatRate: [0, 0.07, 0.19].includes(x.vatRate) ? x.vatRate : null, date: pday(x.date) ? x.date : '', supplier: pstr(x.supplier, 60),
    };
    case 'stock': return { ingredientId: pstr(x.ingredientId, 40), name: pstr(x.name, 60), qty: pfin(x.qty), unit: pstr(x.unit, 12) };
    case 'hygiene': return { device: pstr(x.device, 40), kind: x.kind === 'freezer' ? 'freezer' : 'fridge', temp: pfin(x.temp), action: pstr(x.action, 200) };
    case 'order_draft': return {
      supplier: pstr(x.supplier, 60), message: pstr(x.message, 2000),
      lines: (Array.isArray(x.lines) ? x.lines : []).slice(0, 40).map((l) => ({ ingredientId: pstr(l && l.ingredientId, 40), name: pstr(l && l.name, 60), qty: pfin(l && l.qty), unit: pstr(l && l.unit, 12) })),
    };
    case 'review_reply': return { reviewId: pstr(x.reviewId, 40), text: pstr(x.text, 1200) };
    case 'shift_change': return { slotId: pstr(x.slotId, 40), kind: pone(x.kind, ['swap', 'give', 'sick'], 'give'), to: typeof x.to === 'string' && x.to ? x.to.slice(0, 40) : null, reason: pone(x.reason, ['', 'sick', 'personal'], ''), note: pstr(x.note, 200) };
    default: return {};
  }
}

export function normalizeProposal(p) {
  if (!p || typeof p !== 'object' || !INTENTS.includes(p.intentType)) return null;
  const ec = p.engineCheck && typeof p.engineCheck === 'object' ? p.engineCheck : {};
  return {
    id: pstr(p.id, 40) || newId('pr'),
    clientReqId: REQ_ID.test(p.clientReqId || '') ? p.clientReqId : '',
    source: pone(p.source, SOURCES, 'photo'),
    actorRole: pone(p.actorRole, ACTOR_ROLES, 'staff'),
    actor: pstr(p.actor, 40),
    actorName: pstr(p.actorName, 40),
    intentType: p.intentType,
    payload: cleanPayload(p.intentType, p.payload),
    engineCheck: { status: pone(ec.status, ['ok', 'warn', 'error'], 'error'), flags: (Array.isArray(ec.flags) ? ec.flags : []).filter((f) => typeof f === 'string').map((f) => f.slice(0, 40)).slice(0, 12) },
    evidenceId: /^ev_[A-Za-z0-9_-]{8,40}$/.test(p.evidenceId || '') ? p.evidenceId : '',
    sender: pstr(p.sender, 80), // 이메일 자동 수신일 때 보낸 주소 (출처 배지)
    status: pone(p.status, STATUSES, 'pending'),
    auto: p.auto === true,
    edited: p.edited === true,
    group: pstr(p.group, 40),
    at: pstr(p.at, 30),
    decidedAt: pstr(p.decidedAt, 30),
    decidedBy: pstr(p.decidedBy, 40),
  };
}

