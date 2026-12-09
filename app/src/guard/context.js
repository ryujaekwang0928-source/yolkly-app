// 작업별 맥락 묶음 (설계: 에이전트구조_평가 §2-3)
// 원칙: AI에게는 그 일에 필요한 최소한만 준다. 숫자는 엔진이 만든 것만. 개인정보·직원 정보·돈 기록은 넣지 않는다.
// 각 작업이 쓸 수 있는 칸을 여기서만 정한다 — 프롬프트 함수는 이 묶음만 받는다.
export const CONTEXT_SPEC = {
  reply: { profile: ['shopName', 'ownerName'], max: 1200, note: '리뷰 글(격리) + 가게 이름 + 서명. 매출·직원·원가 없음' },
  caption: { profile: ['shopName', 'city'], max: 500, note: '올릴 거리 제목·종류 + 가게 이름·도시. 원가·직원 없음' },
  interpret: { lists: ['ingredients', 'menus'], max: 300, note: '사람이 남긴 말(격리) + 재료·메뉴 이름(최대 200개)' },
  photo: { lists: ['ingredients'], note: '사진 + 재료 이름' },
  photoPost: { profile: ['shopName', 'city'], max: 200, note: '사진 + 찍은 사람 메모(격리) + 가게 이름·도시. 원가·직원·손님 없음' },
  receipt: { lists: ['ingredients'], note: '영수증 사진 + 재료 이름' },
  brief: { engine: true, note: '엔진이 계산한 가게 사실(advisorModel.facts)만' },
};

const pick = (obj, keys) => Object.fromEntries(keys.map((k) => [k, typeof obj[k] === 'string' ? obj[k].slice(0, 80) : '']));

export function contextFor(task, state, extra = {}) {
  const spec = CONTEXT_SPEC[task];
  if (!spec) throw new Error(`unknown task ${task}`);
  const out = {};
  if (spec.profile) Object.assign(out, pick({ ...state.profile, city: state.profile.city ? state.profile.city[0].toUpperCase() + state.profile.city.slice(1) : '' }, spec.profile));
  if (spec.lists) {
    if (spec.lists.includes('ingredients')) out.ingredients = state.ingredients.map((i) => i.name).filter(Boolean).slice(0, 200);
    if (spec.lists.includes('menus')) out.menus = state.menus.map((m) => m.name).filter(Boolean).slice(0, 100);
  }
  return { ...out, ...extra };
}
