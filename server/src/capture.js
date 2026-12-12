// 무타자 입력 처리 (선 접수, 후 처리): 화면은 '접수 완료'를 바로 받고, 여기서 뒤에서 정리한다.
//   사진 → 증빙 원본으로 먼저 저장(evidenceId) → (AI 키가 있으면) 의도 나누기 → 제안 묶음
//   음성 → Workers AI Whisper로 받아쓰기(env.AI, Anthropic 하루 한도를 쓰지 않음) → (AI 키) 의도 나누기 | (키 없음) 규칙 해석 → 남기기
// 숫자 판정은 엔진(core/proposals.js · intake/receipt.js)이 제안을 만들 때 한다. AI는 원시 값만.
// 원본 음성은 저장하지 않는다 (받아쓴 글만 쓰고 버린다). 실패하면 조용히 버리지 않고 메모로 남긴다.
import { runAi } from './ai.js';
import { checkEvidence, putEvidence } from './evidence.js';
import { resolveOp, OpError } from './perm.js';
import { saveOp, loadState } from './store.js';
import { nowIso, newId } from './util.js';
import { intentContext, intentsPrompt, parseIntents } from '../../app/src/inbox/intents.js';
import { parseText } from '../../app/src/inbox/parse.js';
import { splitNotes } from '../../app/src/advisor/baton.js';
import { matchBlock, toMin } from '../../app/src/rhythm/blocks.js';
import { localParts } from './notify.js';

// 마감 시간대(또는 마감 블록이 시작된 뒤)에 남긴 말은 다음 오픈 조에게 가는 바통 메모로도 꽂는다
export function inClosing(state, at) {
  const { day, hour, minute } = localParts(at);
  const m = hour * 60 + minute;
  const blocks = (state.settings && state.settings.timeBlocks) || [];
  const b = matchBlock(blocks, m);
  if (b && b.mode === 'closing') return day;
  const closing = blocks.filter((x) => x.mode === 'closing').sort((a, c) => toMin(c.startTime) - toMin(a.startTime))[0];
  return closing && m >= toMin(closing.startTime) ? day : '';
}

// large-v3-turbo: 한국어·독일어 정확도가 기본 whisper보다 높고, 가게 낱말(initial_prompt)·무음 거르기(vad_filter)를 받는다. 입력은 base64.
export const STT_MODEL = '@cf/openai/whisper-large-v3-turbo';
export const STT_FALLBACK = '@cf/openai/whisper';
// 무음·잡음일 때 Whisper가 지어내는 흔한 문장 (그대로면 '못 알아들음'으로 본다)
const HALLUCINATIONS = /^(thank you( very much)?|thanks for watching|you|bye|시청해 ?주셔서 감사합니다|감사합니다|구독과 좋아요|untertitel( im auftrag des zdf)?.*|vielen dank( fürs zuschauen)?|mbc 뉴스.*)[.!。 ]*$/i;
export const isHallucination = (t) => HALLUCINATIONS.test(String(t || '').trim());
// 받아쓰기에 주는 가게 낱말: 재료·직원 이름과 자주 쓰는 말 (금액·사유는 넣지 않는다)
export function sttPrompt(state) {
  // 섞어 말한 예시를 앞에 두면 Whisper가 독일어 낱말을 한글로 바꿔 쓰지 않고 그대로 이어 쓴다
  const mixed = '가게 메모: Milch 2리터 남음. Großmarkt에 Reis 10kg 주문. Kühlschrank 2 소리 남. 오늘 마감 인원 두 명 모자라. Schicht tauschen.';
  const words = ['오픈', '마감', '인원', '근무', '교대', '재고', '발주', '폐기', '품절', '리뷰', 'Lieferung', 'Bestellung', 'ausverkauft'];
  const names = [...(state.ingredients || []).slice(0, 40).flatMap((i) => [i.name, i.de].filter(Boolean)), ...(state.team || []).map((m) => m.name)];
  return `${mixed} ${[...words, ...names].join(', ')}`.slice(0, 600);
}
export const MAX_AUDIO_B64 = 2_000_000; // 약 1.5MB (60초 음성이면 충분)
export const STT_DAILY = 150;
const AUDIO_TYPES = ['audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/x-m4a', 'audio/aac'];

export const captureCaps = (env) => ({ voice: Boolean(env.AI && typeof env.AI.run === 'function'), understand: Boolean(env.ANTHROPIC_API_KEY), photo: Boolean(env.ANTHROPIC_API_KEY) });

// 입력 확인 (동기, 접수 전에): { ok, ... } 또는 { error, status }
export async function checkCapture(env, body) {
  const b = body && typeof body === 'object' ? body : {};
  const caps = captureCaps(env);
  if (b.kind === 'voice') {
    if (!caps.voice) return { error: 'no-stt', status: 503 };
    const mime = String((b.audio && b.audio.mime) || '').split(';')[0];
    const data = b.audio && b.audio.data;
    if (!AUDIO_TYPES.includes(mime) || typeof data !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(data) || !data.length) return { error: 'audio', status: 400 };
    if (data.length > MAX_AUDIO_B64) return { error: 'size', status: 413 };
    // 말하기 언어: 기본은 자동(섞어 말해도 낱말을 바꿔 쓰지 않게). 사람이 한국어·독일어로 고정할 수 있다
    return { ok: true, kind: 'voice', mime, data, lang: ['ko', 'de'].includes(b.lang) ? b.lang : '' };
  }
  if (b.kind === 'photo') {
    if (!caps.photo) return { error: 'no-ai-key', status: 503 };
    const ev = await checkEvidence({ mime: b.image && b.image.mime, data: b.image && b.image.data, name: b.image && b.image.name });
    if (!ev.ok) return { error: ev.error === 'size' ? 'size' : 'image', status: ev.error === 'size' ? 413 : 400 };
    if (!['image/jpeg', 'image/png'].includes(ev.mime)) return { error: 'image', status: 400 };
    return { ok: true, kind: 'photo', ev };
  }
  if (b.kind === 'text') {
    const text = typeof b.text === 'string' ? b.text.trim().slice(0, 2000) : '';
    if (!text) return { error: 'text', status: 400 };
    return { ok: true, kind: 'text', text };
  }
  return { error: 'kind', status: 400 };
}


async function sttToday(db, shopId) {
  const day = `stt-${nowIso().slice(0, 10)}`; // ai_usage의 day 칸을 'stt-날짜'로 따로 센다 (Anthropic 한도와 별개)
  const row = await db.prepare('SELECT calls FROM ai_usage WHERE shop_id = ? AND day = ?').bind(shopId, day).first();
  return { day, calls: row ? row.calls : 0 };
}

export async function transcribe(env, db, shopId, audioB64, { lang = '', prompt = '' } = {}) {
  const used = await sttToday(db, shopId);
  if (used.calls >= STT_DAILY) { const e = new Error('stt-limit'); e.code = 'stt-limit'; throw e; }
  // 기기 언어를 힌트로 (섞어 말해도 낱말 힌트가 돕는다). 언어를 모르면 모델이 스스로 고른다
  let out;
  try {
    out = await env.AI.run(STT_MODEL, { audio: audioB64, vad_filter: true, ...(lang ? { language: lang } : {}), ...(prompt ? { initial_prompt: prompt } : {}) });
  } catch (e) {
    // 큰 모델이 이 형식(예: iPhone mp4/aac)을 못 풀거나 실패하면 기본 Whisper로 한 번 더 (바이트 배열 입력)
    const bin = atob(audioB64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i += 1) u[i] = bin.charCodeAt(i);
    out = await env.AI.run(STT_FALLBACK, { audio: [...u] });
  }
  await db.prepare('INSERT INTO ai_usage (shop_id, day, calls, input_tokens, output_tokens) VALUES (?, ?, 1, 0, 0) ON CONFLICT(shop_id, day) DO UPDATE SET calls = calls + 1').bind(shopId, used.day).run();
  return String((out && out.text) || '').trim().slice(0, 2000);
}

async function addOp(env, shopId, member, userId, userName, type, args, id) {
  const rop = resolveOp({ type, id, args }, member, userName || '');
  return saveOp(env.DB, shopId, userId, rop, { actor: member.member_key, role: member.role });
}

// 뒤에서 정리. 결과 요약을 돌려준다 (테스트·로그용)
export async function processCapture(env, { shopId, member, userId, userName, checked, clientReqId = '', now = nowIso(), today = localParts(now).day, fetcher = fetch }) {
  const out = { kind: checked.kind, evidenceId: '', transcript: '', proposals: [], inbox: 0, handover: 0, error: '', group: newId('cp') };
  try {
    return await work();
  } finally {
    // 무엇으로 들렸고 무엇이 만들어졌는지 남긴다 (실패해도). 본인 화면과 사장 승인 카드에 보인다
    try {
      await addOp(env, shopId, member, userId, userName, 'capture.log', { kind: checked.kind, transcript: out.transcript, lang: checked.lang || '', group: out.proposals.length ? out.group : '', error: out.error, counts: { proposals: out.proposals.length, inbox: out.inbox, handover: out.handover } });
    } catch { /* 기록을 못 남겨도 처리 결과는 그대로 */ }
  }
  async function work() {
  try {
    let text = checked.kind === 'text' ? checked.text : '';
    let image = null;
    if (checked.kind === 'photo') {
      const ev = await putEvidence(env.DB, shopId, member, { ...checked.ev, name: checked.ev.name || `beleg-${today}.jpg` });
      out.evidenceId = ev.id;
      image = `data:${checked.ev.mime};base64,${checked.ev.data}`;
    }
    if (checked.kind === 'voice') {
      const { state: st0 } = await loadState(env.DB, shopId);
      text = await transcribe(env, env.DB, shopId, checked.data, { lang: checked.lang, prompt: sttPrompt(st0) });
      out.transcript = text;
      if (isHallucination(text)) text = '';
      if (!text) { out.error = 'empty-speech'; await addOp(env, shopId, member, userId, userName, 'note.add', { text: '음성 메모를 알아듣지 못했어요. 다시 말하거나 적어 주세요.' }); return out; }
    }
    // 마감 시간대의 말·글 → 바통 메모 (AI가 없어도: 나누기·분류는 규칙 엔진)
    if (text && checked.kind !== 'photo') {
      const { state: stH } = await loadState(env.DB, shopId);
      const day = inClosing(stH, now);
      const items = day ? splitNotes(text) : [];
      if (items.length) { await addOp(env, shopId, member, userId, userName, 'handover.add', { day, items, source: checked.kind === 'voice' ? 'voice' : 'text' }); out.handover = items.length; }
    }
    if (env.ANTHROPIC_API_KEY) {
      const { state } = await loadState(env.DB, shopId);
      const prompt = intentsPrompt(intentContext(state, today), { text, photo: Boolean(image) });
      const r = await runAi(env, env.DB, shopId, member, { task: 'intents', input: prompt, json: true, images: image ? [image] : [] }, fetcher);
      if (r.status !== 200) {
        const code = (r.json && r.json.error) || 'ai';
        // AI가 없거나 실패(하루 한도·서버 오류)해도 말은 버리지 않는다: 규칙 해석으로 '남기기'에 (사장 확인 흐름)
        if (text) { out.error = code; out.inbox = await ruleBased(env, shopId, member, userId, userName, text, state); return out; }
        throw Object.assign(new Error('ai'), { code });
      }
      const { items, receipt } = parseIntents(r.json.data);
      if (!items.length) {
        if (text) { out.inbox = await ruleBased(env, shopId, member, userId, userName, text, state); return out; }
        out.error = 'nothing-found';
        await addOp(env, shopId, member, userId, userName, 'note.add', { text: '사진에서 정리할 것을 찾지 못했어요. 원본은 구입 증빙에 보관했어요.' });
        return out;
      }
      const id = out.group;
      const last = await addOp(env, shopId, member, userId, userName, 'proposals.batch', { source: checked.kind === 'photo' ? 'photo' : checked.kind === 'voice' ? 'voice' : 'agent', items, receipt, evidenceId: out.evidenceId, clientReqId }, id);
      out.proposals = last.state.proposals.filter((p) => p.group === id);
      return out;
    }
    // AI 키가 없으면: 받아쓴 말을 지금까지의 규칙 해석으로 '남기기'에 (사장이 확인하는 기존 흐름)
    if (text) { out.inbox = await ruleBased(env, shopId, member, userId, userName, text, (await loadState(env.DB, shopId)).state); }
    return out;
  } catch (e) {
    out.error = (e && e.code) || (e instanceof OpError ? e.message : 'failed');
    try {
      await addOp(env, shopId, member, userId, userName, 'note.add', { text: `${checked.kind === 'voice' ? '음성' : checked.kind === 'photo' ? '사진' : '입력'}을 정리하지 못했어요 (${out.error}).${out.evidenceId ? ' 원본은 구입 증빙에 보관했어요.' : ''}${out.transcript ? ` 받아쓴 말: ${out.transcript.slice(0, 200)}` : ''}` });
    } catch { /* 메모도 못 남기면 로그만 */ }
    console.warn(JSON.stringify({ warn: 'capture-failed', shopId, kind: checked.kind, error: out.error }));
    return out;
  }
  }
}

async function ruleBased(env, shopId, member, userId, userName, text, state) {
  const evs = parseText(text, state.ingredients, state.menus).filter((e) => e && e.kind);
  let n = 0;
  for (const e of evs.slice(0, 8)) {
    const kind = member.role === 'owner' || ['waste', 'stock', 'use', 'note', 'idea', 'review'].includes(e.kind) ? e.kind : 'note';
    await addOp(env, shopId, member, userId, userName, 'inbox.add', { kind, name: e.name, ingredientId: e.ingredientId, qty: e.qty, unit: e.unit, text: e.text || text });
    n += 1;
  }
  return n;
}
