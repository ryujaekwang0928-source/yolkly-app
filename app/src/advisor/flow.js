// 흐름 그래프: 가게 데이터가 어디서 들어와 무엇을 거쳐 어떤 판단이 되는지.
// 그물(force graph)이 아니라 5층 흐름: 입력 → 장부 → 계산 → 판단 → 사람.
// 점의 숫자는 모두 기존 엔진에서 온다. 단계 3에서 '판단' 층의 점들이 에이전트가 된다.
import { breakEven } from '../core/breakeven.js';
import { activePurchases } from '../core/cost.js';
import { applicableRules } from '../rules/engine.js';
import { sourceStats } from '../store/schema.js';
import { buildInsights } from './insights.js';
import { basket, rail, priceProposals, SOON_DAYS } from './basket.js';
import { wasteSummary } from '../inbox/apply.js';
import { orderSuggestions } from './order.js';
import { formatEuro } from '../core/money.js';

export const LAYERS = ['들어온 것', '장부', '계산', '판단', '사람'];

const since = (iso, today, days) => {
  const t = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10));
  const d = Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  return (t - d) / 86400000 <= days;
};

export function buildFlow(state, today, { checkPass = true } = {}) {
  const s = state;
  const home = s.profile.kind === 'home';
  const ev30 = (s.events || []).filter((e) => since(e.at, today, 30));
  const rcpt = s.ingredients.reduce((n, i) => n + (i.purchases || []).filter((p) => p.source === 'receipt' && since(String(p.date), today, 30)).length, 0);
  const priced = s.ingredients.filter((i) => activePurchases(i).length).length;
  const stockN = Object.keys(s.stock || {}).length;
  const outN = Object.values(s.stock || {}).filter((v) => v.qty === 0).length;
  const ws = wasteSummary(s, today.slice(0, 7));
  const notesOpen = (s.notes || []).filter((n) => !n.done).length;
  const be = breakEven(s);
  const props = priceProposals(s);
  const st = sourceStats(s);
  const rules = home ? [] : applicableRules(s, today);
  const rl = home ? [] : rail(s, today);
  const late = rl.filter((x) => x.late).length;
  const soon = rl.filter((x) => !x.late && x.days <= SOON_DAYS).length;
  const ins = buildInsights(s, today).filter((x) => x.id !== 'trust');
  const bk = home ? [] : basket(s, today);
  const drafts = (s.inbox || []).length;
  const ords = orderSuggestions(s, today);
  const done7 = (s.events || []).filter((e) => since(e.at, today, 7)).length;

  const N = (id, layer, label, value, tone, href, what) => ({ id, layer, label, value, tone, href, what });
  const nodes = [
    N('in-photo', 0, '영수증 사진', `30일 ${rcpt}장`, rcpt ? 'ok' : 'idle', '#intake', '사진으로 읽은 영수증. 품목과 단가가 재료 장부로 들어갑니다.'),
    N('in-say', 0, '말 · 적기', `30일 ${ev30.length}건`, ev30.length ? 'ok' : 'idle', '#home', '[남기기]로 남긴 한마디. 확인(✓)한 것만 장부로 갑니다.'),
    N('in-menu', 0, '메뉴 · 레시피', `${s.menus.length}개`, s.menus.length ? 'ok' : 'idle', '#cost', '메뉴와 재료 양. 대략으로 넣어도 됩니다.'),
    ...(home ? [] : [N('in-rules', 0, '법 · 규칙', `해당 ${rules.length}개`, rules.length ? 'ok' : 'idle', '#admin', '가게 위치와 형태에 맞는 의무. 출처와 확인 상태가 붙어 있습니다.')]),

    N('lg-price', 1, '재료 단가', `${priced}/${s.ingredients.length}개`, s.ingredients.length && priced < s.ingredients.length ? 'warn' : priced ? 'ok' : 'idle', '#cost', '재료별 마지막으로 산 가격. 원가 계산의 바탕입니다.'),
    N('lg-stock', 1, '재고', stockN ? `${stockN}개${outN ? ` · 없음 ${outN}` : ''}` : '기록 없음', outN ? 'warn' : stockN ? 'ok' : 'idle', '#stock', '마지막으로 말한 양.'),
    N('lg-waste', 1, '버린 것', `이번 달 ${ws.count}건`, ws.count ? 'warn' : 'idle', '#stock', '버린 재료와 손실 금액. 금액을 모르는 건 따로 셉니다.'),
    N('lg-notes', 1, '메모 · 인수인계', `남음 ${notesOpen}`, notesOpen ? 'warn' : 'idle', '#stock', '다음 사람이나 내일의 나에게 남긴 말.'),
    ...(home ? [] : [
      N('lg-fixed', 1, '고정비', s.fixedCosts.length ? formatEuro(s.fixedCosts.reduce((a, f) => a + (f.monthlyCents || 0), 0)) : '없음', s.fixedCosts.length ? 'ok' : 'idle', '#cost', '팔든 안 팔든 매달 나가는 돈.'),
      N('lg-tax', 1, '세금 · 가게 정보', s.profile.legalForm ? '설정됨' : '미설정', s.profile.legalForm ? 'ok' : 'warn', '#tax', '사업 형태, 부가세 방식, 직원 여부.'),
    ]),

    N('cx-check', 2, '자체 검산', checkPass ? '통과' : '실패', checkPass ? 'ok' : 'bad', '#verify', '손으로 계산한 정답 사례와 엔진 결과를 비교합니다. 틀리면 원가 숫자를 숨깁니다.'),
    N('cx-cost', 2, '메뉴 원가율', props.length ? `경고선 넘음 ${props.length}` : s.menus.length ? '정상' : '—', props.length ? 'bad' : s.menus.length ? 'ok' : 'idle', '#cost', '원가 ÷ 세금 뺀 판매가.'),
    N('cx-loss', 2, '손실 금액', ws.count ? formatEuro(ws.cents) + (ws.unknown ? ` +${ws.unknown}` : '') : '—', ws.cents > 0 ? 'warn' : 'idle', '#stock', '버린 양 × 마지막 단가.'),
    ...(home ? [] : [
      N('cx-be', 2, '본전', be.status === 'ok' ? `하루 ${be.platesPerDayRounded}그릇` : be.status === 'loss-per-plate' ? '팔수록 손해' : '계산 못 함', be.status === 'ok' ? 'ok' : be.status === 'loss-per-plate' ? 'bad' : 'idle', '#cost', '고정비 ÷ 한 그릇 남는 돈.'),
      N('cx-due', 2, '기한 계산', `45일 ${rl.length}건`, late ? 'bad' : soon ? 'warn' : rl.length ? 'ok' : 'idle', '#tax', '세금 루프와 관청 의무의 날짜. 주말은 월요일로 밉니다.'),
    ]),
    N('cx-trust', 2, '숫자 믿음', st.estimateRatio === null ? '—' : `추정 ${Math.round(st.estimateRatio * 100)}%`, st.estimateRatio !== null && st.estimateRatio > 0.3 ? 'warn' : st.total ? 'ok' : 'idle', '#verify', '추정으로 넣은 숫자의 비율. 30% 이하가 목표입니다.'),

    N('jd-price', 3, '가격 제안', props.length ? `${props.length}건` : '없음', props.length ? 'warn' : 'idle', '#cost', '경고선에 맞추려면 판매가를 얼마로 할지. 결정은 사람이 합니다.'),
    N('jd-stock', 3, home ? '장보기 목록' : '발주 제안', ords.length ? `${ords.length}개` : '없음', ords.some((o) => o.urgency === 'out') ? 'warn' : ords.length ? 'warn' : 'idle', '#stock', '떨어졌거나 곧 떨어질 재료. 평소 사는 양과 쓰는 속도로 제안합니다.'),
    ...(home ? [] : [N('jd-due', 3, '기한 경보', late ? `지남 ${late}` : soon ? `${SOON_DAYS}일 안 ${soon}` : '없음', late ? 'bad' : soon ? 'warn' : 'idle', '#admin', '3주 안으로 들어온 기한.')]),
    N('jd-ai', 3, 'AI 참모', `제안 ${ins.length}`, ins.some((x) => x.tone === 'bad') ? 'bad' : ins.length ? 'warn' : 'idle', '#ai', '엔진 숫자를 모아 읽은 제안. AI는 숫자를 만들지 않습니다.'),

    N('hu-confirm', 4, '확인 대기', `${drafts}건`, drafts ? 'warn' : 'idle', '#home', 'AI가 알아들은 것. ✓를 눌러야 장부에 들어갑니다.'),
    ...(home ? [] : [N('hu-approve', 4, '승인 대기', `${bk.length}건`, bk.some((x) => x.late) ? 'bad' : bk.length ? 'warn' : 'idle', '#today', '돈이나 기한이 걸린 일. 버튼으로만 확정합니다.')]),
    N('hu-done', 4, '처리한 일', `7일 ${done7}건`, done7 ? 'ok' : 'idle', '#stock', '누가·언제·무엇을 했는지 자동 기록.'),
  ];
  const has = new Set(nodes.map((n) => n.id));
  const E = [
    ['in-photo', 'lg-price'], ['in-say', 'lg-price'], ['in-say', 'lg-stock'], ['in-say', 'lg-waste'], ['in-say', 'lg-notes'], ['in-say', 'hu-confirm'],
    ['in-menu', 'cx-cost'], ['in-rules', 'cx-due'],
    ['lg-price', 'cx-cost'], ['lg-price', 'cx-loss'], ['lg-price', 'cx-trust'], ['lg-waste', 'cx-loss'], ['lg-fixed', 'cx-be'], ['lg-tax', 'cx-due'],
    ['cx-check', 'cx-cost'], ['cx-cost', 'cx-be'],
    ['cx-cost', 'jd-price'], ['lg-stock', 'jd-stock'], ['cx-due', 'jd-due'], ['cx-be', 'jd-ai'], ['cx-loss', 'jd-ai'], ['cx-cost', 'jd-ai'], ['cx-trust', 'jd-ai'], ['lg-notes', 'jd-ai'],
    ['jd-price', 'hu-approve'], ['jd-due', 'hu-approve'], ['jd-stock', 'hu-done'], ['lg-price', 'jd-stock'], ['hu-confirm', 'hu-done'], ['hu-approve', 'hu-done'],
  ].filter(([a, b]) => has.has(a) && has.has(b)).map(([from, to]) => ({ from, to }));
  return { nodes, edges: E, layers: LAYERS };
}

// 고른 점의 위(원인)와 아래(결과)로 이어진 길 전체
export function pathOf(flow, id) {
  const up = new Set([id]), down = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const e of flow.edges) {
      if (up.has(e.to) && !up.has(e.from)) { up.add(e.from); grew = true; }
      if (down.has(e.from) && !down.has(e.to)) { down.add(e.to); grew = true; }
    }
  }
  const nodes = new Set([...up, ...down]);
  const edges = new Set(flow.edges.filter((e) => (up.has(e.from) && up.has(e.to)) || (down.has(e.from) && down.has(e.to))).map((e) => `${e.from}>${e.to}`));
  return { nodes, edges, up, down };
}
