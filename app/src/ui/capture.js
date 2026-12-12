// 무타자 입력의 화면 쪽: 사진 압축(영수증 읽기 좋게)·녹음.
// - 사진: 가로 최대 1400px, 흑백 + 대비 늘리기(밝기 분포의 2~98%를 0~255로), JPEG 250KB 이하.
//   원본보다 작고 글자는 또렷하게: 서버가 증빙 원본으로 보관하고 AI가 읽는 것이 이 사진이다.
// - 녹음: 휴대폰이 지원하는 형식(webm/opus, iPhone은 mp4)으로 최대 60초.
// 픽셀 계산은 순수 함수로 두어 테스트한다.

export const PHOTO_MAX_W = 1400;
export const PHOTO_MAX_BYTES = 250 * 1024;
export const VOICE_MAX_MS = 60000;

export function fitSize(w, h, maxW = PHOTO_MAX_W) {
  if (!(w > 0 && h > 0)) return { w: 0, h: 0 };
  if (w <= maxW) return { w: Math.round(w), h: Math.round(h) };
  return { w: maxW, h: Math.round((h * maxW) / w) };
}

// 밝기 → 0~255 늘리기 표 (어두운 2%·밝은 2%는 끝으로 붙인다). 고른 사진이면 그대로.
export function contrastLut(hist, clip = 0.02) {
  const total = hist.reduce((a, b) => a + b, 0);
  const lut = new Uint8ClampedArray(256);
  if (!total) { for (let i = 0; i < 256; i += 1) lut[i] = i; return lut; }
  let lo = 0; let hi = 255; let acc = 0;
  for (let i = 0; i < 256; i += 1) { acc += hist[i]; if (acc > total * clip) { lo = i; break; } }
  acc = 0;
  for (let i = 255; i >= 0; i -= 1) { acc += hist[i]; if (acc > total * clip) { hi = i; break; } }
  if (hi - lo < 16) { for (let i = 0; i < 256; i += 1) lut[i] = i; return lut; } // 거의 한 색이면 손대지 않는다
  for (let i = 0; i < 256; i += 1) lut[i] = Math.round(((i - lo) * 255) / (hi - lo));
  return lut;
}

// RGBA 픽셀 → 흑백 + 대비 (제자리)
export function grayContrast(px) {
  const hist = new Array(256).fill(0);
  const y = new Uint8ClampedArray(px.length / 4);
  for (let i = 0, j = 0; i < px.length; i += 4, j += 1) {
    const v = Math.round(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]);
    y[j] = v; hist[v] += 1;
  }
  const lut = contrastLut(hist);
  for (let i = 0, j = 0; i < px.length; i += 4, j += 1) { const v = lut[y[j]]; px[i] = v; px[i + 1] = v; px[i + 2] = v; }
  return px;
}

// 품질을 내리고, 그래도 크면 크기를 줄인다 (글자가 뭉개지기 전에 멈춘다)
export const QUALITY_STEPS = [0.82, 0.74, 0.66, 0.58, 0.5];
export const SCALE_STEPS = [1, 0.85, 0.72, 0.6];

const blobToB64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = no; r.readAsDataURL(blob); });

// 사진 열기: createImageBitmap(방향 옵션) → 옵션 없이 → <img> 순서로. 셋 다 안 되면 'photo' 오류(화면은 안내만, 멈추지 않음)
export async function loadImage(file) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* 옵션을 모르는 Safari */ }
    try { return await createImageBitmap(file); } catch { /* 아래 */ }
  }
  if (typeof Image !== 'function' || typeof URL === 'undefined') throw Object.assign(new Error('photo'), { code: 'photo' });
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('photo')); i.src = url; });
    return { width: img.naturalWidth, height: img.naturalHeight, src: img, close() {} };
  } catch { throw Object.assign(new Error('photo'), { code: 'photo' }); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

export async function compressPhoto(file, { maxW = PHOTO_MAX_W, maxBytes = PHOTO_MAX_BYTES } = {}) {
  const bmp = await loadImage(file);
  if (!(bmp.width > 0 && bmp.height > 0)) throw Object.assign(new Error('photo'), { code: 'photo' });
  const base = fitSize(bmp.width, bmp.height, maxW);
  let best = null;
  for (const sc of SCALE_STEPS) {
    const w = Math.max(1, Math.round(base.w * sc));
    const h = Math.max(1, Math.round(base.h * sc));
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true });
    if (!g) throw Object.assign(new Error('photo'), { code: 'photo' });
    g.drawImage(bmp.src || bmp, 0, 0, w, h);
    const img = g.getImageData(0, 0, w, h);
    grayContrast(img.data);
    g.putImageData(img, 0, 0);
    for (const q of QUALITY_STEPS) {
      const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', q));
      if (!blob) continue;
      best = { blob, w, h, q };
      if (blob.size <= maxBytes) { bmp.close && bmp.close(); return { mime: 'image/jpeg', data: await blobToB64(blob), bytes: blob.size, width: w, height: h }; }
    }
  }
  bmp.close && bmp.close();
  if (!best) throw Object.assign(new Error('photo'), { code: 'photo' });
  throw Object.assign(new Error('too-big'), { code: 'too-big' });
}

// iPhone Safari는 webm을 못 쓰는 버전이 있다 → mp4(AAC)·aac를 차례로. 지원 여부는 MediaRecorder.isTypeSupported로 묻는다
export const AUDIO_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/aac', 'audio/ogg;codecs=opus'];
export function pickAudioType(isSupported) {
  for (const t of AUDIO_CANDIDATES) { try { if (isSupported(t)) return t; } catch { /* 묻는 것 자체가 실패하면 다음 */ } }
  return '';
}
export const canRecord = () => typeof window !== 'undefined' && typeof window.MediaRecorder === 'function' && Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

// 녹음 시작 → { stop(): Promise<{ mime, data, ms }>, cancel() }. 60초가 지나면 저절로 멈춘다.
export async function startRecording({ maxMs = VOICE_MAX_MS, onAutoStop = () => {} } = {}) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  const type = pickAudioType((t) => window.MediaRecorder.isTypeSupported(t));
  const rec = new window.MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
  const chunks = [];
  const t0 = Date.now();
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const done = new Promise((ok) => { rec.onstop = () => ok(); });
  rec.start(1000);
  const timer = setTimeout(() => { if (rec.state === 'recording') { rec.stop(); onAutoStop(); } }, maxMs);
  const finish = async () => {
    clearTimeout(timer);
    if (rec.state === 'recording') rec.stop();
    await done;
    stream.getTracks().forEach((t) => t.stop());
  };
  return {
    async stop() {
      await finish();
      const blob = new Blob(chunks, { type: (rec.mimeType || type || 'audio/webm') });
      return { mime: (blob.type || 'audio/webm').split(';')[0], data: await blobToB64(blob), ms: Date.now() - t0 };
    },
    async cancel() { await finish(); },
  };
}
