// 화면 언어: 사장 화면은 한국어, 직원 화면과 첫 화면은 한국어/독일어.
// 고르면 이 기기에 남고, 처음엔 휴대폰 언어를 따른다 (독일어 폰이면 독일어).
export let LANG = 'ko';
export function initLang() {
  let v = '';
  try { v = localStorage.getItem('yolkly-lang') || ''; } catch { /* 저장소 없음 */ }
  LANG = v === 'de' || v === 'ko' ? v : (typeof navigator !== 'undefined' && /^de\b/i.test(navigator.language || '') ? 'de' : 'ko');
  if (typeof document !== 'undefined') document.documentElement.lang = LANG;
  return LANG;
}
export function setLang(v) {
  LANG = v === 'de' ? 'de' : 'ko';
  try { localStorage.setItem('yolkly-lang', LANG); } catch { /* */ }
  if (typeof document !== 'undefined') document.documentElement.lang = LANG;
}
// T('한국어', 'Deutsch') — 지금 언어의 문장
export const T = (ko, de) => (LANG === 'de' ? de : ko);
export const langSwitch = () => `<div class="lang-sw" role="group" aria-label="언어 · Sprache"><button type="button" data-act="lang" data-v="ko" aria-pressed="${LANG === 'ko'}">한국어</button><button type="button" data-act="lang" data-v="de" aria-pressed="${LANG === 'de'}">Deutsch</button></div>`;
