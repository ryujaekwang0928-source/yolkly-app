// iPhone·iPad Safari 에서 아직 '홈 화면에 추가' 안 했을 때만 보이는 한 줄 안내 (웹 푸시는 홈 화면 앱에서만 온다)
// 안드로이드·데스크톱·다른 iOS 브라우저 앱·이미 설치한 홈 화면 앱에서는 보이지 않는다. 닫으면 7일 동안 숨김.
export const IOS_HINT_KEY = 'yk-ios-hint';
export const IOS_HINT_DAYS = 7;

export function isIosSafariBrowser({ ua = '', platform = '', maxTouchPoints = 0, standalone = false, displayStandalone = false } = {}) {
  const ios = /iPhone|iPad|iPod/.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1); // iPadOS 는 Mac 처럼 보인다
  if (!ios) return false;
  if (standalone === true || displayStandalone === true) return false; // 이미 홈 화면 앱
  if (/CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|Instagram|FBAN|FBAV|Line\//.test(ua)) return false; // Safari 가 아닌 앱 안 브라우저
  return /Safari\//.test(ua) && /Version\//.test(ua);
}

export function iosHintHidden(stored, now = Date.now()) {
  const t = Number(stored);
  return Number.isFinite(t) && t > 0 && now - t < IOS_HINT_DAYS * 864e5;
}

// 브라우저에서 바로 판정 (테스트는 위 두 함수로)
export function showIosHint(win = globalThis.window) {
  if (!win || !win.navigator) return false;
  let stored = null;
  try { stored = win.localStorage.getItem(IOS_HINT_KEY); } catch { /* 저장소 못 씀: 그래도 보여 준다 */ }
  if (iosHintHidden(stored)) return false;
  const n = win.navigator;
  const displayStandalone = Boolean(win.matchMedia && win.matchMedia('(display-mode: standalone)').matches);
  return isIosSafariBrowser({ ua: n.userAgent || '', platform: n.platform || '', maxTouchPoints: n.maxTouchPoints || 0, standalone: n.standalone === true, displayStandalone });
}
export function hideIosHint(win = globalThis.window) {
  try { win.localStorage.setItem(IOS_HINT_KEY, String(Date.now())); } catch { /* */ }
}
