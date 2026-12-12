// 가게 시계 (엔진·화면·서버가 함께 쓴다): 가게는 독일에 있다 → Europe/Berlin, 서머타임은 Intl이 처리.
// 기록의 at(UTC ISO)이 '가게의 어느 날'인지는 반드시 이것으로 본다 (UTC 날짜를 자르면 자정 무렵 하루가 어긋난다).
export const SHOP_TZ = 'Europe/Berlin';
let fmt = null;
export function shopClock(d = new Date()) {
  const date = d instanceof Date ? d : new Date(d);
  try {
    fmt = fmt || new Intl.DateTimeFormat('en-CA', { timeZone: SHOP_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
    return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute) };
  } catch {
    const pad = (n) => String(n).padStart(2, '0');
    return { day: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`, hour: date.getHours(), minute: date.getMinutes() };
  }
}
// 기록 시각(ISO) → 가게 날짜. 날짜만 적힌 값(YYYY-MM-DD)은 그대로
export function shopDay(iso) {
  if (typeof iso !== 'string' || !iso) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso.slice(0, 10) : shopClock(d).day;
}
