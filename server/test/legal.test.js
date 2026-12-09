// 법적 페이지가 실제 동작과 어긋나지 않게 자동으로 막는다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KEEP } from '../src/housekeep.js';

const page = (f) => readFileSync(new URL(`../../app/public/${f}`, import.meta.url), 'utf8');
const ds = page('datenschutz.html');
const imp = page('impressum.html');

test('개인정보처리방침의 보관 기간 = 서버가 실제로 지우는 기간 (KEEP)', () => {
  const found = [...ds.matchAll(/data-keep="(\w+)">(\d+) (Tag|Tage|Tagen|Jahr|Jahre|Jahren)</g)].map((m) => [m[1], Number(m[2]) * (m[3].startsWith('Jahr') ? 365 : 1)]);
  assert.ok(found.length >= 8, '보관 기간 표가 비었음');
  for (const [k, n] of found) assert.equal(n, KEEP[k], `${k}: 페이지 ${n}일, 서버 ${KEEP[k]}일`);
  for (const k of Object.keys(KEEP)) assert.ok(found.some(([x]) => x === k), `페이지에 ${k} 기간이 없음`);
});

test('개발 모드를 끄면(실제 손님) [folgt] 빈칸이 남은 법적 페이지로는 배포되지 않는다', () => {
  const toml = readFileSync(new URL('../../wrangler.toml', import.meta.url), 'utf8');
  const dev = /^DEV\s*=\s*"1"/m.test(toml);
  if (dev) return;
  for (const [n, h] of [['impressum', imp], ['datenschutz', ds]]) {
    assert.ok(!h.includes('[folgt'), `${n}에 아직 채우지 않은 칸이 있음`);
    assert.ok(!h.includes('data-legal-draft'), `${n}가 아직 초안 표시`);
  }
});

test('법적 페이지는 서로·앱으로 이어지고, 외부 추적 스크립트가 없다', () => {
  for (const h of [imp, ds]) {
    assert.ok(!/<script/i.test(h));
    assert.ok(!/https?:\/\/(?!yolkly)/i.test(h.replace(/<a [^>]*>/g, '')));
  }
  assert.ok(ds.includes('href="/impressum"') && imp.includes('href="/datenschutz"'));
});
