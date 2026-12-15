// 알림 (P10)
// - 결정이 필요한 일만 알린다: 휴가·근무 바꾸기 요청(사장), 내 요청의 결과(직원).
// - 피크 시간에는 급한 것(아파서 빠짐)만 바로, 나머지는 피크가 끝난 뒤에 모아서.
// - 푸시에는 내용을 싣지 않는다. 휴대폰이 깨어나면 로그인한 상태로 우리 서버에서 읽는다.
import { newId, nowIso } from './util.js';
import { shopClock } from '../../app/src/core/clock.js';


// 가게 시각(베를린)의 시·날짜
export function localParts(iso) {
  // 화면·엔진과 같은 가게 시계(app/src/core/clock.js) — 서머타임 포함
  return shopClock(new Date(iso));
}

// 피크 중이면 피크가 끝나는 시각(UTC ISO), 아니면 지금
export function deliverAfter(state, urgent, at = nowIso()) {
  if (urgent) return at;
  const peaks = (state.settings && Array.isArray(state.settings.peak) && state.settings.peak.length) ? state.settings.peak : [];
  const { hour, minute } = localParts(at);
  const p = peaks.find(([a, b]) => hour >= a && hour < b);
  if (!p) return at;
  const mins = (p[1] - hour) * 60 - minute;
  return new Date(Date.parse(at) + mins * 60e3).toISOString();
}

const ownerKeys = (state) => (state.team || []).filter((m) => m.role === 'owner').map((m) => m.id);
const nameOf = (state, key) => ((state.team || []).find((m) => m.id === key) || {}).name || '직원';

// 직원·사장 동작에서 생기는 알림
export function noticesFromOp(state, rop) {
  const out = [];
  const who = rop.who.name || nameOf(state, rop.who.key);
  if (rop.who.role === 'owner') return out;
  if (rop.type === 'leave.ask') out.push(...ownerKeys(state).map((k) => ({ to: k, title: '휴가 요청', body: `${who} · ${rop.args.from}${rop.args.to !== rop.args.from ? `~${rop.args.to}` : ''}`, link: '#approve', urgent: false })));
  if (rop.type === 'swap.ask') {
    const sick = rop.args.kind === 'sick';
    out.push(...ownerKeys(state).map((k) => ({ to: k, title: sick ? '아파서 빠져요' : '근무 바꾸기 요청', body: `${who}${sick ? ' · 대신할 사람이 필요해요' : ''}`, link: '#approve', urgent: sick })));
  }
  if (rop.type === 'photo.add') {
    const to = [...new Set([...ownerKeys(state), ...(state.team || []).filter((m) => m.marketing && m.id !== rop.who.key).map((m) => m.id)])];
    out.push(...to.map((k) => ({ to: k, title: '사진이 왔어요', body: `${who}${rop.args.note ? ` · ${String(rop.args.note).slice(0, 40)}` : ''}`, link: '#marketing', urgent: false })));
  }
  // 긴급 대타 응답 → 사장 (가능하면 바로)
  if (rop.type === 'cover.respond') out.push(...ownerKeys(state).map((k) => ({ to: k, title: rop.args.answer === 'available' ? '대타 가능해요' : '대타 어려워요', body: `${who}${rop.args.answer === 'available' ? ' · 승인만 남음' : ''}`, link: '#approve', urgent: rop.args.answer === 'available' })));
  if (rop.type === 'swap.take') out.push(...ownerKeys(state).map((k) => ({ to: k, title: '근무 대신하기', body: `${who} 님이 맡겠다고 했어요 · 승인만 남음`, link: '#approve', urgent: false })));
  return out;
}

// 사장의 저장에서 생기는 알림: 휴가·근무 바꾸기 결정 → 그 직원에게
export function noticesFromSave(before, after) {
  const out = [];
  const prevLeave = new Map((before.leaves || []).map((l) => [l.id, l.status]));
  for (const l of after.leaves || []) {
    const was = prevLeave.get(l.id);
    if (was === 'asked' && (l.status === 'approved' || l.status === 'rejected')) out.push({ to: l.memberId, title: l.status === 'approved' ? '휴가 승인됨' : '휴가가 승인되지 않았어요', body: `${l.from}${l.to !== l.from ? `~${l.to}` : ''}`, link: '#me', urgent: false });
  }
  const prevSwap = new Map((before.swaps || []).map((w) => [w.id, w.status]));
  for (const w of after.swaps || []) {
    const was = prevSwap.get(w.id);
    if (was && was !== w.status && (w.status === 'approved' || w.status === 'rejected')) {
      for (const k of [w.from, w.taker].filter(Boolean)) out.push({ to: k, title: w.status === 'approved' ? '근무 바꾸기 승인됨' : '근무 바꾸기가 승인되지 않았어요', body: '근무표에서 확인하세요', link: '#shifts', urgent: false });
    }
  }
  // 긴급 대타: 새 요청 → 걸러진 직원에게만 급하게. 알림에는 시간만 (누가·왜 빠졌는지 없음)
  const prevCover = new Map((before.coverRequests || []).map((c) => [c.id, c]));
  for (const c of after.coverRequests || []) {
    const was = prevCover.get(c.id);
    const when = `${c.day.slice(5).replace('-', '.')} ${c.start}~${c.end}`;
    if (!was && c.status === 'open') for (const k of c.targetMemberKeys) out.push({ to: k, title: '긴급 대타 요청 · Dringend', body: `${when} 대타 가능하신가요? · Kannst du einspringen?`, link: '#now', urgent: true });
    if (was && was.status === 'open' && c.status === 'approved') {
      out.push({ to: c.approvedKey, title: '대타 확정 · Bestätigt', body: `${when} 근무가 내 근무표에 들어갔어요`, link: '#shifts', urgent: true });
      for (const [k, v] of Object.entries(c.responses)) if (k !== c.approvedKey && v === 'available') out.push({ to: k, title: '대타 마감 · Erledigt', body: `${when} 다른 분이 맡기로 했어요. 고마워요!`, link: '#now', urgent: false });
    }
  }
  return out;
}

export async function saveNotices(db, shopId, state, list, at = nowIso()) {
  for (const n of list) {
    await db.prepare('INSERT INTO notices (id, shop_id, member_key, title, body, link, urgent, created_at, deliver_after) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(newId('nt'), shopId, n.to, n.title.slice(0, 60), n.body.slice(0, 140), /^#[a-z]+$/.test(n.link) ? n.link : '#now', n.urgent ? 1 : 0, at, deliverAfter(state, n.urgent, at)).run();
  }
  return list.length;
}

// ── 웹 푸시 (내용 없는 푸시 + VAPID) ──
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const enc = (o) => b64u(new TextEncoder().encode(JSON.stringify(o)));

// VAPID 열쇠: 비밀값(VAPID_PRIVATE_JWK·VAPID_PUBLIC)이 있으면 그것, 없으면 처음 쓸 때 만들어 DB에 둔다
export async function getVapid(env, db) {
  if (env.VAPID_PRIVATE_JWK && env.VAPID_PUBLIC) return { pub: env.VAPID_PUBLIC, jwk: env.VAPID_PRIVATE_JWK };
  const row = await db.prepare("SELECT value FROM app_keys WHERE name = 'vapid'").first();
  if (row) return JSON.parse(row.value);
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const v = { pub: b64u(await crypto.subtle.exportKey('raw', k.publicKey)), jwk: JSON.stringify(await crypto.subtle.exportKey('jwk', k.privateKey)) };
  await db.prepare("INSERT OR IGNORE INTO app_keys (name, value, created_at) VALUES ('vapid', ?, ?)").bind(JSON.stringify(v), nowIso()).run();
  const again = await db.prepare("SELECT value FROM app_keys WHERE name = 'vapid'").first(); // 동시에 만들었으면 먼저 들어간 것
  return JSON.parse(again.value);
}

async function vapidJwt(env, endpoint, keys) {
  const jwk = JSON.parse(keys.jwk);
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = enc({ typ: 'JWT', alg: 'ES256' });
  const body = enc({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: env.VAPID_SUBJECT || 'mailto:hello@yolkly.app' });
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64u(sig)}`;
}

export async function pushTo(env, endpoint, fetcher = fetch, keys = { pub: env.VAPID_PUBLIC, jwk: env.VAPID_PRIVATE_JWK }) {
  const jwt = await vapidJwt(env, endpoint, keys);
  const r = await fetcher(endpoint, { method: 'POST', headers: { TTL: '86400', Urgency: 'normal', Authorization: `vapid t=${jwt}, k=${keys.pub}`, 'Content-Length': '0' } });
  return r.status;
}

// 보낼 때가 된 알림을 받는 사람의 기기마다 깨운다 (예약 실행·저장 직후)
export async function deliverDue(env, db, fetcher = fetch, at = nowIso()) {
  const keys = await getVapid(env, db);
  const { results } = await db.prepare('SELECT DISTINCT n.shop_id, n.member_key FROM notices n WHERE n.pushed_at IS NULL AND n.deliver_after <= ? LIMIT 200').bind(at).all();
  let sent = 0;
  for (const r of results || []) {
    const subs = await db.prepare('SELECT p.id, p.endpoint FROM push_subs p JOIN members m ON m.user_id = p.user_id AND m.shop_id = p.shop_id WHERE p.shop_id = ? AND m.member_key = ?').bind(r.shop_id, r.member_key).all();
    for (const s of subs.results || []) {
      try {
        const st = await pushTo(env, s.endpoint, fetcher, keys);
        if (st === 404 || st === 410) await db.prepare('DELETE FROM push_subs WHERE id = ?').bind(s.id).run(); // 기기가 구독을 끊음
        else if (st < 300) sent += 1;
      } catch { /* 다음에 */ }
    }
    await db.prepare('UPDATE notices SET pushed_at = ? WHERE shop_id = ? AND member_key = ? AND pushed_at IS NULL AND deliver_after <= ?').bind(at, r.shop_id, r.member_key, at).run();
  }
  return { sent };
}

// ── 바통 터치 알림: 첫 오픈 블록 30분 전 · 마감 블록 끝나고 10분 뒤, 가게 시각(베를린) 기준 ──
// 10분 cron이 조금 늦어도 놓치지 않게 20분 창. 같은 날 같은 사람에게는 한 번만 (알림 id를 정해 두고 INSERT OR IGNORE).
// 푸시 본문에는 내용이 없다: 앱을 열어 그때 기록으로 만든 브리핑을 본다.
export const BATON = {
  open: { before: 30, title: '오픈 브리핑 · Briefing', body: '어제 마감 바통과 오늘 할 일 · In der App ansehen' },
  close: { after: 10, title: '마감 바통 터치 · Übergabe', body: '오늘 남긴 기록 확인 · In der App ansehen' },
};
const hm = (t) => (/^\d{2}:\d{2}$/.test(t || '') ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : null);
export function batonMoments(state) {
  const blocks = ((state.settings && state.settings.timeBlocks) || []).filter((b) => hm(b.startTime) !== null && hm(b.endTime) !== null);
  if (!blocks.length) return [];
  const first = [...blocks].filter((b) => b.target !== 'owner').sort((a, b) => hm(a.startTime) - hm(b.startTime))[0] || blocks[0];
  const closing = [...blocks].filter((b) => b.mode === 'closing').sort((a, b) => hm(b.endTime) - hm(a.endTime))[0];
  const out = [{ kind: 'open', at: hm(first.startTime) - BATON.open.before }];
  if (closing) out.push({ kind: 'close', at: Math.min(hm(closing.endTime) + BATON.close.after, 23 * 60 + 59) });
  return out.filter((m) => m.at >= 0);
}
export async function batonNotices(db, at = nowIso()) {
  const { day, hour, minute } = localParts(at);
  const now = hour * 60 + minute;
  // 오픈 브리핑·마감 피드백 알림은 Pro (베타·체험은 Pro, Starter·해지 가게에는 보내지 않는다)
  const { results } = await db.prepare("SELECT ss.shop_id, ss.state FROM shop_state ss JOIN shops s ON s.id = ss.shop_id WHERE s.deleted_at IS NULL AND (s.plan_status IN ('beta', 'trial') OR (s.plan_status IN ('active', 'past_due') AND s.plan_tier = 'pro')) LIMIT 500").all();
  let made = 0;
  for (const row of results || []) {
    let state;
    try { state = JSON.parse(row.state); } catch { continue; }
    if (state.profile && state.profile.kind === 'home') continue;
    const due = batonMoments(state).filter((m) => now >= m.at && now < m.at + 20);
    if (!due.length) continue;
    const members = (await db.prepare('SELECT member_key FROM members WHERE shop_id = ?').bind(row.shop_id).all()).results || [];
    for (const m of due) {
      const t = BATON[m.kind];
      for (const mem of members) {
        const r = await db.prepare('INSERT OR IGNORE INTO notices (id, shop_id, member_key, title, body, link, urgent, created_at, deliver_after) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)')
          .bind(`bt:${m.kind}:${row.shop_id}:${day}:${mem.member_key}`, row.shop_id, mem.member_key, t.title, t.body, '#now', at, at).run();
        if (r.meta && r.meta.changes === 1) made += 1;
      }
    }
  }
  return made;
}
