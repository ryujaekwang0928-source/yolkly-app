// '지금' 탭 = 오늘 한 장 (하루 타임라인, 시안 A)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../src/store/schema.js';
import { buildDemo } from '../src/demo/demo.js';
import { timelineRows, timelineView } from '../src/ui/views/timeline.js';
import { toMin } from '../src/rhythm/blocks.js';

const TODAY = '2026-12-18';
const at = (hm) => toMin(hm);
function shop() {
  const s = normalize(buildDemo(TODAY));
  s.settings.timeBlocks = [
    { id: 'b-open', label: '오픈 준비', startTime: '09:30', endTime: '11:00', mode: 'routine', target: 'all', items: [{ id: 'i1', text: '냉장고 온도', enabled: true, required: true, linkedAction: 'temp' }, { id: 'i2', text: '홀 정리', enabled: true, required: false }] },
    { id: 'b-lunch', label: '점심 피크', startTime: '12:00', endTime: '14:00', mode: 'peak', target: 'all', items: [] },
    { id: 'b-mid', label: '오후 준비', startTime: '14:00', endTime: '17:00', mode: 'routine', target: 'all', items: [{ id: 'i3', text: '소스 만들기', enabled: true }] },
    { id: 'b-close', label: '마감', startTime: '22:00', endTime: '00:30', mode: 'closing', target: 'all', items: [{ id: 'i4', text: '현금 세기', enabled: true, linkedAction: 'cash' }] },
    { id: 'b-own', label: '사장 정산', startTime: '17:00', endTime: '18:00', mode: 'routine', target: 'owner', items: [{ id: 'i5', text: '송장 확인', enabled: true }] },
  ];
  return normalize(s);
}
const ctx = (s, minutes, extra = {}) => ({ state: s, today: TODAY, hour: Math.floor(minutes / 60), ui: { nowMin: minutes, web: extra.web || null, weather: extra.weather || null, acks: {} }, check: null });
const states = (rows) => rows.map((r) => `${r.block.id}:${r.st}`);

test('시간대 상태: 지난 것 · 지금 · 다음 한 칸 · 그 뒤 (사장은 사장 블록까지, 직원은 빠짐)', () => {
  const s = shop();
  assert.deepEqual(states(timelineRows(s, 'owner', at('15:20'))), ['b-open:past', 'b-lunch:past', 'b-mid:now', 'b-own:next', 'b-close:later']);
  assert.deepEqual(states(timelineRows(s, 'staff', at('15:20'))), ['b-open:past', 'b-lunch:past', 'b-mid:now', 'b-close:next']);
  // 영업 전: 모두 앞으로 · 맨 앞만 '다음'
  assert.deepEqual(states(timelineRows(s, 'owner', at('08:00'))), ['b-open:next', 'b-lunch:later', 'b-mid:later', 'b-own:later', 'b-close:later']);
  // 자정 넘은 마감(00:10): 마감이 지금이고 나머지는 모두 지난 것
  assert.deepEqual(states(timelineRows(s, 'owner', at('00:10'))), ['b-open:past', 'b-lunch:past', 'b-mid:past', 'b-own:past', 'b-close:now']);
  // 시간대 사이 빈 틈(11:30): 지금 칸 없이 다음이 점심
  assert.deepEqual(states(timelineRows(s, 'owner', at('11:30'))), ['b-open:past', 'b-lunch:next', 'b-mid:later', 'b-own:later', 'b-close:later']);
});

test('화면: 지금 칸 하나만 크게, 지난 칸은 빠진 것 개수, 다음은 점선 한 줄 · 3D 지도 입구와 오늘 흐름은 홈에 없음', () => {
  const s = shop();
  const html = timelineView(ctx(s, at('15:20')));
  assert.equal((html.match(/class="day now/g) || []).length, 1);
  assert.match(html, /<li class="day past">[\s\S]*?오픈 준비[\s\S]*?빠진 것 2개/);
  assert.match(html, /<li class="day next">[\s\S]*?다음[\s\S]*?사장 정산/);
  assert.doesNotMatch(html, /fl3-entry|3D 가게 지도 열기|오늘 흐름/);
  // 빠진 것 펼치기 → 지금 했어요 버튼 (기존 체크 동작 그대로)
  const open = timelineView({ ...ctx(s, at('15:20')), ui: { ...ctx(s, at('15:20')).ui, tlOpen: 'b-open' } });
  assert.match(open, /data-act="tb-check" data-b="b-open" data-i="i1"/);
});

test('피크: 다른 칸은 이름만 · 지금 칸은 피크 · [다른 카드 보기]로 펼침', () => {
  const s = shop();
  const html = timelineView(ctx(s, at('12:30')));
  assert.match(html, /class="day now peak"/);
  assert.match(html, /data-act="peak-open"/);
  assert.doesNotMatch(html, /class="day-h"/); // 힌트 줄 없음
  assert.doesNotMatch(html, /다음 결정/);
  const c = ctx(s, at('12:30')); c.ui.peakOpen = 'b-lunch';
  assert.doesNotMatch(timelineView(c), /class="day now peak"/);
});

test('마감 칸에 손익분기 방어선 · 영업 끝난 뒤에도 맨 아래에 · 날씨는 머리말 한 줄', () => {
  const s = shop();
  const weather = { ok: true, source: 'Open-Meteo', guide: { audience: 'owner', days: [{ label: '오늘', status: 'collecting', weather: { text: '비', tmax: 11.2 }, line: '오늘 비(11°C) · 금요일: 데이터 누적 중(오늘 날씨 요약만 표시)' }, { label: '내일', status: 'collecting', weather: { text: '맑음', tmax: 15 }, line: '내일 맑음(15°C)' }] } };
  const closing = timelineView(ctx(s, at('22:15'), { weather }));
  assert.match(closing, /이번 달 손익분기 방어선/);
  assert.match(closing, /오늘 비 11°C · 내일 맑음 15°C/);
  const notClosing = timelineView(ctx(s, at('15:20'), { weather }));
  assert.doesNotMatch(notClosing, /이번 달 손익분기 방어선/);
  // 직원: 머리말에 돈 알약 없음, 방어선 없음
  // 실제 직원 세션처럼: 서버가 activeMember 를 본인으로 내려준다
  const mia = s.team.find((m) => m.role === 'staff');
  const ss = normalize({ ...s, settings: { ...s.settings, activeMember: mia.id } });
  const staff = timelineView(ctx(ss, at('22:15'), { weather, web: { role: 'staff', shopId: 'x' } }));
  assert.doesNotMatch(staff, /손익분기|class="pills"/);
});

test('피크는 한 곳만 따른다: 영업시간 화면의 피크 설정이 달라도 타임라인 지금 칸은 시간대 블록 기준', () => {
  const s = shop();
  s.settings.peak = [[15, 16]]; // 영업시간 화면에서 15~16시를 피크로 골라 둔 가게
  const html = timelineView(ctx(normalize(s), at('15:20')));
  assert.doesNotMatch(html, /지금은 손님에게 집중하세요|피크 시간이에요/);
  assert.doesNotMatch(html, /class="day now peak"/);
});

test('가게 탭 권한 위임: 직원마다 [마케팅 맡기기] 스위치 · 직원이 없으면 초대 안내 · 사장 줄엔 스위치 없음', async () => {
  const { shopView } = await import('../src/ui/views/v6.js');
  const { openKeys } = await import('../src/ui/dom.js');
  openKeys.add('shop-team');
  const s = shop();
  const staff = s.team.filter((m) => m.role === 'staff');
  const html = shopView({ ...ctx(s, at('15:20')), ui: { ...ctx(s, at('15:20')).ui, web: { role: 'owner', email: 'a@b.de', shopId: 'x' } } });
  assert.equal((html.match(/data-act="mk-lead" data-id="/g) || []).length, staff.length);
  assert.match(html, /직원 \d+명 · 마케팅 담당 \d+명/);
  const empty = normalize({ ...s, team: s.team.filter((m) => m.role === 'owner') });
  const e = shopView({ ...ctx(empty, at('15:20')), ui: { ...ctx(empty, at('15:20')).ui, web: { role: 'owner', email: 'a@b.de', shopId: 'x' } } });
  assert.match(e, /아직 직원이 없어요/);
  assert.doesNotMatch(e, /data-act="mk-lead"/);
  openKeys.delete('shop-team');
});
