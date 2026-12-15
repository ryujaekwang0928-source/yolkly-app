// AI 호출 대행: 가게 화면 → 우리 서버 → Anthropic API (우리 키). 키는 브라우저에 절대 가지 않는다.
// 아무 질문이나 대신 보내 주는 통로가 되지 않게: 정해진 작업만, 작업별 최대 길이·모델, 역할 제한, 가게별 하루 한도.
import { shopClock } from '../../app/src/core/clock.js';

const QUICK = 'claude-haiku-5-5';
const SMART = 'claude-sonnet-5-5';

// task → { model, max: 최대 출력 토큰, who: 누가 쓸 수 있나, images }
export const AI_TASKS = {
  brief: { model: SMART, max: 900, who: 'owner' },
  chat: { model: SMART, max: 1200, who: 'owner' },
  weekly: { model: SMART, max: 1500, who: 'owner' },
  receipt: { model: SMART, max: 2500, who: 'owner', images: true },
  interpret: { model: QUICK, max: 900, who: 'any' },
  photo: { model: QUICK, max: 900, who: 'any', images: true },
  reply: { model: QUICK, max: 700, who: 'marketing' },
  caption: { model: QUICK, max: 700, who: 'marketing' },
  'photo-post': { model: QUICK, max: 700, who: 'marketing', images: true },
  // 무타자 입력: 말·사진 하나 → 여러 의도 (원시 값만, 숫자 판정은 엔진)
  intents: { model: SMART, max: 2500, who: 'any', images: true },
  // 3D 가게 지도: 주방·홀 사진 2~4장 → 공간 초안 (사장만, 사진 4장까지). 초안은 사장이 옮겨 보고 저장해야 들어간다
  floor: { model: SMART, max: 3000, who: 'owner', images: 4 },
  // 일마감 영수증(Z-Bon): 사진 1장 → 숫자 초안만 (검산·세액은 화면의 엔진) · 사장만
  zbon: { model: SMART, max: 500, who: 'owner', images: 1 },
};

// 가게당 하루 AI 한도 (베타: 30번 · 입력 15만 토큰 · 3D 지도 사진 2번). 하루는 가게 시각(베를린) 자정에 바뀐다.
// Cloudflare 설정값으로 코드 없이 바꿀 수 있다: AI_DAILY_CALLS · AI_DAILY_INPUT_TOKENS · AI_DAILY_FLOOR
export const DAILY = { calls: 30, inputTokens: 150000, floor: 2 };
const posInt = (v, d, max) => { const x = Number(v); return Number.isFinite(x) && x >= 1 ? Math.min(Math.floor(x), max) : d; };
export function dailyLimits(env = {}) {
  return {
    calls: posInt(env.AI_DAILY_CALLS, DAILY.calls, 500),
    inputTokens: posInt(env.AI_DAILY_INPUT_TOKENS, DAILY.inputTokens, 5000000),
    floor: posInt(env.AI_DAILY_FLOOR, DAILY.floor, 20),
  };
}
// 기능별 하루 횟수: ai_usage의 day 칸을 '기능-날짜'로 따로 센다 (전체 한도에도 함께 들어간다)
const TASK_LIMIT = { floor: 'floor' };
const MAX_INPUT_CHARS = 60000;
const MAX_IMAGE_B64 = 1_950_000; // 약 1,4MB (증빙 원본 한도와 같게: 이메일로 온 PDF·사진)

export function allowedTask(task, member) {
  const t = AI_TASKS[task];
  if (!t) return false;
  if (t.who === 'any' || member.role === 'owner') return true;
  if (t.who === 'marketing') return (member.delegated || []).includes('marketing');
  return false;
}

// 화면이 보낸 입력(문자열 또는 대화 목록)을 Anthropic 메시지 형식으로 다듬는다
export function buildMessages(input, images = [], maxImages = 2) {
  let msgs;
  if (typeof input === 'string') msgs = [{ role: 'user', content: input }];
  else if (Array.isArray(input)) {
    msgs = input.filter((m) => m && (m.role === 'user' || m.role === 'assistant')).slice(-20)
      .map((m) => ({ role: m.role, content: typeof m.content === 'string' ? m.content : Array.isArray(m.content) ? m.content.filter((p) => p && p.type === 'text' && typeof p.text === 'string').map((p) => p.text).join('\n') : '' }))
      .filter((m) => m.content);
  } else throw new Error('input');
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') throw new Error('input');
  if (JSON.stringify(msgs).length > MAX_INPUT_CHARS) throw new Error('too-long');
  const imgs = (Array.isArray(images) ? images : []).slice(0, maxImages).map((d) => {
    const m = typeof d === 'string' && d.match(/^data:(image\/(jpeg|png|webp|gif)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/);
    if (!m || m[3].length > MAX_IMAGE_B64) throw new Error('image');
    // PDF 영수증(이메일 첨부 등)은 문서로 보낸다
    if (m[1] === 'application/pdf') return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: m[3] } };
    return { type: 'image', source: { type: 'base64', media_type: m[1], data: m[3] } };
  });
  if (imgs.length) {
    const last = msgs[msgs.length - 1];
    last.content = [...imgs, { type: 'text', text: last.content }];
  }
  return msgs;
}

export function parseJsonLoose(text) {
  const t = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(t); } catch { /* 아래 */ }
  const a = t.search(/[[{]/);
  const b = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
  if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
  throw new Error('json');
}

async function usageToday(db, shopId, prefix = '') {
  const day = `${prefix}${shopClock().day}`;
  const row = await db.prepare('SELECT calls, input_tokens FROM ai_usage WHERE shop_id = ? AND day = ?').bind(shopId, day).first();
  return { day, calls: row ? row.calls : 0, inputTokens: row ? row.input_tokens : 0 };
}

async function addUsage(db, shopId, day, u) {
  await db.prepare('INSERT INTO ai_usage (shop_id, day, calls, input_tokens, output_tokens) VALUES (?, ?, 1, ?, ?) ON CONFLICT(shop_id, day) DO UPDATE SET calls = calls + 1, input_tokens = input_tokens + excluded.input_tokens, output_tokens = output_tokens + excluded.output_tokens')
    .bind(shopId, day, u.input_tokens || 0, u.output_tokens || 0).run();
}

// fetcher 는 테스트에서 바꿔 끼운다
export async function runAi(env, db, shopId, member, body, fetcher = fetch) {
  const task = body && body.task;
  if (!allowedTask(task, member)) return { status: 403, json: { error: 'task' } };
  if (!env.ANTHROPIC_API_KEY) return { status: 503, json: { error: 'no-ai-key' } };
  const spec = AI_TASKS[task];
  const lim = dailyLimits(env);
  const used = await usageToday(db, shopId);
  if (used.calls >= lim.calls || used.inputTokens >= lim.inputTokens) return { status: 429, json: { error: 'daily-limit' } };
  const per = TASK_LIMIT[task];
  const perUsed = per ? await usageToday(db, shopId, `${task}-`) : null;
  if (per && perUsed.calls >= lim[per]) return { status: 429, json: { error: `${task}-limit` } };
  let messages;
  try { messages = buildMessages(body.input, spec.images ? body.images : [], typeof spec.images === 'number' ? spec.images : 2); } catch (e) { return { status: 400, json: { error: e.message } }; }
  const r = await fetcher('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: env[`AI_MODEL_${spec.model === QUICK ? 'QUICK' : 'SMART'}`] || spec.model, max_tokens: spec.max, messages }),
  });
  if (!r.ok) return { status: 502, json: { error: 'upstream', code: r.status } };
  const out = await r.json();
  await addUsage(db, shopId, used.day, out.usage || {});
  if (perUsed) await addUsage(db, shopId, perUsed.day, {});
  const text = (out.content || []).filter((p) => p.type === 'text').map((p) => p.text).join('');
  if (body.json) {
    try { return { status: 200, json: { data: parseJsonLoose(text) } }; } catch { return { status: 502, json: { error: 'bad-json' } }; }
  }
  return { status: 200, json: { text } };
}
