// 가게 위치 날씨 — Open-Meteo (독일 기상청 DWD ICON 모델, 무료·키 없음)
// - 하루 2번만 (오전 창 04~13시: 오픈 브리핑 전 · 오후 창 14~23시: 마감 피드백 전, 베를린 시각) 위치마다 한 번씩 가져와 D1에 쌓는다.
// - 한 번에 지난 92일 + 오늘·내일을 받으므로 처음 켠 가게도 과거 날씨 태그가 바로 생긴다.
// - 3초 넘거나 실패하면 조용히 null. 브리핑은 날씨 섹션만 빠지고 그대로 나온다.
// 보내는 것: 가게 도시의 대략 좌표(소수 둘째 자리)뿐. 가게 이름·사람 정보는 보내지 않는다.
import { shopClock } from '../../app/src/core/clock.js';
import { prepGuide } from '../../app/src/advisor/prep_guide.js';
import { loadState } from './store.js';
import { nowIso } from './util.js';

export const WEATHER_TIMEOUT_MS = 3000;
export const LEIPZIG = { lat: 51.3397, lon: 12.3731 };
const API = 'https://api.open-meteo.com/v1/dwd-icon';
// 앱의 도시 목록(rules/places.js) → 대략 좌표
export const CITY_COORDS = {
  stuttgart: [48.78, 9.18], mannheim: [49.49, 8.47], karlsruhe: [49.01, 8.40], freiburg: [47.99, 7.84], heidelberg: [49.40, 8.69],
  muenchen: [48.14, 11.58], nuernberg: [49.45, 11.08], augsburg: [48.37, 10.90], regensburg: [49.01, 12.10], berlin: [52.52, 13.40],
  potsdam: [52.39, 13.06], bremen: [53.08, 8.80], hamburg: [53.55, 9.99], frankfurt: [50.11, 8.68], wiesbaden: [50.08, 8.24],
  rostock: [54.09, 12.10], schwerin: [53.63, 11.41], hannover: [52.37, 9.73], koeln: [50.94, 6.96], duesseldorf: [51.23, 6.78],
  dortmund: [51.51, 7.47], essen: [51.46, 7.01], duisburg: [51.43, 6.76], bochum: [51.48, 7.22], wuppertal: [51.26, 7.15],
  bielefeld: [52.02, 8.53], bonn: [50.74, 7.10], muenster: [51.96, 7.63], moenchengladbach: [51.19, 6.44], mainz: [50.00, 8.27],
  ludwigshafen: [49.48, 8.44], koblenz: [50.36, 7.59], trier: [49.75, 6.64], saarbruecken: [49.24, 6.99], leipzig: [51.34, 12.37],
  dresden: [51.05, 13.74], chemnitz: [50.83, 12.92], zwickau: [50.72, 12.50], magdeburg: [52.12, 11.63], halle: [51.48, 11.97],
  dessau: [51.84, 12.24], kiel: [54.32, 10.14], luebeck: [53.87, 10.69], flensburg: [54.79, 9.44], erfurt: [50.98, 11.03],
  jena: [50.93, 11.59], gera: [50.88, 12.08], weimar: [50.98, 11.33],
};

// 가게 좌표: settings.coords → 도시 → 라이프치히
export function coordsOf(coords, city) {
  if (coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lon)) return { lat: coords.lat, lon: coords.lon };
  const c = CITY_COORDS[city];
  return c ? { lat: c[0], lon: c[1] } : LEIPZIG;
}
export const locKey = ({ lat, lon }) => `${lat.toFixed(2)},${lon.toFixed(2)}`;
export const weatherSlot = (d = new Date()) => { const c = shopClock(d); return { day: c.day, slot: c.hour < 14 ? 'am' : 'pm', hour: c.hour }; };

// Open-Meteo daily 응답 → [{day, tmax, tmin, precip, code}] (모양이 틀리면 [])
export function parseOpenMeteo(j) {
  const d = j && j.daily;
  if (!d || !Array.isArray(d.time)) return [];
  const n = (a, i) => (Array.isArray(a) && typeof a[i] === 'number' && Number.isFinite(a[i]) ? a[i] : null);
  return d.time.map((day, i) => ({ day, tmax: n(d.temperature_2m_max, i), tmin: n(d.temperature_2m_min, i), precip: n(d.precipitation_sum, i), code: n(d.weather_code, i) }))
    .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.day) && x.tmax !== null && x.tmin !== null && x.tmax >= -40 && x.tmax <= 50);
}

// 3초 제한으로 가져오기. 실패·시간 초과·이상한 응답 → null (던지지 않는다)
export async function fetchWeather(loc, fetcher = fetch, timeoutMs = WEATHER_TIMEOUT_MS) {
  const ctl = new AbortController();
  let timer;
  try {
    const url = `${API}?latitude=${loc.lat.toFixed(2)}&longitude=${loc.lon.toFixed(2)}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=Europe%2FBerlin&past_days=92&forecast_days=2`;
    const timeout = new Promise((_, rej) => { timer = setTimeout(() => { ctl.abort(); rej(new Error('timeout')); }, timeoutMs); });
    const res = await Promise.race([fetcher(url, { signal: ctl.signal, headers: { Accept: 'application/json' } }), timeout]);
    if (!res || !res.ok) return null;
    const rows = parseOpenMeteo(await Promise.race([res.json(), timeout]));
    return rows.length ? rows : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// 한 번의 D1 묶음(batch)으로 저장: 날마다 따로 쿼리하면 Worker 한 번에 쓸 수 있는 요청 수를 넘어 중간에 끊긴다
async function saveDays(db, loc, rows, at) {
  const key = locKey(loc);
  const stmts = rows.map((r) => db.prepare('INSERT INTO weather_day (loc, day, tmax, tmin, precip, code, fetched_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(loc, day) DO UPDATE SET tmax=excluded.tmax, tmin=excluded.tmin, precip=excluded.precip, code=excluded.code, fetched_at=excluded.fetched_at')
    .bind(key, r.day, r.tmax, r.tmin, r.precip, r.code, at));
  for (let i = 0; i < stmts.length; i += 100) await db.batch(stmts.slice(i, i + 100));
}

// 이 위치의 이번 창(오전/오후)에 아직 안 가져왔으면 한 번 가져온다. 실패는 창마다 3번까지만 다시 해 본다.
export async function ensureWeather(env, loc, { now = new Date(), fetcher = env.WEATHER_FETCH || fetch } = {}) {
  const db = env.DB;
  const { day, slot } = weatherSlot(now);
  const key = locKey(loc);
  const id = `${day}|${slot}`;
  const row = await db.prepare('SELECT ok, tries FROM weather_fetch WHERE loc = ? AND slot = ?').bind(key, id).first();
  if (row && (row.ok === 1 || row.tries >= 3)) return { fetched: false, ok: row.ok === 1 };
  const at = nowIso(now.getTime());
  const rows = await fetchWeather(loc, fetcher);
  let saved = false;
  if (rows) { try { await saveDays(db, loc, rows, at); saved = true; } catch { saved = false; } }
  await db.prepare('INSERT INTO weather_fetch (loc, slot, at, ok, tries) VALUES (?, ?, ?, ?, 1) ON CONFLICT(loc, slot) DO UPDATE SET at=excluded.at, ok=excluded.ok, tries=weather_fetch.tries + 1')
    .bind(key, id, at, saved ? 1 : 0).run();
  return { fetched: true, ok: saved };
}

// 10분 cron: 살아 있는 가게들의 위치를 모아, 창마다 위치당 한 번만
export async function weatherCron(env, now = new Date()) {
  const { results } = await env.DB.prepare("SELECT json_extract(st.state, '$.settings.coords') AS coords, json_extract(st.state, '$.profile.city') AS city, json_extract(st.state, '$.profile.kind') AS kind FROM shop_state st JOIN shops s ON s.id = st.shop_id WHERE s.deleted_at IS NULL").all();
  const locs = new Map();
  for (const r of results || []) {
    if (r.kind === 'home') continue;
    let c = null;
    try { c = r.coords ? JSON.parse(r.coords) : null; } catch { c = null; }
    const loc = coordsOf(c, r.city);
    locs.set(locKey(loc), loc);
  }
  let n = 0;
  for (const loc of [...locs.values()].slice(0, 30)) { const r = await ensureWeather(env, loc, { now }); if (r.fetched) n += 1; }
  return n;
}

export async function weatherDays(db, loc, from) {
  const { results } = await db.prepare('SELECT day, tmax, tmin, precip, code FROM weather_day WHERE loc = ? AND day >= ? ORDER BY day').bind(locKey(loc), from).all();
  return Object.fromEntries((results || []).map((r) => [r.day, { tmax: r.tmax, tmin: r.tmin, precip: r.precip, code: r.code }]));
}

// 브리핑용: 사장/직원에 맞춘 가이드. 날씨가 없으면 { ok:false } — 화면은 날씨 섹션만 생략
export async function weatherBrief(env, shopId, role, now = new Date()) {
  try {
    const { state } = await loadState(env.DB, shopId);
    if (state.profile.kind === 'home') return { ok: false };
    const loc = coordsOf(state.settings.coords, state.profile.city);
    const today = shopClock(now).day;
    let days = await weatherDays(env.DB, loc, '2000-01-01');
    if (!days[today]) { await ensureWeather(env, loc, { now }); days = await weatherDays(env.DB, loc, '2000-01-01'); }
    const guide = prepGuide(state, days, today, { audience: role === 'owner' ? 'owner' : 'staff' });
    return guide ? { ok: true, day: today, source: 'Open-Meteo · DWD ICON', guide } : { ok: false };
  } catch {
    return { ok: false };
  }
}
