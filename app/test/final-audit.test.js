// 베타 직전 최종 점검: 3D 지도 크기·터치, 번들 크기, 무거운 3D 라이브러리 없음
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { emptyState, normalize } from '../src/store/schema.js';
import { floorBytes, LIMITS } from '../src/floor/shape.js';
import { fitState, STATE_SOFT_LIMIT } from '../../server/src/store.js';

test('점검8 3D 지도: 한글 이름이 가득해도 바이트 기준 30KB 안 · 가게 상태 700KB 가드', () => {
  const s = emptyState();
  s.profile.shopName = '서울 식당';
  const items = Array.from({ length: 60 }, (_, i) => ({ id: `it_${i}`, type: 'table', label: '아주긴한글테이블이름입니다아주긴한글', x: i % 10, y: Math.floor(i / 10), w: 0.8, d: 0.8, h: 0.75, rotation: 0, seats: 4 }));
  s.floorMap = { room: { w: 20, d: 15, wallHeight: 3 }, activePresetId: 'fp_0', presets: Array.from({ length: 6 }, (_, k) => ({ id: `fp_${k}`, name: `배치 ${k}`, items, flows: [], figures: [] })), notice: null };
  const fm = normalize(s).floorMap;
  assert.ok(floorBytes(fm) <= LIMITS.bytes, `${floorBytes(fm)} bytes`);
  assert.equal(LIMITS.bytes, 30000);
  assert.equal(STATE_SOFT_LIMIT, 700 * 1024);
  const big = { ...emptyState(), aiLog: Array.from({ length: 300 }, () => ({ at: 'x', task: 'chat', ms: 1, ok: true, codes: [] })), chat: Array.from({ length: 50 }, () => ({ role: 'user', text: '가'.repeat(5000) })) };
  const r = fitState(big, 50 * 1024);
  assert.ok(r.bytes <= 50 * 1024);
});

test('점검3·8 3D 캔버스는 두 손가락 확대를 페이지가 아니라 지도 안에서만 · 무거운 3D 라이브러리 없음 · 번들 예산', () => {
  const css = readFileSync(new URL('../src/ui/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.fl3-cv\{[^}]*touch-action:none/);
  const view = readFileSync(new URL('../src/ui/views/floor.js', import.meta.url), 'utf8');
  assert.match(view, /<canvas class="fl3-cv" style="touch-action:none"/);
  const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
  for (const heavy of ['three', '@react-three/fiber', 'babylonjs', '@babylonjs/core', 'aframe', 'playcanvas']) assert.ok(!deps.includes(heavy), heavy);
  const dist = new URL('../dist/index.html', import.meta.url);
  if (existsSync(dist)) {
    const html = readFileSync(dist);
    assert.ok(!/three\.module|THREE\.WebGLRenderer/.test(html.toString('utf8')));
    assert.ok(html.length < 1.5 * 1024 * 1024, `번들 ${html.length} bytes`); // 한 장 HTML 1,5MB 상한
    assert.ok(gzipSync(html).length < 450 * 1024, `gzip ${gzipSync(html).length} bytes`); // 휴대폰이 받는 크기 450KB 상한
  }
});
