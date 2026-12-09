// 서류 꾸러미 화면: 어디로 · 온라인 · 준비물 · 미리 채운 정보 · 메일 초안 · 냈어요
import { esc, koDate } from '../dom.js';
import { CITIES } from '../../rules/places.js';
import { RULES } from '../../rules/registry.js';
import { PACKETS, FIELD, OFFICE, packetValues, officeFor, onlineFor, mailFor, missingFields } from '../../rules/packets.js';

const BIZ_FIELDS = { street: 'street', zip: 'zip', cityName: 'city', activity: 'activity', email: 'email', phone: 'phone' };
const show = (f, v) => (f === 'alcohol' ? (v === true ? '예 (Ja)' : v === false ? '아니요 (Nein)' : '') : f === 'foundedOn' ? (v ? koDate(v, false) : '') : f === 'legalForm' ? '' : String(v || ''));

export const hasPacket = (ruleId) => Boolean(PACKETS[ruleId]);

export function packetView(ctx, ruleId) {
  const s = ctx.state;
  const rule = RULES.find((r) => r.id === ruleId);
  const pk = PACKETS[ruleId];
  if (!rule || !pk) return '';
  const cityName = (CITIES[`${s.profile.country}-${s.profile.state}`] || {})[s.profile.city] ? s.profile.city[0].toUpperCase() + s.profile.city.slice(1) : '';
  const office = officeFor(s, ruleId, ctx.ui.authDir);
  const online = onlineFor(s, ruleId, office);
  const mail = mailFor(s, ruleId, office, cityName);
  const v = packetValues(s, cityName);
  const miss = missingFields(s, ruleId, cityName);
  const prep = s.adminPrep[ruleId] || [];
  const done = s.adminRefs[ruleId];
  const tel = office && office.phone ? office.phone.replace(/[^\d+]/g, '') : '';

  const where = office
    ? `<div class="pk-office"><p class="pk-on"><b>${esc(office.name)}</b></p>
        <p>${esc(office.street || '')}${office.zip ? `, ${esc(office.zip)} ${esc(office.city || '')}` : ''}</p>
        ${office.hours ? `<p class="small">${esc(office.hours)}</p>` : ''}
        <div class="row-actions">${tel ? `<a class="btn small" href="tel:${esc(tel)}">전화 ${esc(office.phone)}</a>` : ''}${office.email ? `<a class="btn small ghost" href="mailto:${esc(office.email)}">${esc(office.email)}</a>` : ''}${office.fee ? `<span class="tag">수수료 ${esc(office.fee)}</span>` : ''}</div>
        ${office.note ? `<details class="pk-note"><summary class="small">AI 참모 확인 메모 (주의할 점)</summary><p class="small">${esc(office.note)}</p></details>` : ''}
        <p class="muted small">확인 ${esc(office.checkedAt)} · ${office.from === 'agent' ? 'AI 참모가 분기마다 공식 출처로 다시 확인' : '시작 값'}${(office.sources || []).filter((x) => /^https:\/\//.test(x.url)).slice(0, 2).map((x) => ` · <a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.title)}</a>`).join('')}</p></div>`
    : `<p class="note">${esc(OFFICE[pk.office])} — 이 도시의 주소는 다음 분기 업데이트 때 채워져요. 지금은: ${esc((rule.where || {}).DE || '')}</p>`;

  const fields = pk.fields.filter((f) => f !== 'legalForm' || v.legalFormDe).map((f) => {
    const val = f === 'legalForm' ? v.legalFormDe : show(f, v[f]);
    const editable = BIZ_FIELDS[f] || f === 'shopName';
    return `<tr><th>${esc(FIELD[f])}</th><td>${val ? `<span class="pk-val">${esc(val)}</span> <button type="button" class="link-btn" data-act="pk-copy" data-v="${esc(f === 'foundedOn' ? v.foundedOnDe : val)}">복사</button>`
      : editable ? `<input class="in" data-biz="${f === 'shopName' ? 'shopName' : BIZ_FIELDS[f]}" placeholder="한 번만 적으면 다음부터 채워져요">` : '<span class="muted">설정에서 정해 주세요</span>'}</td></tr>`;
  }).join('');

  return `<section class="band pk" id="packet">
    <div class="sec-head"><h2>서류 꾸러미 · ${esc(rule.title)}</h2><button class="btn small ghost" data-act="pk-close">닫기</button></div>
    <p class="muted small">${esc(rule.de)} · ${esc(rule.when.label)}</p>
    <p>${esc(rule.plain)}</p>
    ${pk.note ? `<p class="note">${esc(pk.note)}</p>` : ''}
    ${done ? `<p><span class="stag st-done">✓ 냈어요 · ${esc(koDate(done.at.slice(0, 10), false))}${done.ref ? ` · 접수 ${esc(done.ref)}` : ''}</span></p>` : ''}

    <h3 class="pk-h">1. 어디로</h3>${where}

    ${online ? `<h3 class="pk-h">2. 온라인으로 내기</h3><p><a class="btn primary" href="${esc(online.url)}" target="_blank" rel="noopener noreferrer">${esc(online.label)} 열기 ↗</a></p>${online.login ? `<p class="small muted">${esc(online.login)}. 로그인과 제출은 사장님이 직접 합니다.</p>` : ''}` : ''}

    <h3 class="pk-h">${online ? 3 : 2}. 준비물</h3>
    <ul class="pk-docs">${pk.docs.map((d, i) => `<li><label><input type="checkbox" data-act="pk-prep" data-rule="${esc(ruleId)}" data-i="${i}"${prep.includes(i) ? ' checked' : ''}> ${esc(d)}</label></li>`).join('')}</ul>
    <p class="small muted">양식: ${esc(pk.form)}</p>

    <h3 class="pk-h">${online ? 4 : 3}. 양식에 옮겨 적을 정보 ${miss.length ? `<span class="stag st-soon">비어 있음 ${miss.length}</span>` : '<span class="stag st-done">✓ 다 있음</span>'}</h3>
    <table class="pk-tab">${fields}</table>
    <p class="small muted">생년월일·국적·신분증 번호는 저장하지 않아요. 양식에 직접 적어 주세요.</p>

    ${mail ? `<h3 class="pk-h">${online ? 5 : 4}. 메일로 낼 때 (독일어 초안)</h3>
      <textarea class="in pk-mail" id="pk-mail" rows="10">${esc(mail.body)}</textarea>
      <div class="row-actions"><a class="btn small" href="${esc(mail.href)}">메일 앱에서 열기</a><button class="btn small ghost" data-act="pk-copy-mail">본문 복사</button><button class="btn small ghost" data-act="pk-print">인쇄 · PDF로 저장</button></div>
      <p class="small muted">받는 곳: ${esc(mail.to || '— (주소 확인 전)')} · 제목: ${esc(mail.subject)}</p>` : `<div class="row-actions"><button class="btn small ghost" data-act="pk-print">인쇄 · PDF로 저장</button></div>`}

    <h3 class="pk-h">끝낸 뒤</h3>
    <div class="pk-done"><input class="in" id="pk-ref" placeholder="접수 번호 (있으면)" value="${esc(ctx.ui.pkRef || (done ? done.ref : ''))}">
      <div class="seg mini" role="group" aria-label="어떻게 냈나">${[['online', '온라인'], ['mail', '메일'], ['visit', '방문'], ['advisor', '세무사']].map(([k, l]) => `<button type="button" data-act="pk-how" data-v="${k}" aria-pressed="${(ctx.ui.pkHow || (done && done.how) || 'online') === k}">${l}</button>`).join('')}</div>
      <button class="btn primary" data-act="pk-done" data-rule="${esc(ruleId)}">냈어요</button></div>
  </section>`;
}
