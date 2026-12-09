// 나라 → 주 → 도시. 가입할 때 한 번만 묻고, 이후에는 규칙을 고르는 데만 쓴다.

export const COUNTRIES = {
  DE: { name: '독일', active: true },
  GB: { name: '영국', active: false },
  IE: { name: '아일랜드', active: false },
};

export const DE_STATES = {
  BW: '바덴뷔르템베르크', BY: '바이에른', BE: '베를린', BB: '브란덴부르크', HB: '브레멘', HH: '함부르크',
  HE: '헤센', MV: '메클렌부르크포어포메른', NI: '니더작센', NW: '노르트라인베스트팔렌', RP: '라인란트팔츠',
  SL: '자를란트', SN: '작센', ST: '작센안할트', SH: '슐레스비히홀슈타인', TH: '튀링겐',
};

// 도시 목록과 영업세율(Hebesatz). 출처: DIHK 영업세율 조사 2026 (2026-07-01 기준, 인구 2만 이상 도시).
// 여기 없는 도시는 '그 밖의 도시'를 고르면 주 공통 규칙까지 보여준다.
export const HEBESATZ_SOURCE = {
  title: 'DIHK — 영업세율 조사 2026 (2026-07-01 기준)',
  url: 'https://www.dihk.de/de/serviceportal/fuer-gewerbetreibende-unternehmer/hebesaetze-187116',
  asOf: '2026-07-01',
  official: true,
};

// [이름, 영업세율 %]
export const CITY_DATA = {
  'DE-BW': { stuttgart: ['슈투트가르트', 430], mannheim: ['만하임', 430], karlsruhe: ['카를스루에', 450], freiburg: ['프라이부르크', 430], heidelberg: ['하이델베르크', 400] },
  'DE-BY': { muenchen: ['뮌헨', 490], nuernberg: ['뉘른베르크', 467], augsburg: ['아우크스부르크', 470], regensburg: ['레겐스부르크', 425] },
  'DE-BE': { berlin: ['베를린', 410] },
  'DE-BB': { potsdam: ['포츠담', 455] },
  'DE-HB': { bremen: ['브레멘', 460] },
  'DE-HH': { hamburg: ['함부르크', 470] },
  'DE-HE': { frankfurt: ['프랑크푸르트', 460], wiesbaden: ['비스바덴', 460] },
  'DE-MV': { rostock: ['로스토크', 465], schwerin: ['슈베린', 458] },
  'DE-NI': { hannover: ['하노버', 480] },
  'DE-NW': {
    koeln: ['쾰른', 475], duesseldorf: ['뒤셀도르프', 440], dortmund: ['도르트문트', 485], essen: ['에센', 479], duisburg: ['뒤스부르크', 495],
    bochum: ['보훔', 495], wuppertal: ['부퍼탈', 490], bielefeld: ['빌레펠트', 480], bonn: ['본', 537], muenster: ['뮌스터', 460], moenchengladbach: ['묀헨글라트바흐', 490],
  },
  'DE-RP': { mainz: ['마인츠', 415], ludwigshafen: ['루트비히스하펜', 460], koblenz: ['코블렌츠', 425], trier: ['트리어', 420] },
  'DE-SL': { saarbruecken: ['자르브뤼켄', 490] },
  'DE-SN': { leipzig: ['라이프치히', 460], dresden: ['드레스덴', 450], chemnitz: ['켐니츠', 450], zwickau: ['츠비카우', 450] },
  'DE-ST': { magdeburg: ['마그데부르크', 450], halle: ['할레', 470], dessau: ['데사우로슬라우', 450] },
  'DE-SH': { kiel: ['킬', 450], luebeck: ['뤼베크', 450], flensburg: ['플렌스부르크', 410] },
  'DE-TH': { erfurt: ['에르푸르트', 470], jena: ['예나', 450], gera: ['게라', 464], weimar: ['바이마르', 430] },
};

// 예전 모양 유지: { 'DE-SN': { leipzig: '라이프치히' } }
export const CITIES = Object.fromEntries(Object.entries(CITY_DATA).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([c, [n]]) => [c, n]))]));

export function hebesatz(p) {
  const row = p && p.state && p.city && (CITY_DATA[`DE-${p.state}`] || {})[p.city];
  return row ? { rate: row[1], source: HEBESATZ_SOURCE } : null;
}

// 도시가 하나뿐인 주(베를린·함부르크·브레멘)는 도시를 자동으로 고른다
export function onlyCity(state) {
  const list = CITY_DATA[`DE-${state}`];
  const keys = list ? Object.keys(list) : [];
  return keys.length === 1 && ['BE', 'HH', 'HB'].includes(state) ? keys[0] : null;
}

// 관청 연락처까지 확인한 도시 (예약 작업이 분기마다 갱신)
export const COVERED = new Set(['DE-SN-leipzig']);

export function placeKey(p) {
  if (!p || !p.country) return '';
  const parts = [p.country];
  if (p.state) parts.push(p.state);
  if (p.state && p.city) parts.push(p.city);
  return parts.join('-');
}

export function placeName(p) {
  if (!p || !p.country) return '';
  const out = [COUNTRIES[p.country] ? COUNTRIES[p.country].name : p.country];
  if (p.state && p.country === 'DE') out.push(DE_STATES[p.state] || p.state);
  const cities = CITIES[`${p.country}-${p.state}`];
  const cn = p.city ? (cities && cities[p.city] ? cities[p.city] : p.city) : '';
  if (cn && cn !== out[out.length - 1]) out.push(cn);
  return out.join(' · ');
}

// 이 지역에 규칙이 얼마나 준비됐는지
//   full  = 주 규칙 + 도시 세율 + 관청 연락처
//   city  = 주 규칙 + 도시 세율
//   state = 주 규칙(음식점 신고·허가, 공휴일)까지
//   federal = 나라를 골랐지만 주를 안 고름
export function coverage(p) {
  const key = placeKey(p);
  if (!key) return 'none';
  if (COVERED.has(key)) return 'full';
  if (p.country === 'DE' && p.state) return hebesatz(p) ? 'city' : 'state';
  return 'federal';
}
