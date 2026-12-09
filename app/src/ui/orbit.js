// 첫 화면의 궤도. 부서 아이콘이 두 개의 타원 궤도를 천천히 돈다.
// 손가락·마우스가 가까이 오면 그 아이콘이 커지고 가운데에 무엇인지 보여준다.
// 터치: 첫 탭은 크게 보기, 다시 탭하면 열기. 마우스: 가까이 대면 크게, 클릭하면 열기.

import { esc } from './dom.js';
import { icon, LINE_COLOR } from './icons.js';

export function mountOrbit(root, { items, hello, onOpen, reduce }) {
  root.innerHTML = `
    <svg class="rings" aria-hidden="true"><ellipse class="floor"/><path class="r2 back"/><path class="r1 back"/><path class="r2 front"/><path class="r1 front"/></svg>
    <div class="core">
      <p class="hello">${esc(hello)}</p>
      <h1 class="ask">무엇을<br>찾고 있나요?</h1>
    </div>
    <div class="focus" aria-live="polite"><p class="hint">아이콘에 손가락이나 마우스를 가까이 대 보세요</p></div>
    ${items
      .map(
        (it) => `<button type="button" class="node ${it.status}" data-id="${it.id}" style="--c:${LINE_COLOR[it.id]}" aria-label="${esc(it.name)}: ${esc(it.line)}${it.status === 'frozen' ? ' (준비 중)' : ''}"><span class="dot">${icon(it.id)}</span><span class="lbl">${esc(it.name)}</span></button>`,
      )
      .join('')}`;

  const focusBox = root.querySelector('.focus');
  const floor = root.querySelector('.floor');
  const halves = {
    r1b: root.querySelector('.r1.back'), r1f: root.querySelector('.r1.front'),
    r2b: root.querySelector('.r2.back'), r2f: root.querySelector('.r2.front'),
  };
  const nodes = [...root.querySelectorAll('.node')].map((el, i) => ({ el, it: items[i], ring: items[i].status === 'active' ? 0 : 1, x: 0, y: 0 }));
  const counts = [nodes.filter((n) => n.ring === 0).length, nodes.filter((n) => n.ring === 1).length];
  const seen = [0, 0];
  for (const n of nodes) {
    n.phase = (seen[n.ring] / counts[n.ring]) * Math.PI * 2 + (n.ring ? 0.45 : -Math.PI / 2);
    seen[n.ring] += 1;
  }

  let W = 0, H = 0, cx = 0, cy = 0, rx1 = 0, ry1 = 0, rx2 = 0, ry2 = 0;
  function measure() {
    const r = root.getBoundingClientRect();
    W = r.width;
    H = r.height;
    const usable = H - 64; // 아래 64px는 설명 칸
    // 궤도를 눕힌다: 세로 반지름을 가로의 일부로. 세로 화면은 덜 눕혀 공간을 쓴다.
    const tilt = W < H ? 0.74 : 0.42;
    cx = W / 2;
    cy = usable / 2 + 8;
    rx2 = Math.min(W / 2 - 32, 360);
    ry2 = Math.max(40, Math.min(rx2 * tilt, usable / 2 - 44));
    rx1 = Math.max(rx2 * 0.7, 100);
    ry1 = ry2 * 0.7;
    const arc = (rx, ry, front) => (front
      ? `M${cx + rx} ${cy} A${rx} ${ry} 0 0 1 ${cx - rx} ${cy}`
      : `M${cx - rx} ${cy} A${rx} ${ry} 0 0 1 ${cx + rx} ${cy}`);
    halves.r1b.setAttribute('d', arc(rx1, ry1, false));
    halves.r1f.setAttribute('d', arc(rx1, ry1, true));
    halves.r2b.setAttribute('d', arc(rx2, ry2, false));
    halves.r2f.setAttribute('d', arc(rx2, ry2, true));
    floor.setAttribute('cx', cx);
    floor.setAttribute('cy', cy + ry2 * 0.12);
    floor.setAttribute('rx', rx2 * 0.92);
    floor.setAttribute('ry', ry2 * 0.92);
    root.style.setProperty('--core-w', `${Math.max(2 * (rx1 - 34), 140)}px`);
    root.style.setProperty('--cy', `${cy}px`);
  }
  const ro = new ResizeObserver(measure);
  ro.observe(root);
  measure();

  let a0 = 0, a1 = 0, last = performance.now(), pointer = null, focused = null, pointerType = 'mouse', raf = 0;

  function setFocus(n) {
    if (focused === n) return;
    focused = n;
    for (const x of nodes) x.el.classList.toggle('on', x === n);
    if (!n) {
      focusBox.innerHTML = '<p class="hint">아이콘에 손가락이나 마우스를 가까이 대 보세요</p>';
      return;
    }
    const it = n.it;
    focusBox.innerHTML = `<div class="f-txt"><p class="f-name" style="color:${LINE_COLOR[it.id]}">${esc(it.name)}${it.status === 'frozen' ? ` <span class="f-gate">준비 중 · ${esc(it.gate || '')}</span>` : ''}</p><p class="f-line">${esc(it.line)}</p></div><button type="button" class="f-open" data-open="${it.id}">열기</button>`;
  }

  function frame(now) {
    const dt = Math.min(64, now - last);
    last = now;
    if (!reduce) {
      const k = focused ? 0 : pointer ? 0.25 : 1;
      a0 += (dt * k * 2 * Math.PI) / 90000;
      a1 -= (dt * k * 2 * Math.PI) / 150000;
    }
    let near = null;
    let nearD = Infinity;
    for (const n of nodes) {
      const a = n.phase + (n.ring ? a1 : a0);
      n.x = cx + (n.ring ? rx2 : rx1) * Math.cos(a);
      n.y = cy + (n.ring ? ry2 : ry1) * Math.sin(a);
      // 깊이: 아래(앞)는 크고 진하게, 위(뒤)는 작고 흐리게
      const depth = Math.sin(a);
      const ds = 0.8 + 0.2 * (depth + 1);
      let s = 1;
      if (pointer) {
        const d = Math.hypot(pointer.x - n.x, pointer.y - n.y);
        s = 1 + 0.8 * Math.max(0, 1 - d / 120);
        if (d < nearD) { nearD = d; near = n; }
      }
      if (n === focused) s = Math.max(s, 1.7);
      const lifted = s > 1.05;
      n.el.style.transform = `translate(${n.x.toFixed(1)}px,${n.y.toFixed(1)}px) translate(-50%,-50%) scale(${(s * ds).toFixed(3)})`;
      n.el.style.opacity = lifted ? '1' : (0.5 + 0.5 * ((depth + 1) / 2)).toFixed(2);
      n.el.style.zIndex = String(lifted ? 40 + Math.round(s * 10) : depth < 0 ? 2 + Math.round((depth + 1) * 3) : 12 + Math.round(depth * 6));
      n.el.classList.toggle('near', s > 1.3);
    }
    if (pointer && pointerType !== 'touch') setFocus(nearD < 64 ? near : focused && nearD < 90 ? focused : null);
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  const toLocal = (e) => {
    const r = root.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  root.addEventListener('pointerdown', (e) => {
    pointerType = e.pointerType;
    pointer = toLocal(e);
  });
  root.addEventListener('pointermove', (e) => {
    pointerType = e.pointerType;
    pointer = toLocal(e);
  });
  const liftTouch = (e) => {
    if (e.pointerType === 'touch') pointer = null;
  };
  root.addEventListener('pointerup', liftTouch);
  root.addEventListener('pointercancel', liftTouch);
  root.addEventListener('pointerleave', () => {
    pointer = null;
    if (pointerType !== 'touch') setFocus(null);
  });
  root.addEventListener('click', (e) => {
    const open = e.target.closest('[data-open]');
    if (open) return onOpen(open.dataset.open);
    const b = e.target.closest('.node');
    if (!b) {
      if (pointerType === 'touch') setFocus(null);
      return;
    }
    const n = nodes.find((x) => x.el === b);
    if (pointerType === 'touch' && focused !== n) {
      setFocus(n);
      return;
    }
    onOpen(n.it.id);
  });
  root.addEventListener('focusin', (e) => {
    const b = e.target.closest('.node');
    if (b) setFocus(nodes.find((x) => x.el === b));
  });

  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
  };
}
