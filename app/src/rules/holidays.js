// 주별 법정 공휴일. 세금 기한이 토·일·공휴일에 걸리면 다음 평일로 미룬다 (§ 108 Abs. 3 AO).
// 일부 지역만 쉬는 날(작센·튀링겐 일부의 Fronleichnam, 바이에른 일부의 Mariä Himmelfahrt)은
// 어느 동네인지 모르면 넣지 않는다. 대신 partial 로 알려 준다. 도시 전체가 쉬는 날(아우크스부르크)은 넣는다.

const S = (title, url, official = true) => ({ title, url, official });

export const HOLIDAY_SOURCES = [
  S('법령 — § 108 Abs. 3 AO (기한이 토·일·공휴일이면 다음 평일)', 'https://www.gesetze-im-internet.de/ao_1977/__108.html'),
  S('함부르크시 — 주별 법정 공휴일 표 (2018)', 'https://www.hamburg.de/resource/blob/134374/7a4a9de67fd46caec0947c11bf23316d/bsb-feiertage-data.pdf'),
  S('베를린 내무부 — 베를린 공휴일 (Frauentag 포함)', 'https://www.berlin.de/sen/inneres/buerger-und-staat/verfassungs-und-verwaltungsrecht/artikel.1435639.php'),
  S('메클렌부르크포어포메른 법령공보 2022 Nr. 31 — Frauentag 추가', 'https://www.dokumentation.landtag-mv.de/parldok/dokument/53736/gesetz_und_verordnungsblatt_2022_31.pdf'),
  S('튀링겐 주의회 — Weltkindertag 공휴일 법 (Drs. 6/6163)', 'https://parldok.thueringer-landtag.de/ParlDok/dokument/68329/drittes_gesetz_zur_aenderung_des_thueringer_feier_und_gedenktagsgesetzes_einfuehrung_des_weltkindertages_als_gesetzlichen_feiertag.pdf'),
  S('바덴뷔르템베르크 내무부 — 공휴일', 'https://im.baden-wuerttemberg.de/de/service/feiertage'),
];

const ALL = ['BW', 'BY', 'BE', 'BB', 'HB', 'HH', 'HE', 'MV', 'NI', 'NW', 'RP', 'SL', 'SN', 'ST', 'SH', 'TH'];

// easter: 부활절 기준 일수, md: 고정 날짜, bbt: 참회 기도일(11월 23일 전 수요일)
export const HOLIDAYS = [
  { id: 'neujahr', name: '새해', md: '01-01', states: ALL },
  { id: 'dreikoenige', name: '주현절', md: '01-06', states: ['BW', 'BY', 'ST'] },
  { id: 'frauentag', name: '여성의 날', md: '03-08', states: ['BE', 'MV'] },
  { id: 'karfreitag', name: '성금요일', easter: -2, states: ALL },
  { id: 'ostermontag', name: '부활절 월요일', easter: 1, states: ALL },
  { id: 'maifeiertag', name: '노동절', md: '05-01', states: ALL },
  { id: 'himmelfahrt', name: '예수 승천일', easter: 39, states: ALL },
  { id: 'pfingstmontag', name: '성령 강림 월요일', easter: 50, states: ALL },
  { id: 'fronleichnam', name: '성체 축일', easter: 60, states: ['BW', 'BY', 'HE', 'NW', 'RP', 'SL'], partial: ['SN', 'TH'] },
  { id: 'friedensfest', name: '아우크스부르크 평화 축제', md: '08-08', cities: ['DE-BY-augsburg'] },
  { id: 'mariae', name: '성모 승천일', md: '08-15', states: ['SL'], partial: ['BY'] },
  { id: 'kindertag', name: '세계 어린이날', md: '09-20', states: ['TH'] },
  { id: 'einheit', name: '독일 통일의 날', md: '10-03', states: ALL },
  { id: 'reformation', name: '종교개혁일', md: '10-31', states: ['BB', 'HB', 'HH', 'MV', 'NI', 'SH', 'SN', 'ST', 'TH'] },
  { id: 'allerheiligen', name: '모든 성인의 날', md: '11-01', states: ['BW', 'BY', 'NW', 'RP', 'SL'] },
  { id: 'busstag', name: '참회 기도일', bbt: true, states: ['SN'] },
  { id: 'weihnacht1', name: '성탄절', md: '12-25', states: ALL },
  { id: 'weihnacht2', name: '성탄절 둘째 날', md: '12-26', states: ALL },
];

const pad = (n) => String(n).padStart(2, '0');

// 그레고리력 부활절 (Meeus/Jones/Butcher)
export function easterSunday(y) {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { y, m: month, d: day };
}

function dateOf(h, y) {
  if (h.md) return `${y}-${h.md}`;
  if (h.bbt) {
    // 11월 23일 바로 전 수요일 (16~22일)
    for (let d = 22; d >= 16; d -= 1) if (new Date(Date.UTC(y, 10, d)).getUTCDay() === 3) return `${y}-11-${pad(d)}`;
  }
  const e = easterSunday(y);
  const t = new Date(Date.UTC(y, e.m - 1, e.d) + h.easter * 864e5);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

// 그해 이 지역의 공휴일 목록: [{date, id, name}]
export function holidaysFor(y, state, city) {
  if (!state) return [];
  const cityKey = city ? `DE-${state}-${city}` : '';
  return HOLIDAYS.filter((h) => (h.states || []).includes(state) || (cityKey && (h.cities || []).includes(cityKey)))
    .map((h) => ({ date: dateOf(h, y), id: h.id, name: h.name }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

// 일부 동네만 쉬는 날 (안내용)
export function partialHolidays(y, state) {
  if (!state) return [];
  return HOLIDAYS.filter((h) => (h.partial || []).includes(state)).map((h) => ({ date: dateOf(h, y), id: h.id, name: h.name }));
}

export function isHoliday(isoDate, state, city) {
  const y = Number(isoDate.slice(0, 4));
  return holidaysFor(y, state, city).some((h) => h.date === isoDate);
}

// 토·일·공휴일이면 다음 평일. { y, m, d, shifted, holiday }
export function shiftDeadline(y, m, d, state, city) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  let shifted = false;
  let holiday = null;
  for (let i = 0; i < 10; i += 1) {
    const iso = `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
    const w = dt.getUTCDay();
    const hol = state ? holidaysFor(dt.getUTCFullYear(), state, city).find((h) => h.date === iso) : null;
    if (w !== 0 && w !== 6 && !hol) break;
    if (hol && !holiday) holiday = hol.name;
    shifted = true;
    dt.setUTCDate(dt.getUTCDate() + 1);
  }
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), shifted, holiday };
}

// 앞으로 within일 안의 공휴일 (지금 탭 알림용). today: YYYY-MM-DD
// 독일어 이름 (직원 화면·독일어 화면용)
export const HOLIDAY_DE = { neujahr: 'Neujahr', dreikoenige: 'Heilige Drei Könige', frauentag: 'Frauentag', karfreitag: 'Karfreitag', ostermontag: 'Ostermontag', maifeiertag: 'Tag der Arbeit', himmelfahrt: 'Christi Himmelfahrt', pfingstmontag: 'Pfingstmontag', fronleichnam: 'Fronleichnam', friedensfest: 'Augsburger Friedensfest', mariae: 'Mariä Himmelfahrt', kindertag: 'Weltkindertag', einheit: 'Tag der Deutschen Einheit', reformation: 'Reformationstag', allerheiligen: 'Allerheiligen', busstag: 'Buß- und Bettag', weihnacht1: '1. Weihnachtstag', weihnacht2: '2. Weihnachtstag' };

export function upcomingHolidays(today, state, city, within = 14) {
  if (!state) return [];
  const y = Number(today.slice(0, 4));
  const end = new Date(Date.UTC(y, Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10))) + within * 864e5).toISOString().slice(0, 10);
  return [...holidaysFor(y, state, city), ...holidaysFor(y + 1, state, city)].filter((h) => h.date >= today && h.date <= end);
}
