// 웹앱 모드의 첫 화면: 이메일로 들어가기 → (가게가 없으면) 가게 만들기
import { esc } from '../dom.js';

export function authView(ui) {
  const a = ui.auth || { step: 'email' };
  if (a.step === 'sent') {
    return `<main class="auth"><section class="band"><div class="now1 setup"><p class="now-k">메일을 보냈어요</p><h2>${esc(a.email)} 받은편지함을 열어 주세요</h2>
      <p class="muted">메일의 링크를 누르면 바로 들어와요. 15분 동안 한 번만 쓸 수 있어요. 스팸함도 확인해 주세요.</p>
      ${a.devLink ? `<p class="small">개발 모드 링크: <a href="${esc(a.devLink)}">바로 들어가기</a></p>` : ''}
      <button class="btn ghost" data-act="auth-back">다른 주소로</button></div></section></main>`;
  }
  if (a.step === 'shop') {
    return `<main class="auth"><section class="band"><div class="now1 setup"><p class="now-k">처음 한 번만</p><h2>가게 이름을 알려 주세요</h2>
      <label class="field"><span>가게 이름</span><input class="in" id="auth-shop" maxlength="60" autocomplete="organization" placeholder="예: 서울 식당"></label>
      <label class="field"><span>내 이름</span><input class="in" id="auth-name" maxlength="30" autocomplete="name" value="${esc(a.name || '')}"></label>
      <button class="btn primary" data-act="auth-shop">가게 만들기</button>
      <p class="muted small">직원은 나중에 '권한 위임'에서 이메일로 초대해요.</p>${a.err ? `<p class="small" role="alert">${esc(a.err)}</p>` : ''}</div></section></main>`;
  }
  if (a.step === 'busy') return `<main class="auth"><section class="band"><div class="now1 setup"><h2>${esc(a.text || '들어가는 중…')}</h2></div></section></main>`;
  return `<main class="auth"><section class="band"><div class="now1 setup"><p class="now-k">${a.invite ? '초대받았어요' : '가게 운영 대시보드'}</p><h2>이메일로 들어가기</h2>
    <p class="muted">비밀번호는 없어요. 이메일로 온 링크를 누르면 들어와요.${a.invite ? ' 초대받은 그 주소를 적어 주세요.' : ''}</p>
    <label class="field"><span>이메일</span><input class="in" id="auth-email" type="email" inputmode="email" autocomplete="email" value="${esc(a.email || '')}"></label>
    ${/[?&]dev\b/.test(location.search) || hasDevKey() ? `<label class="field"><span>개발 키 <span class="muted small">(테스트 기간에만)</span></span><input class="in" id="auth-devkey" type="password" autocomplete="off" placeholder="${hasDevKey() ? '이 기기에 저장됨' : ''}"></label>` : ''}
    <button class="btn primary" data-act="auth-send">링크 받기</button>
    ${a.err ? `<p class="small" role="alert">${esc(a.err)}</p>` : ''}
    <p class="muted small">기록은 직원 평가에 쓰지 않아요. 언제든 내보내고 지울 수 있어요.</p>
    <p class="muted small"><a href="/datenschutz">개인정보 처리방침 · Datenschutz</a> · <a href="/impressum">Impressum</a></p></div></section></main>`;
}

function hasDevKey() { try { return Boolean(localStorage.getItem('gage-devkey')); } catch { return false; } }

export const AUTH_ERR = {
  email: '이메일 주소를 다시 확인해 주세요.',
  'too-many': '요청이 많았어요. 15분 뒤에 다시 해 주세요.',
  expired: '링크가 지났거나 이미 썼어요. 다시 받아 주세요.',
  name: '이름을 적어 주세요.',
  'too-many-shops': '가게는 5개까지 만들 수 있어요.',
};
