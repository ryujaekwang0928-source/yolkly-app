// 웹앱 첫 화면: Yolkly가 무엇인지 3초 안에 → 이메일로 들어가기 → (가게가 없으면) 가게 만들기
// 시안 A '노른자 아침' (2026-12-09 채택): 따뜻한 크림색, 로고·이름·한 줄 약속, 실제로 하는 일 세 가지, 폼은 한 칸.
import { FOCUS, FOCUS_INFO } from '../../core/modules.js';
import { esc } from '../dom.js';
import { T, langSwitch } from '../i18n.js';
import { CITY_DATA } from '../../rules/places.js';

// ── 사장 셀프 온보딩 (60초 · 3탭): ① 업종 → ② 가게 조건 → ③ 완성된 홈 + 환영 카드 ──
export const OB_KINDS = [
  { id: 'cafe', ic: '☕', ko: '카페·베이커리', de: 'Café · Bäckerei', hours: [7, 18] },
  { id: 'restaurant', ic: '🍽️', ko: '일반 음식점', de: 'Restaurant', hours: [11, 22] },
  { id: 'takeaway', ic: '🥡', ko: '배달·포장 전문', de: 'Lieferung · Abholung', hours: [11, 23] },
];
const hourOpts = (from, to, sel) => Array.from({ length: to - from + 1 }, (_, i) => from + i).map((h) => `<option value="${h}"${h === sel ? ' selected' : ''}>${String(h % 24).padStart(2, '0')}:00${h >= 24 ? ' (+1)' : ''}</option>`).join('');
const cityOpts = (sel) => Object.entries(CITY_DATA).flatMap(([st, cities]) => Object.entries(cities).map(([id, [name]]) => `<option value="${st}|${id}"${id === sel ? ' selected' : ''}>${esc(name)}</option>`)).join('');
const obSwitch = (key, label, sub, on) => `<label class="sw-row"><span class="sw-txt"><b>${label}</b><span class="fc-s">${sub}</span></span><span class="sw"><input type="checkbox" role="switch" data-act="ob-toggle" data-k="${key}"${on ? ' checked' : ''} aria-label="${label}"><span></span></span></label>`;
// ── 직원 첫 입장 (10초 · 1화면): 언어 + 약속 한 줄 + 시작 ──
export const STAFF_PROMISE = '이 앱의 기록은 절대 직원 평가나 점수에 쓰이지 않습니다.';
const STAFF_PROMISE_DE = 'Die Einträge in dieser App werden nie zur Bewertung oder Benotung von Mitarbeitenden verwendet.';
export function staffOnboardView(lang, shopName = '') {
  const b = (v, label) => `<button type="button" class="btn${lang === v ? ' primary' : ''}" data-act="lang" data-v="${v}" aria-pressed="${lang === v}">${label}</button>`;
  return shell(`<section class="au-card ob st-ob"><p class="au-k">${esc(shopName)}</p><h1 class="au-h">${T('환영해요', 'Willkommen')}</h1>
    <div class="ob-langs" role="group" aria-label="Sprache · 언어">${b('ko', '한국어')}${b('de', 'Deutsch')}</div>
    <p class="promise"><b>${lang === 'de' ? STAFF_PROMISE_DE : STAFF_PROMISE}</b></p>
    <button type="button" class="btn primary wide" data-act="staff-ob-go">${T('시작하기', 'Los geht’s')}</button></section>`);
}

export function onboardView(a) {
  const ob = a.ob || {};
  const dots = (n) => `<p class="ob-dots" aria-label="${n}/3">${[1, 2, 3].map((i) => `<span class="${i <= n ? 'on' : ''}"></span>`).join('')}</p>`;
  if (a.step === 'ob1') {
    return `<section class="au-card ob">${dots(1)}<p class="au-k">${T('처음 한 번만 · 1분', 'Nur einmal · 1 Minute')}</p><h1 class="au-h">${T('어떤 가게인가요?', 'Was für ein Betrieb?')}</h1>
      <div class="ob-kinds">${OB_KINDS.map((k) => `<button type="button" class="ob-kind${ob.kind === k.id ? ' on' : ''}" data-act="ob-kind" data-k="${k.id}"><span class="ob-ic" aria-hidden="true">${k.ic}</span><b>${T(k.ko, k.de)}</b></button>`).join('')}</div>
      <p class="au-p small">${T('고르면 시간대별 할 일·기본 가게 배치가 바로 채워져요. 나중에 바꿀 수 있어요.', 'Danach sind Tagesablauf und Grundriss sofort da. Später änderbar.')}</p>${err(a)}</section>`;
  }
  const k = OB_KINDS.find((x) => x.id === ob.kind) || OB_KINDS[1];
  return `<section class="au-card ob">${dots(2)}<button type="button" class="link-btn" data-act="ob-back">‹ ${T(k.ko, k.de)}</button><h1 class="au-h">${T('가게 조건', 'Dein Betrieb')}</h1>
    <label class="field"><span>${T('가게 이름', 'Name des Ladens')}</span><input class="in" id="ob-name" maxlength="60" autocomplete="organization" value="${esc(ob.name || '')}" placeholder="${T('예: 서울 식당', 'z. B. Seoul Imbiss')}"></label>
    ${a.shopId ? '' : `<label class="field"><span>${T('내 이름', 'Dein Name')}</span><input class="in" id="ob-me" maxlength="30" autocomplete="name" value="${esc(ob.me || '')}"></label>`}
    <div class="field"><span>${T('영업시간', 'Öffnungszeiten')}</span><div class="ob-hours"><select class="in" id="ob-open" aria-label="${T('여는 시간', 'Öffnet')}">${hourOpts(5, 14, ob.open ?? k.hours[0])}</select><span aria-hidden="true">~</span><select class="in" id="ob-close" aria-label="${T('닫는 시간', 'Schließt')}">${hourOpts(14, 27, ob.close ?? k.hours[1])}</select></div></div>
    <label class="field"><span>${T('도시', 'Stadt')}</span><select class="in" id="ob-city">${cityOpts(ob.city || 'leipzig')}</select></label>
    <div class="ob-sw">
      ${obSwitch('alcohol', T('주류 판매', 'Alkoholausschank'), T('맥주·와인·소주를 팔아요', 'Bier, Wein …'), ob.alcohol === true)}
      ${obSwitch('takeaway', T('포장·배달', 'Abholung · Lieferung'), T('포장 용기·배달 앱', 'Verpackung, Liefer-Apps'), ob.takeaway ?? (k.id === 'takeaway'))}
      ${obSwitch('pos', T('POS(전자 계산대) 사용', 'Kassensystem'), T('계산대·계산 앱', 'Kasse oder Kassen-App'), ob.pos === true)}
      ${obSwitch('staff', T('직원 있음', 'Mitarbeitende'), T('알바·미니잡 포함', 'auch Minijob'), ob.staff === true)}
    </div>
    <p class="au-p small">${T('네 가지로 독일 관청·세무 의무 중 우리 가게에 해당하는 것만 골라요.', 'Damit filtern wir die Pflichten, die für dich gelten.')}</p>
    <div class="field"><span>${T('가장 먼저 편해지고 싶은 것 (선택)', 'Was soll zuerst leichter werden? (optional)')}</span><div class="ob-focus" role="group">${FOCUS.map((f) => `<button type="button" class="chip${ob.focus === f ? ' on' : ''}" data-act="ob-focus" data-k="${f}" aria-pressed="${ob.focus === f}">${T(FOCUS_INFO[f].ko, FOCUS_INFO[f].de)}</button>`).join('')}</div><span class="fc-s">${T('기능은 모두 켜져요. 첫 주 안내 순서만 바뀌어요.', 'Alles bleibt an – nur die Reihenfolge der Tipps ändert sich.')}</span></div>
    <button type="button" class="btn primary wide" data-act="ob-finish">${T('시작', 'Los')}</button>${err(a)}</section>`;
}


export const LOGO = (size = 72) => `<svg class="y-logo" viewBox="0 0 512 512" width="${size}" height="${size}" aria-hidden="true"><rect width="512" height="512" rx="112" fill="#111827"/><path d="M256 92c96 0 172 62 172 158 0 104-78 170-172 170S84 354 84 250c0-96 76-158 172-158z" fill="#F9FAFB"/><circle cx="256" cy="262" r="86" fill="#F5B301"/><circle cx="228" cy="236" r="18" fill="#FFE08A"/></svg>`;

const legal = () => `<p class="au-legal"><a href="/datenschutz">${T('개인정보 처리방침', 'Datenschutz')}</a> · <a href="/impressum">Impressum</a></p>`;
const shell = (inner, { hero = false } = {}) => `<main class="auth au-yolk${hero ? ' au-hero' : ''}"><div class="au-top">${hero ? '' : `<span class="au-mark">${LOGO(28)}<b>Yolkly</b></span>`}${langSwitch()}</div>${inner}${legal()}</main>`;
const err = (a) => (a.err ? `<p class="au-err" role="alert">${esc(a.err)}</p>` : '');

export function authView(ui) {
  const a = ui.auth || { step: 'email' };
  if (a.step === 'sent') {
    return shell(`<section class="au-card"><p class="au-k">${T('메일을 보냈어요', 'E-Mail ist unterwegs')}</p><h1 class="au-h">${T(`${esc(a.email)} 받은편지함을 열어 주세요`, `Öffne dein Postfach: ${esc(a.email)}`)}</h1>
      <p class="au-p">${T('메일의 링크를 누르면 바로 들어와요. 15분 동안 한 번만 쓸 수 있어요. 스팸함도 확인해 주세요.', 'Tippe auf den Link in der E-Mail – er gilt 15 Minuten und nur einmal. Schau auch im Spam-Ordner nach.')}</p>
      ${a.devLink ? `<p class="au-p small">${T('개발 모드 링크', 'Entwickler-Link')}: <a href="${esc(a.devLink)}">${T('바로 들어가기', 'direkt öffnen')}</a></p>` : ''}
      <button class="btn ghost" data-act="auth-back">${T('다른 주소로', 'Andere Adresse')}</button></section>`);
  }
  if (a.step === 'ob1' || a.step === 'ob2') return shell(onboardView(a));
  if (a.step === 'shop') {
    return shell(`<section class="au-card"><p class="au-k">${T('처음 한 번만', 'Nur beim ersten Mal')}</p><h1 class="au-h">${T('가게 이름을 알려 주세요', 'Wie heißt dein Laden?')}</h1>
      <label class="field"><span>${T('가게 이름', 'Name des Ladens')}</span><input class="in" id="auth-shop" maxlength="60" autocomplete="organization" placeholder="${T('예: 서울 식당', 'z. B. Seoul Imbiss')}"></label>
      <label class="field"><span>${T('내 이름', 'Dein Name')}</span><input class="in" id="auth-name" maxlength="30" autocomplete="name" value="${esc(a.name || '')}"></label>
      <button class="btn primary wide" data-act="auth-shop">${T('가게 만들기', 'Laden anlegen')}</button>
      <p class="au-p small">${T('직원은 들어온 뒤 가게 → 권한 위임에서 이메일로 초대해요.', 'Mitarbeitende lädst du danach per E-Mail ein.')}</p>${err(a)}</section>`);
  }
  if (a.step === 'busy') return shell(`<section class="au-card au-busy"><span class="au-spin" aria-hidden="true"></span><h1 class="au-h">${esc(a.text || T('들어가는 중…', 'Wird geöffnet …'))}</h1></section>`);
  const dev = a.needDev || /[?&]dev\b/.test(location.search) || hasDevKey();
  const form = `<form class="au-form" onsubmit="return false">
      <label class="field"><span>${T('이메일', 'E-Mail')}</span><input class="in" id="auth-email" type="email" inputmode="email" autocomplete="email" placeholder="name@beispiel.de" value="${esc(a.email || '')}"></label>
      ${dev ? `<label class="field"><span>${T('개발 키', 'Entwickler-Schlüssel')} <span class="muted small">(${T('테스트 기간에만', 'nur im Test')})</span></span><input class="in" id="auth-devkey" type="password" autocomplete="off" placeholder="${hasDevKey() ? T('이 기기에 저장됨', 'auf diesem Gerät gespeichert') : ''}"></label>` : ''}
      <button class="btn primary wide" data-act="auth-send">${T('링크 받기', 'Link senden')}</button>
      <p class="au-p small center">${T('비밀번호 없이, 메일로 온 링크를 누르면 들어와요', 'Ohne Passwort – du bekommst einen Link per E-Mail')}</p>${err(a)}</form>`;
  if (a.invite) {
    // 직원 초대: 누가, 어느 가게에서 불렀는지 먼저. 직원에게 약속하는 것(평가에 안 씀)을 첫 화면에.
    const shop = a.inviteShop ? esc(a.inviteShop) : '';
    return shell(`<section class="au-brand">${LOGO(56)}<p class="au-k">${T('초대받았어요', 'Du bist eingeladen')}</p>
      <h1 class="au-h">${shop ? T(`${shop}에서 함께 써요`, `${shop} lädt dich ein`) : T('가게에서 함께 써요', 'Dein Team lädt dich ein')}</h1>
      <p class="au-p">${T('내 근무표, 근무 바꾸기, 휴가 신청을 내 폰에서. 이 기록은 평가에 쓰지 않아요.', 'Dein Schichtplan, Schichten tauschen, Urlaub beantragen – auf deinem Handy. Diese Einträge dienen nicht deiner Bewertung.')}</p></section>
      ${form.replace(T('링크 받기', 'Link senden'), T('초대 메일로 로그인', 'Mit Einladung anmelden'))}`, { hero: true });
  }
  return shell(`<section class="au-brand">${LOGO(72)}<p class="au-name">Yolkly</p>
      <h1 class="au-h">${T('작은 가게의 하루를, 한 화면에', 'Der Tag deines Ladens – auf einen Blick')}</h1>
      <p class="au-sub">${T('Der Tag deines Ladens – auf einen Blick', '작은 가게의 하루를, 한 화면에')}</p></section>
    <ul class="au-does">
      <li><b>${T('원가가 오르면 먼저 알려요', 'Steigen die Einkaufspreise, weißt du es zuerst')}</b><span>${T('영수증 사진 한 장이면 메뉴별로', 'Ein Foto vom Beleg genügt – pro Gericht')}</span></li>
      <li><b>${T('근무표·교대는 직원 폰에서', 'Schichtplan und Tausch auf dem Handy des Teams')}</b><span>${T('돈 숫자는 직원 폰에 가지 않아요', 'Preise und Umsätze sieht das Team nicht')}</span></li>
      <li><b>${T('세금·관청 기한을 독일 기준으로', 'Steuer- und Behördenfristen nach deutschem Recht')}</b><span>${T('주·도시까지 맞춰서', 'passend zu Bundesland und Stadt')}</span></li>
    </ul>${form}`, { hero: true });
}

function hasDevKey() { try { return Boolean(localStorage.getItem('gage-devkey')); } catch { return false; } }

export const AUTH_ERR = {
  get email() { return T('이메일 주소를 다시 확인해 주세요.', 'Bitte prüfe die E-Mail-Adresse.'); },
  get 'too-many'() { return T('요청이 많았어요. 15분 뒤에 다시 해 주세요.', 'Zu viele Versuche. Bitte in 15 Minuten erneut.'); },
  get expired() { return T('링크가 지났거나 이미 썼어요. 다시 받아 주세요.', 'Der Link ist abgelaufen oder wurde schon benutzt. Bitte neu anfordern.'); },
  get name() { return T('이름을 적어 주세요.', 'Bitte gib einen Namen ein.'); },
  get 'too-many-shops'() { return T('가게는 5개까지 만들 수 있어요.', 'Höchstens 5 Läden pro Konto.'); },
};
