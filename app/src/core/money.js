// 금액은 센트 정수로 저장한다. 표시는 독일식(12,40 €).

export function parseEuro(input) {
  if (input === null || input === undefined) return null;
  let s = String(input).trim().replace(/[€\s]/g, '');
  if (s === '') return null;
  // 1.234,50 → 1234,50 (천 단위 점 제거)
  s = s.replace(/\.(?=\d{3}(?:\D|$))/g, '');
  s = s.replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Math.round(parseFloat(s) * 100);
}

export function parseNumber(input) {
  if (input === null || input === undefined) return null;
  const s = String(input).trim().replace(/\s/g, '').replace(',', '.');
  if (s === '' || !/^-?\d+(\.\d+)?$/.test(s)) return null;
  return parseFloat(s);
}

const EUR = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });

export function formatEuro(cents) {
  if (cents === null || cents === undefined || !Number.isFinite(cents)) return '—';
  return EUR.format(Math.round(cents) / 100);
}

export function formatPct(ratio, digits = 0) {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) return '—';
  return (ratio * 100).toFixed(digits).replace('.', ',') + ' %';
}

export function formatNum(n, digits = 0) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return n.toLocaleString('de-DE', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}
