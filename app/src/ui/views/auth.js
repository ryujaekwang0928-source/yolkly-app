// 웹앱 첫 화면: Yolkly가 무엇인지 3초 안에 → 이메일로 들어가기 → (가게가 없으면) 가게 만들기
// 시안 A '노른자 아침' (2026-12-09 채택): 따뜻한 크림색, 로고·이름·한 줄 약속, 실제로 하는 일 세 가지, 폼은 한 칸.
import { esc } from '../dom.js';
import { T, langSwitch } from '../i18n.js';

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
      <button class="btn primary wide" data-act="auth-send">${T('로그인 링크 받기', 'Anmeldelink senden')}</button>
      <p class="au-p small center">${T('비밀번호 없이, 메일로 온 링크를 누르면 들어와요', 'Ohne Passwort – du bekommst einen Link per E-Mail')}</p>${err(a)}</form>`;
  if (a.invite) {
    // 직원 초대: 누가, 어느 가게에서 불렀는지 먼저. 직원에게 약속하는 것(평가에 안 씀)을 첫 화면에.
    const shop = a.inviteShop ? esc(a.inviteShop) : '';
    return shell(`<section class="au-brand">${LOGO(56)}<p class="au-k">${T('초대받았어요', 'Du bist eingeladen')}</p>
      <h1 class="au-h">${shop ? T(`${shop}에서 함께 써요`, `${shop} lädt dich ein`) : T('가게에서 함께 써요', 'Dein Team lädt dich ein')}</h1>
      <p class="au-p">${T('내 근무표, 근무 바꾸기, 휴가 신청을 내 폰에서. 이 기록은 평가에 쓰지 않아요.', 'Dein Schichtplan, Schichten tauschen, Urlaub beantragen – auf deinem Handy. Diese Einträge dienen nicht deiner Bewertung.')}</p></section>
      ${form.replace(T('로그인 링크 받기', 'Anmeldelink senden'), T('초대받은 이메일로 들어가기', 'Mit der eingeladenen E-Mail anmelden'))}`, { hero: true });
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
