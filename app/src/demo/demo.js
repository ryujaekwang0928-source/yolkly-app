// 가상 체험: 직원 8명 한식당의 하루를 13장면으로 돌려 본다.
// 규칙: 체험 상태는 메모리에만 있다(저장하지 않음). 장면은 진짜 엔진 함수로 상태를 바꾼다.
// '아낀 시간'은 생산성 모델 v4.2의 가정값이다(실측 아님). 화면에도 그렇게 쓴다.
import { normalize, emptyState, newId } from '../store/schema.js';
import { sampleData } from '../store/sample.js';
import { parseText } from '../inbox/parse.js';
import { applyEvent } from '../inbox/apply.js';
import { clockIn, clockOut, recordTemps, recordCash, finishRitual } from '../rhythm/rituals.js';
import { addSlot, requestSwap, respondSwap, weekDays } from '../shifts/plan.js';
import { morningBrief, closingCheck, weeklyAdvisor } from '../agents/agents.js';

export const OWNER = { id: '', name: '김하나', role: 'owner' };
export const TEAM = [
  { id: 'd1', name: 'Mia', role: 'staff' }, { id: 'd2', name: 'Jonas', role: 'staff', minijob: true },
  { id: 'd3', name: 'Lena', role: 'staff' }, { id: 'd4', name: 'Tom', role: 'staff' },
  { id: 'd5', name: '민지', role: 'staff' }, { id: 'd6', name: '서준', role: 'staff' },
  { id: 'd7', name: 'Aylin', role: 'staff', minijob: true }, { id: 'd8', name: 'Paul', role: 'staff' },
];
const M = Object.fromEntries(TEAM.map((m) => [m.name, m]));

const addDays = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// 가게 현지 시각 → ISO (브라우저 시간대 기준)
const at = (day, hhmm) => new Date(`${day}T${hhmm}:00`).toISOString();

function say(s, text, who, iso, day) {
  for (const ev of parseText(text, s.ingredients, s.menus)) {
    if (['waste', 'stock', 'use', 'purchase'].includes(ev.kind) && !ev.ingredientId) continue;
    s = applyEvent(s, ev, { by: who.name, role: who.role, at: iso, today: day }).state;
  }
  return s;
}

// 3주치 지난 기록 + 이번 주·다음 주 근무표
export function buildDemo(today) {
  let s = normalize(sampleData({ ...emptyState(), profile: { ...emptyState().profile, country: 'DE', state: 'SN', city: 'leipzig', category: 'asian', ownerName: OWNER.name, shopName: '하나 키친 (체험)', legalForm: 'einzel', foundedOn: '2025-03-01', alcohol: true, employees: true } }));
  s.team = TEAM.map((m) => ({ ...m }));
  s.profile.joinedOn = addDays(today, -21); // 3주 전부터 Yolkly 사용
  // 거래처·손님용 독일어 이름 (주문 메시지·캡션)
  const DE = { 쌀: 'Reis', '소고기(불고기용)': 'Rindfleisch (dünn geschnitten)', '돼지고기 앞다리': 'Schweineschulter', 김치: 'Kimchi', 고추장: 'Gochujang (Chilipaste)', 두부: 'Tofu', 계란: 'Eier', 양파: 'Zwiebeln', 콩나물: 'Sojasprossen', 떡볶이떡: 'Reiskuchen (Tteok)', 참기름: 'Sesamöl', '콜라 0,33 L': 'Cola 0,33 l', 당면: 'Glasnudeln',
    '불고기 덮밥': 'Bulgogi-Reisschale', 비빔밥: 'Bibimbap', 김치찌개: 'Kimchi-Eintopf', 떡볶이: 'Tteokbokki (scharfe Reiskuchen)', 콜라: 'Cola', 잡채: 'Japchae (Glasnudeln mit Gemüse)' };
  s.ingredients = s.ingredients.map((i) => ({ ...i, de: DE[i.name] || '' }));
  s.menus = s.menus.map((m) => ({ ...m, de: DE[m.name] || '' }));
  s.sample = false;
  s.settings = { ...s.settings, activeMember: '', placeSeen: true };
  s.profile.biz = { street: 'Karl-Liebknecht-Straße 10', zip: '04107', city: 'Leipzig', activity: '', email: 'hallo@hana-kitchen.example', phone: '0341 000000' };
  // 이미 끝낸 행정
  s.tasks = { 'sn-gast-anzeige': 'done', 'de-gewerbe': 'done', 'de-bgn': 'done', 'de-fragebogen': 'done', 'de-kasse': 'done', 'de-lm-reg': 'done', 'de-ifsg': 'done' };
  const staffRot = TEAM;
  for (let k = 21; k >= 1; k--) {
    const day = addDays(today, -k);
    const dow = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
    if (dow === 0) continue; // 월요일 휴무
    const a = staffRot[k % 8], b = staffRot[(k + 3) % 8], c = staffRot[(k + 5) % 8];
    s = clockIn(s, OWNER, at(day, '09:30'));
    s = clockIn(s, a, at(day, '10:00')); s = clockIn(s, b, at(day, '16:00')); s = clockIn(s, c, at(day, '16:00'));
    s = recordTemps(s, [{ name: '냉장고', kind: 'fridge', temp: 4 }, { name: '냉동고', kind: 'freezer', temp: -19 }], { by: a.name, at: at(day, '10:05') });
    s = finishRitual(s, day, 'open', { by: a.name, at: at(day, '10:06') });
    s = say(s, '양파 5kg 9,40유로에 샀음', b, at(day, '10:20'), day);
    if (k % 4 === 1) s = say(s, '양파 1kg 버림', c, at(day, '21:50'), day);
    if (k % 6 === 2) s = say(s, '계란 다 떨어짐', a, at(day, '13:30'), day);
    s = say(s, ['두부 2모 남음', '김치 1kg 남음', '콩나물 500g 남음', '쌀 5kg 남음'][k % 4], c, at(day, '21:40'), day);
    s = clockOut(s, a, at(day, '16:00')); s = clockOut(s, b, at(day, '22:00')); s = clockOut(s, c, at(day, '22:00')); s = clockOut(s, OWNER, at(day, '22:30'));
    s = recordCash(s, { countedCents: 38000 + k * 1130, zCents: 142000 + k * 2710, by: OWNER.name, at: at(day, '22:20'), day });
    s = finishRitual(s, day, 'close', { by: OWNER.name, at: at(day, '22:25') });
  }
  // 근무표: 지난주·이번 주·다음 주 (오픈 10–16 두 명, 마감 16–22 세 명)
  for (const off of [-1, 0, 1]) {
    weekDays(today, off).forEach((d, i) => {
      if (i === 0) return;
      const r = (i + off * 3 + 8) % 8;
      for (const j of [0, 1]) s = addSlot(s, { day: d, start: '10:00', end: '16:00', label: '오픈', memberId: TEAM[(r + j) % 8].id });
      for (const j of [2, 3, 4]) s = addSlot(s, { day: d, start: '16:00', end: '22:00', label: '마감', memberId: TEAM[(r + j) % 8].id });
    });
  }
  // 필요 인원: 월요일 휴무, 토요일 마감은 4명 (데모에서 토요일이 '1명 모자람'으로 보이게)
  s = { ...s, shiftPlan: { ...s.shiftPlan, need: { 't-open': [0, 2, 2, 2, 2, 2, 2], 't-close': [0, 3, 3, 3, 3, 4, 3] } } };
  // 오늘 오픈은 Mia·Aylin, 마감에 Lena·Tom 없음(장면에서 씀) — 오늘 근무를 장면에 맞게 다시 짠다
  s = { ...s, shiftPlan: { ...s.shiftPlan, slots: s.shiftPlan.slots.filter((x) => x.day !== today) } };
  for (const [n, st, en] of [['Mia', '10:00', '16:00'], ['Aylin', '10:00', '16:00'], ['Lena', '16:00', '22:00'], ['서준', '16:00', '22:00'], ['민지', '16:00', '22:00']]) s = addSlot(s, { day: today, start: st, end: en, label: st === '10:00' ? '오픈' : '마감', memberId: M[n].id });
  // 리뷰·아이디어·게시물 이력
  s.guestReviews = [
    { id: 'gr1', at: at(addDays(today, -6), '20:00'), by: OWNER.name, rating: 5, platform: 'google', lang: 'de', text: 'Super leckeres Bibimbap und sehr freundliches Personal!', themes: ['taste', 'service'], reply: 'Vielen Dank!', status: 'replied', doneAt: at(addDays(today, -6), '21:00') },
    { id: 'gr2', at: at(addDays(today, -3), '19:00'), by: OWNER.name, rating: 3, platform: 'google', lang: 'de', text: 'Essen gut, aber wir mussten lange warten.', themes: ['taste', 'wait'], reply: '', status: 'new', doneAt: '' },
  ];
  s.ideas = [{ id: 'di1', at: at(addDays(today, -15), '15:00'), by: 'Tom', role: 'staff', anon: false, text: '마감 때 김치통 라벨에 날짜 쓰기', tag: 'process', status: 'try', reply: '좋아요, 2주 해 봐요', until: addDays(today, -1), decidedBy: OWNER.name, decidedAt: at(addDays(today, -15), '18:00') }];
  s.log = (s.log || []).slice(-60);
  s.agentRuns = [];
  s.updatedAt = at(today, '06:00');
  return normalize(s);
}

const run = (s, r) => ({ ...s, agentRuns: [...(s.agentRuns || []).filter((x) => x.key !== r.key), { ...r, at: new Date().toISOString(), acted: {} }] });

// 장면: who = 누구 화면으로 볼지, route = 어느 화면, save = 앱 없을 때와 비교(분, 모델 가정)
export const SCENES = [
  { t: '06:30', title: '출근길 30초', who: OWNER, route: 'home', ui: { agTab: 'brief' },
    field: '사장 김하나는 지하철에서 폰을 엽니다. 어젯밤 무슨 일이 있었는지, 오늘 누가 오는지 모릅니다.',
    taps: '앱 열기 1번',
    app: ['AI 참모가 어제 마감을 점검하고 아침 브리핑을 만들어 둠', '오늘 근무 5명, 답할 리뷰, 2주 시험 끝난 아이디어를 한 장에'],
    before: '단톡 거슬러 읽기, 직원에게 전화, 노트 뒤적이기', save: { owner: 10, irq: 2 },
    apply: (s, d) => run(run(s, closingCheck(s, addDays(d, -1))), morningBrief(s, d)) },
  { t: '09:55', title: '오픈 루틴 (직원 Mia)', who: M.Mia, route: 'home',
    field: 'Mia가 문을 열고, 냉장고가 8°C인 걸 봅니다. 문이 덜 닫혀 있었어요.',
    taps: '누름 4번 + 숫자 2개 + 한마디',
    app: ['출근 기록(근무 초안), 온도 기록(위생 자가점검 초안)', '기준을 넘으니 "어떻게 했나요?"를 바로 물어 조치까지 기록', '사장에게 전화할 필요 없음'],
    before: '종이 온도표, 사장에게 사진 보내기, 출근 시간은 사장이 따로 적기', save: { owner: 6, staff: -1, irq: 1 },
    apply: (s, d) => { s = clockIn(s, M.Mia, at(d, '09:55')); s = clockIn(s, M.Aylin, at(d, '10:00')); s = recordTemps(s, [{ name: '냉장고', kind: 'fridge', temp: 8, action: '문이 덜 닫혀 있었음 · 닫고 30분 뒤 5°C' }, { name: '냉동고', kind: 'freezer', temp: -19 }], { by: 'Mia', at: at(d, '10:02') }); return finishRitual(s, d, 'open', { by: 'Mia', at: at(d, '10:04') }); } },
  { t: '10:20', title: '납품 (직원 Aylin)', who: M.Aylin, route: 'home',
    field: '양파가 왔는데 값이 올랐습니다. Aylin은 상자를 든 채 한마디만 남깁니다.',
    taps: '말 1번 + ✓ 1번',
    app: ['"양파 10kg 24유로에 샀음" → 매입 단가 기록', '양파가 들어간 메뉴 원가율을 다시 계산 → 사장 화면에 경고', '기록자 Aylin · 시각 자동'],
    before: '영수증을 상자에 넣고, 월말에 사장이 엑셀에 입력. 단가 오른 걸 한 달 뒤에 앎', save: { owner: 8, irq: 1 },
    apply: (s, d) => say(s, '양파 10kg 24유로에 샀음', M.Aylin, at(d, '10:20'), d) },
  { t: '11:05', title: '폐기 (직원 Jonas)', who: M.Jonas, route: 'stock',
    field: 'Jonas가 상한 양파 2kg을 버립니다. 손이 젖어 있어요.',
    taps: '말 1번 + ✓ 1번',
    app: ['폐기와 손실 금액 기록', '주간 참모가 "양파를 2주에 몇 번 버림"을 패턴으로 잡아 다음 주 제안에 씀'],
    before: '기록 없음. 버린 돈이 얼마인지 아무도 모름', save: { owner: 3, staff: -0.5 },
    apply: (s, d) => say(s, '양파 2kg 버림', M.Jonas, at(d, '11:05'), d) },
  { t: '11:40', title: '결근 (직원 Lena)', who: M.Tom, route: 'shifts',
    field: 'Lena가 아파서 오늘 마감에 못 옵니다. 지금은 쉬는 날인 Tom이 폰을 봅니다.',
    taps: 'Lena: 못 나와요 → 병가 (누름 2번) · Tom: 받을게요 (1번)',
    app: ['오늘 16–22 근무가 바로 "빈 근무"가 되고, 들어갈 수 있는 동료(겹침·휴식 확인)에게 보임', '동료에게는 "자리 비었음"만, 사유(병가)는 사장에게만', 'WhatsApp 문구 자동 복사'],
    before: '사장이 직원 8명에게 차례로 전화. 평균 20~30분, 점심 준비 중에', save: { owner: 25, irq: 4 },
    apply: (s, d) => { const sl = s.shiftPlan.slots.find((x) => x.day === d && x.memberId === M.Lena.id); return sl ? requestSwap(s, { slotId: sl.id, kind: 'sick', from: M.Lena.id, by: 'Lena', at: at(d, '11:40'), reason: 'sick' }) : s; } },
  { t: '11:50', title: '사장 승인 한 번', who: OWNER, route: 'shifts',
    field: 'Tom이 받았습니다. 김하나는 주방에서 손을 닦고 카드 한 장만 봅니다.',
    taps: '승인 1번',
    app: ['승인 카드: 근무·사람·규칙 확인(휴식 11시간·하루 10시간)', '승인하면 Tom 화면과 근무표에 바로 반영 → 저녁 출근 기록과 이어짐'],
    before: '전화 통화로 확정, 종이 근무표 고치기, 단톡에 다시 공지', save: { owner: 5 },
    apply: (s, d) => { const w = (s.swaps || []).find((x) => x.kind === 'sick' && x.status === 'asked'); return w ? respondSwap(s, w.id, { memberId: M.Tom.id, accept: true, at: at(d, '11:50') }) : s; } },
  { t: '12:00', title: '점심 피크: 앱은 조용히', who: OWNER, route: 'home',
    field: '홀이 꽉 찼습니다. 아무도 폰을 볼 수 없어요.',
    taps: '0번',
    app: ['피크 시간에는 알림을 띄우지 않음', '들어온 일은 확인 카드로 쌓였다가 피크 뒤에 한 번에'],
    before: '직원이 "사장님, 계란 없어요!"라고 계속 부름', save: { irq: 3 },
    apply: (s) => s },
  { t: '14:30', title: '손님 리뷰 (사장)', who: OWNER, route: 'home',
    field: '구글에 2점 리뷰가 달렸습니다: 오래 기다렸고 음식이 식었다.',
    taps: '붙여 넣기 1번 + 복사 1번 + 답글 달았음 1번',
    app: ['별점·언어·주제(대기·식음) 자동', '독일어 답글 초안 (보상 약속 없이)', '"대기" 불만이 2번째 → 팀에 물어보기 버튼'],
    before: '답글을 쓸 말이 없어 며칠 미룸, 또는 감정적으로 답함', save: { owner: 15 },
    apply: (s, d) => say(s, '리뷰: ★★ Google · Wir haben 40 Minuten gewartet und das Essen war kalt.', OWNER, at(d, '14:30'), d) },
  { t: '15:10', title: '직원 아이디어 (민지)', who: M['민지'], route: 'home',
    field: '민지는 점심마다 반찬 리필 요청이 많은 걸 압니다.',
    taps: '한마디 1번',
    app: ['"점심에 반찬 셀프바 만들면 어때요?" → 팀 아이디어로', '사장 화면에 반찬 원가·관련 숫자가 붙어서 올라감', '사장이 [해 보자] 하면 2주 시험 → 결과를 다시 물음'],
    before: '말로 했다가 잊힘. 직원은 "말해도 소용없다"고 느낌', save: { owner: 3 },
    apply: (s, d) => say(s, '아이디어: 점심에 반찬 셀프바 만들면 어때요? 리필 요청이 너무 많아요', M['민지'], at(d, '15:10'), d) },
  { t: '16:00', title: '교대 (Mia → 서준)', who: M['서준'], route: 'home',
    field: 'Mia가 퇴근하며 전할 말이 있습니다. 서준은 막 왔어요.',
    taps: '한마디 1번 + 퇴근 1번',
    app: ['인수인계 메모가 다음 사람 화면에', 'Mia 퇴근·서준 출근 기록 → 근무 초안 자동'],
    before: '쪽지, 깜빡함, 서준이 사장에게 다시 물어봄', save: { owner: 6, irq: 2 },
    apply: (s, d) => { s = say(s, '메모: 서준, 김치 새로 담가야 해요. 콩나물 오늘 다 씀', M.Mia, at(d, '15:58'), d); s = clockOut(s, M.Mia, at(d, '16:00')); s = clockOut(s, M.Aylin, at(d, '16:00')); s = clockIn(s, M['서준'], at(d, '16:00')); s = clockIn(s, M['민지'], at(d, '16:00')); return clockIn(s, M.Tom, at(d, '16:02')); } },
  { t: '17:00', title: '행정 한 건 (사장)', who: OWNER, route: 'admin', ui: { packet: 'de-ifsg' },
    field: '새 직원 Paul이 다음 주에 들어옵니다. 위생 교육 확인서가 있어야 해요.',
    taps: '서류 꾸러미 열기 1번 + 메일 앱 열기 1번',
    app: ['라이프치히 담당 관청·준비물·독일어 예약 메일이 이미 준비됨', '보낸 뒤 [냈어요] → 접수 번호와 함께 기록'],
    before: '어디서 하는지 검색, 홈페이지 헤매기, 메일 쓰기 — 30분 이상', save: { owner: 25 },
    apply: (s) => s },
  { t: '22:30', title: '마감 (사장)', who: OWNER, route: 'stock',
    field: '피곤합니다. 현금 세고, 내일 뭘 시킬지 정해야 해요.',
    taps: '누름 5번 + 현금 숫자 1개',
    app: ['현금 기록(현금출납 초안), 퇴근 기록', '구매 기록으로 계산한 발주 제안 + 독일어 주문 메시지'],
    before: '재고를 머리로 계산, 공급업체 문자를 처음부터 씀', save: { owner: 12, irq: 1 },
    apply: (s, d) => { s = recordCash(s, { countedCents: 41250, zCents: 168900, by: OWNER.name, at: at(d, '22:20'), day: d }); for (const n of ['서준', '민지', 'Tom']) s = clockOut(s, M[n], at(d, '22:05')); s = clockOut(s, OWNER, at(d, '22:35')); return finishRitual(s, d, 'close', { by: OWNER.name, at: at(d, '22:30') }); } },
  { t: '23:00', title: '하루 정리: AI 참모', who: OWNER, route: 'home', ui: { agTab: 'close' },
    field: '집에 가는 길. 오늘 빠진 게 있었을까요?',
    taps: '0번',
    app: ['마감 점검이 오늘 기록을 훑고 빠진 것만 알려 줌', '주간 참모는 다음 월요일에 "양파 반만 사기" 같은 시험을 제안'],
    before: '다음 날 아침에야 알게 됨', save: { owner: 5 },
    apply: (s, d) => run(run(s, closingCheck(s, d)), weeklyAdvisor(s, d)) },
];

// i번째 장면까지 적용한 상태 (되감기는 처음부터 다시 돌린다 — 결정적)
export function demoStateAt(today, i) {
  let s = buildDemo(today);
  for (let k = 0; k <= i && k < SCENES.length; k++) s = SCENES[k].apply(s, today);
  return normalize({ ...s, settings: { ...s.settings, activeMember: SCENES[Math.min(i, SCENES.length - 1)].who.id } });
}

export function savedSoFar(i) {
  const t = { owner: 0, staff: 0, irq: 0 };
  for (const sc of SCENES.slice(0, i + 1)) { t.owner += sc.save.owner || 0; t.staff += sc.save.staff || 0; t.irq += sc.save.irq || 0; }
  return t;
}
