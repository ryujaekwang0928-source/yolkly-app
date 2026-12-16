import { FEATURE_MODULE, moduleOn } from './modules.js';
// 구독 플랜: Starter(€29/월) · Pro(€59/월), 세전(Netto). 서버와 화면이 같은 규칙을 쓴다 (한 파일).
// 데이터 인질 금지: 어떤 상태에서도 열람·독일어 문서·전체 내보내기·가게 삭제는 막지 않는다.
export const PLAN_STATUSES = ['beta', 'trial', 'active', 'past_due', 'canceled'];
export const PLAN_TIERS = ['starter', 'pro'];
export const PRICE_EUR = { starter: 29, pro: 59 }; // 월, 세전
export const MAX_STAFF = { starter: 5, pro: 20, readonly: 0 };

// Pro에서만 쓰는 것 (Starter 화면에서는 자물쇠 없이 그냥 보이지 않는다)
export const PRO_FEATURES = [
  'ai',         // AI 호출 전부: AI 참모·리뷰 답글 초안·사진→3D·영수증 사진 읽기
  'aiCapture',  // 찍기·말하기 → 다중 의도 (3단계)
  'mailInbox',  // 무클릭 증빙 이메일 수신함 (8단계)
  'baton',      // 오픈 브리핑·마감 피드백 (5단계)
  'prepGuide',  // 날씨·요일 프렙 가이드 (10단계)
  'floorMap',   // 3D 가게 지도·시뮬레이터 (6단계)
  'cover',      // 긴급 대타 찾기 (7단계)
  'bep',        // 월말 손익분기 카운트다운 (9단계)
];
// 해지된 가게(읽기 전용)에서도 늘 되는 것
export const ALWAYS = ['view', 'reports', 'export', 'delete', 'billing'];

const asPlan = (p) => ({
  status: PLAN_STATUSES.includes(p && (p.status ?? p.plan_status)) ? (p.status ?? p.plan_status) : 'beta',
  tier: PLAN_TIERS.includes(p && (p.tier ?? p.plan_tier)) ? (p.tier ?? p.plan_tier) : 'pro',
});

// 유효 등급: 베타·체험 → pro / 결제 중·결제 실패 유예 → 산 등급 / 해지 → 읽기 전용
export function effectiveTier(p) {
  if (typeof p === 'string') return ['starter', 'pro', 'readonly'].includes(p) ? p : 'pro';
  const { status, tier } = asPlan(p);
  if (status === 'beta' || status === 'trial') return 'pro';
  if (status === 'active' || status === 'past_due') return tier;
  return 'readonly';
}
export function canUseFeature(shop, feature) {
  const t = effectiveTier(shop);
  if (ALWAYS.includes(feature)) return true;
  if (t === 'readonly') return false;
  if (t === 'pro') return true;
  return !PRO_FEATURES.includes(feature);
}
export const getMaxStaffLimit = (shop) => MAX_STAFF[effectiveTier(shop)];

// 플랜 비교표 (구독 관리 화면에서만 보여 준다)
export const PLAN_COMPARE = [
  ['시간대별 홈·업종 프리셋, 하루 루틴', true, true],
  ['HACCP 온도 기록 · 독일어 위생 PDF/CSV', true, true],
  ['출퇴근 기록(MiLoG §17) · 근무표 · 휴가·교대', true, true],
  ['독일 관청·세무 규칙과 기한', true, true],
  ['전자 인보이스(XRechnung·ZUGFeRD) 읽기 · 원본 10년 보관', true, true],
  ['세무사 월간 묶음', true, true],
  ['직원', '5명까지', '20명까지'],
  ['찍기·말하기 자동 정리 (AI)', false, true],
  ['증빙 이메일 자동 수신', false, true],
  ['오픈 브리핑·마감 피드백 · 날씨 프렙 가이드', false, true],
  ['3D 가게 지도 · 배치 시뮬레이터', false, true],
  ['긴급 대타 찾기 · 근로시간·미니잡 방어', false, true],
  ['월말 손익분기 카운트다운', false, true],
  ['AI 참모 · 리뷰 답글 초안', false, true],
];

// 화면에서: 웹 모드면 가게 플랜(서버가 /state 에 실어 준 유효 등급)을, 로컬·체험 모드면 전부 보인다
// 베타 1차 집중 모드 (서버 /state meta.betaCoreOnly): 6단계 3D 지도 · 10단계 날씨·프렙 가이드만 화면에서 숨긴다
export const BETA_HIDDEN = new Set(['floorMap', 'prepGuide']);
export const betaHides = (ctx, feature) => Boolean(ctx && ctx.ui && ctx.ui.web && ctx.ui.web.meta && ctx.ui.web.meta.betaCoreOnly === true && BETA_HIDDEN.has(feature));
// 가게가 끈 기능(enabledModules)은 플랜과 상관없이 화면에서 뺀다
export const moduleHides = (ctx, feature) => Boolean(FEATURE_MODULE[feature] && ctx && ctx.state && !moduleOn(ctx.state, FEATURE_MODULE[feature]));
export const canHere = (ctx, feature) => !betaHides(ctx, feature) && !moduleHides(ctx, feature) && (!ctx || !ctx.ui || !ctx.ui.web || canUseFeature((ctx.ui.web.plan && ctx.ui.web.plan.effectiveTier) || 'pro', feature));
