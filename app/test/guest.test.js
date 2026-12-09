import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseText } from '../src/inbox/parse.js';
import { applyEvent } from '../src/inbox/apply.js';
import { emptyState, normalize } from '../src/store/schema.js';
import { isReview, parseReview, ratingOf, langOf, themesOf, draftReply, reviewStats, replyPrompt } from '../src/advisor/reviews.js';
import { weekKey, postCandidates, captionDraft, postedThisWeek } from '../src/advisor/marketing.js';
import { sampleData } from '../src/store/sample.js';
const S = () => normalize(sampleData({ ...emptyState(), profile: { ...emptyState().profile, country: 'DE', state: 'SN', city: 'leipzig' } }));

const T = '2026-12-07';

test('리뷰: 접두어로만 리뷰가 된다', () => {
  assert.ok(isReview('리뷰: 맛있어요'));
  assert.ok(isReview('Bewertung: lecker'));
  assert.ok(!isReview('양파 두 망 버림'));
  const evs = parseText('리뷰: ★★ 구글 · 음식이 너무 늦게 나왔고 식어 있었어요. 직원은 친절했어요.', [], []);
  assert.equal(evs.length, 1, '리뷰는 쪼개지 않는다');
  assert.equal(evs[0].kind, 'review');
  assert.equal(evs[0].rating, 2);
  assert.equal(evs[0].platform, 'google');
  assert.deepEqual(evs[0].themes.sort(), ['delivery', 'service', 'wait'].sort());
});

test('별점 읽기', () => {
  assert.equal(ratingOf('★★★★★ super'), 5);
  assert.equal(ratingOf('3 Sterne, okay'), 3);
  assert.equal(ratingOf('1/5 never again'), 1);
  assert.equal(ratingOf('별 하나 줍니다'), 1);
  assert.equal(ratingOf('그냥 그래요'), null, '모르면 지어내지 않는다');
});

test('언어 · 주제', () => {
  assert.equal(langOf('Das Essen war sehr lecker'), 'de');
  assert.equal(langOf('맛있어요'), 'ko');
  assert.equal(langOf('Great coffee'), 'en');
  assert.equal(langOf('Lange Wartezeit, nie wieder.'), 'de');
  assert.equal(langOf('Never again, too slow'), 'en');
  assert.ok(themesOf('Wir mussten 40 Minuten warten').includes('wait'));
});

test('답글 초안: 보상 약속 없음, 위생은 직접 연락으로', () => {
  const bad = parseReview('리뷰: 1점 Ich hatte ein Haar im Essen und mir war danach übel.');
  const d = draftReply(bad, { shopName: 'Mimi Café' });
  assert.match(d, /direkt/);
  assert.doesNotMatch(d, /Gutschein|Rabatt|erstatt|kostenlos/i);
  assert.match(d, /— Mimi Café$/);
  const good = draftReply(parseReview('리뷰: ★★★★★ 맛있고 친절했어요'), { ownerName: '루크' });
  assert.match(good, /감사/);
  assert.match(replyPrompt(bad, { shopName: 'Mimi' }), /Never promise refunds/);
});

test('리뷰 확인 → 손님 리뷰 장부 · 저장 후에도 유지', () => {
  const s0 = emptyState();
  const [ev] = parseText('리뷰: ★★ Wolt · Kalt angekommen und zu teuer', [], []);
  const { state } = applyEvent(s0, ev, { by: '루크', role: 'owner', today: T, at: `${T}T10:00:00Z` });
  assert.equal(state.guestReviews.length, 1);
  assert.equal(state.guestReviews[0].status, 'new');
  assert.equal(state.guestReviews[0].lang, 'de');
  const back = normalize(JSON.parse(JSON.stringify(state)));
  assert.equal(back.guestReviews[0].rating, 2);
  assert.equal(back.guestReviews[0].platform, 'wolt');
  const st = reviewStats(back, T);
  assert.equal(st.open, 1);
  assert.equal(st.openLow, 1);
});

test('리뷰 주제 집계: 낮은 점수에서 2번 이상 나온 것만', () => {
  let s = emptyState();
  for (const txt of ['리뷰: 2점 lange warten', '리뷰: 1점 Wartezeit zu lange', '리뷰: 5점 lecker, kurze Wartezeit']) {
    const [ev] = parseText(txt, [], []);
    s = applyEvent(s, ev, { by: 'x', today: T, at: `${T}T09:00:00Z` }).state;
  }
  const st = reviewStats(s, T);
  assert.deepEqual(st.complaints.map((c) => c.theme), ['wait']);
  assert.equal(st.complaints[0].n, 2);
});

test('ISO 주 번호', () => {
  assert.equal(weekKey('2026-12-07'), '2026-W50');
  assert.equal(weekKey('2026-01-01'), '2026-W01');
  assert.equal(weekKey('2027-01-03'), '2026-W53');
});

test('게시물 후보: 이유가 붙고, 원가는 캡션에 안 나온다', () => {
  const s = S();
  const c = postCandidates(s, T);
  assert.ok(c.length >= 1 && c.length <= 2);
  for (const x of c) {
    assert.ok(x.why.length > 5);
    const cap = captionDraft(x, s, 'de');
    assert.doesNotMatch(cap, /원가|€|Kosten|Marge/);
    assert.match(cap, /#Leipzig/);
  }
});

test('이번 주 올렸으면 끝 · 같은 후보는 4주 안 다시 안 나온다', () => {
  const s = S();
  const c = postCandidates(s, T)[0];
  assert.ok(c);
  const s2 = { ...s, posts: [{ id: 'p1', week: weekKey(T), at: `${T}T10:00:00Z`, by: '', key: c.key, kind: c.kind, caption: '', status: 'posted' }] };
  assert.ok(postedThisWeek(s2, T));
  assert.ok(!postCandidates(s2, '2026-12-14').some((x) => x.key === c.key));
});
