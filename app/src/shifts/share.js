// 긴급 대타 WhatsApp 공유 문구 (DSGVO): 가게 이름 · 날짜 · 근무 시간 · 응답 링크만.
// 누가 빠졌는지, 왜 빠졌는지(병가 등)는 받지도 넣지도 않는다 — 이 함수는 그 값을 인자로 받지 않는다.
const addDay = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const DOW_KO = ['일', '월', '화', '수', '목', '금', '토'];
const DOW_DE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const clean = (t, max) => String(t || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
const HM = /^\d{2}:\d{2}$/;

function when(day, today, lang) {
  const dw = new Date(`${day}T12:00:00Z`).getUTCDay();
  if (lang === 'de') return day === today ? 'heute' : day === addDay(today, 1) ? 'morgen' : `am ${DOW_DE[dw]}, ${day.slice(8)}.${day.slice(5, 7)}.`;
  return day === today ? '오늘' : day === addDay(today, 1) ? '내일' : `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일(${DOW_KO[dw]})`;
}

export function coverShareText({ shopName, day, start, end, today, url, lang = 'ko' }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '') || !HM.test(start || '') || !HM.test(end || '')) throw new Error('cover-share');
  const link = /^https:\/\/[^\s]+$/.test(url || '') ? url : '';
  const shop = clean(shopName, 40);
  const head = shop ? `[${shop}] ` : '';
  return lang === 'de'
    ? `${head}Kann ${when(day, today, 'de')} jemand von ${start}–${end} Uhr einspringen? Kurze Rückmeldung per Klick: ${link}`.trim()
    : `${head}${when(day, today, 'ko')} ${start}~${end} 긴급 대타 가능하신 분 계신가요? 아래 링크에서 1초 만에 응답해 주세요: ${link}`.trim();
}

export const waShareUrl = (text) => `https://wa.me/?text=${encodeURIComponent(text)}`;

// 앱 안 그 대타 요청으로 바로 가는 링크 (요청 id 만, 사람·사유 없음)
export const coverLink = (origin, requestId) => `${String(origin || '').replace(/\/$/, '')}/?cv=${encodeURIComponent(requestId)}#now`;
