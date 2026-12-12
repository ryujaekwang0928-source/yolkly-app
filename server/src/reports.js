// 바깥으로 꺼내는 기록 3종 (독일 기관·세무사가 받는 모양, 독일어)
//  1) 위생: 냉장·냉동 온도 기록 (Temperaturkontrolle, Eigenkontrolle nach VO (EG) 852/2004 · HACCP)
//  2) 근무시간: Arbeitszeitnachweis (§ 17 MiLoG: Beginn, Ende, Dauer der täglichen Arbeitszeit)
//  3) 세무사 월간 묶음: Monatsübersicht für die Steuerberatung (Einkäufe laut Belegen, Kassenzählungen, Arbeitsstunden je Person)
// 숫자는 가게 기록에서 그대로 옮긴다. 없는 값은 지어내지 않고 '—'와 안내로 둔다.
// 인쇄용 HTML(→ PDF 저장)과 CSV(엑셀·세무사 프로그램용) 두 가지.
import { LIMIT } from '../../app/src/rhythm/rituals.js';

const TZ = 'Europe/Berlin';
const fmtD = new Intl.DateTimeFormat('de-DE', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const fmtT = new Intl.DateTimeFormat('de-DE', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
const fmtYmd = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const DOW = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
export const localDay = (iso) => fmtYmd.format(new Date(iso));
const dateDe = (ymd) => `${ymd.slice(8, 10)}.${ymd.slice(5, 7)}.${ymd.slice(0, 4)}`;
const timeDe = (iso) => (iso ? fmtT.format(new Date(iso)) : '');
const dec = (n, d = 2) => (Number.isFinite(n) ? n.toFixed(d).replace('.', ',') : '—');
const eur = (c) => (Number.isFinite(c) ? dec(c / 100) : '—');
const hrs = (h) => (Number.isFinite(h) ? dec(h, 2) : '—');
export const shopTitle = (n) => String(n || '').replace(/\s*[(（][^)）]*[)）]\s*/g, ' ').trim();
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export const okMonth = (m) => MONTH.test(String(m || ''));
const monthName = (m) => new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-15T12:00:00Z`));
const lastDay = (m) => { const [y, mo] = m.split('-').map(Number); return `${m}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, '0')}`; };
const inMonth = (ymd, m) => String(ymd).slice(0, 7) === m;
const nameOf = (s, key, fallback = '') => ((s.team || []).find((t) => t.id === key) || {}).name || fallback || '—';

function header(s, title, m) {
  const p = s.profile || {}; const b = p.biz || {};
  return { title, period: monthName(m), shop: shopTitle(p.shopName) || 'Betrieb', address: [b.street, [b.zip, b.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') };
}

// ── 1) 위생 온도 기록 ──
export function hygieneReport(s, m, items = s.hygiene || []) {
  const rows = items.filter((x) => x.at && inMonth(localDay(x.at), m)).sort((a, b) => a.at.localeCompare(b.at)).map((x) => {
    const lim = x.kind === 'freezer' ? LIMIT.freezer : LIMIT.fridge;
    return [dateDe(localDay(x.at)), timeDe(x.at), x.device || '—', x.kind === 'freezer' ? 'Tiefkühl' : 'Kühl', `≤ ${dec(lim, 0)} °C`, `${dec(x.temp, 1)} °C`, x.ok === false ? 'nein' : x.ok === true ? 'ja' : '—', x.action || (x.ok === false ? '— (keine Maßnahme eingetragen)' : ''), x.by || '—'];
  });
  const bad = rows.filter((r) => r[6] === 'nein').length;
  const days = new Set(rows.map((r) => r[0])).size;
  return { ...header(s, 'Temperaturkontrolle Kühl- und Tiefkühlgeräte', m), kind: 'hygiene',
    sections: [{ heading: 'Messungen', columns: ['Datum', 'Uhrzeit', 'Gerät', 'Art', 'Soll', 'Ist', 'i. O.', 'Korrekturmaßnahme', 'Kontrolliert von'], rows }],
    summary: [`${rows.length} Messungen an ${days} Tagen`, `${bad} Abweichung(en)`],
    notes: ['Eigenkontrolle nach VO (EG) Nr. 852/2004 (HACCP). Grenzwerte: Kühlung ≤ 7 °C, Tiefkühlung ≤ −18 °C (betriebliche Vorgabe – bei abweichenden Produktvorgaben gilt die strengere).', 'Erfasst beim Öffnen bzw. bei der Warenannahme in Yolkly. Jede Änderung ist im versiegelten Änderungsverlauf nachvollziehbar.'],
    signatures: ['Verantwortliche Person'] };
}

// ── 2) 근무시간 기록 ──
export function hoursReport(s, m, items = s.shifts || [], memberKey = null) {
  const people = new Map();
  for (const x of items) {
    if (!x.start || !inMonth(localDay(x.start), m)) continue;
    if (memberKey && x.memberId !== memberKey) continue;
    const k = x.memberId || x.name;
    if (!people.has(k)) people.set(k, []);
    people.get(k).push(x);
  }
  const sections = [...people.entries()].sort((a, b) => nameOf(s, a[0], a[1][0].name).localeCompare(nameOf(s, b[0], b[1][0].name))).map(([k, list]) => {
    const t = (s.team || []).find((x) => x.id === k) || {};
    let sum = 0; let open = 0;
    const rows = list.sort((a, b) => a.start.localeCompare(b.start)).map((x) => {
      const h = x.end ? Math.max(0, (Date.parse(x.end) - Date.parse(x.start)) / 3600e3) : null;
      if (h === null) open += 1; else sum += h;
      const d = localDay(x.start);
      return [`${DOW[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${dateDe(d)}`, timeDe(x.start), x.end ? timeDe(x.end) : 'offen', '', hrs(h)];
    });
    return { heading: `${nameOf(s, k, list[0].name)}${t.minijob ? ' · Minijob' : ''}`, columns: ['Tag', 'Beginn', 'Ende', 'Pause (Min.)', 'Dauer (Std.)'], rows, foot: ['Summe', '', '', '', hrs(sum)], extra: open ? `${open} Schicht(en) ohne Ende – bitte nachtragen.` : '' };
  });
  return { ...header(s, 'Arbeitszeitnachweis', m), kind: 'hours', sections,
    summary: [`${sections.length} Person(en)`, `${sections.reduce((a, x) => a + x.rows.length, 0)} Schichten`],
    notes: ['Aufzeichnung nach § 17 Mindestlohngesetz (MiLoG): Beginn, Ende und Dauer der täglichen Arbeitszeit, spätestens bis zum Ablauf des siebten auf den Arbeitstag folgenden Kalendertages; Aufbewahrung mindestens zwei Jahre.', 'Quelle: Ein- und Ausstempeln in Yolkly („Dienst beginnen“/„Feierabend“). Pausen werden in Yolkly nicht erfasst – bitte in der Spalte „Pause“ ergänzen; die Dauer ist die Zeit zwischen Beginn und Ende.', 'Geplante, aber nicht gestempelte Schichten sind nicht enthalten.'],
    signatures: ['Arbeitnehmer/in', 'Arbeitgeber/in'] };
}

// ── 3) 세무사 월간 묶음 ──
export function monthReport(s, m, { shifts = s.shifts || [], cash = s.cash || [] } = {}) {
  // 금액은 기록에 저장된 세전·세금·총액 그대로 (옛 기록은 normalize가 총액·세율에서 채움). 취소 전표·크레딧 노트는 마이너스 줄.
  const amt = (p) => {
    const g = Number.isFinite(p.grossAmount) ? p.grossAmount : p.grossCents;
    const n = Number.isFinite(p.netAmount) ? p.netAmount : Math.round(g / (1 + p.vatRate));
    return { g, n, v: g - n };
  };
  const buys = [];
  const deposits = [];
  for (const i of s.ingredients || []) {
    for (const p of i.purchases || []) {
      if (!inMonth(p.date, m) || !Number.isFinite(p.grossAmount ?? p.grossCents)) continue;
      ((p.entryType || 'purchase') === 'pfand' ? deposits : buys).push({ i, p });
    }
  }
  const byDate = (a, b) => a.p.date.localeCompare(b.p.date);
  buys.sort(byDate);
  deposits.sort(byDate);
  const byId = new Map((s.ingredients || []).flatMap((i) => i.purchases || []).map((p) => [p.id, p]));
  const kindNote = (p) => [
    p.stornoOf ? `Storno zu ${byId.get(p.stornoOf) ? dateDe(byId.get(p.stornoOf).date) : 'früherem Eintrag'}` : '',
    p.entryType === 'credit_note' ? 'Gutschrift' : '',
    p.inv ? `Rg. ${p.inv}` : '',
    p.note && !p.stornoOf ? p.note : '',
  ].filter(Boolean).join(' · ');
  const qtyOf = (p) => (Number.isFinite(p.packQty) ? `${dec(p.packQty, p.packQty % 1 ? 2 : 0)} ${p.packUnit}` : '—');
  const byRate = new Map();
  const buyRows = buys.map(({ i, p }) => {
    const a = amt(p);
    const r = byRate.get(p.vatRate) || { g: 0, n: 0 }; r.g += a.g; r.n += a.n; byRate.set(p.vatRate, r);
    return [dateDe(p.date), i.de || i.name, qtyOf(p), `${Math.round(p.vatRate * 100)} %`, eur(a.n), eur(a.v), eur(a.g), kindNote(p)];
  });
  const dep = { g: 0, n: 0 };
  const depRows = deposits.map(({ i, p }) => {
    const a = amt(p);
    dep.g += a.g; dep.n += a.n;
    return [dateDe(p.date), i.de || i.name, qtyOf(p), `${Math.round(p.vatRate * 100)} %`, eur(a.n), eur(a.v), eur(a.g), kindNote(p)];
  });
  // Z 합계는 카드 포함 전체 매출이라 현금과 빼지 않는다 (차이를 지어내지 않음)
  const cashRows = cash.filter((c) => inMonth(c.day, m)).sort((a, b) => a.day.localeCompare(b.day) || String(a.at).localeCompare(String(b.at))).map((c) => [dateDe(c.day), eur(c.countedCents), eur(c.zCents), c.stornoOf ? `${c.by || '—'} (Storno/Korrektur)` : c.by || '—']);
  const hrsRep = hoursReport(s, m, shifts);
  const staffRows = hrsRep.sections.map((x) => [x.heading, String(x.rows.length), x.foot[4]]);
  return { ...header(s, 'Monatsübersicht für die Steuerberatung', m), kind: 'month',
    sections: [
      { heading: 'Einkäufe laut erfassten Belegen', columns: ['Datum', 'Artikel', 'Menge', 'USt-Satz', 'Netto (€)', 'USt (€)', 'Brutto (€)', 'Notiz'], rows: buyRows,
        foot: ['Summe', '', '', '', eur([...byRate.values()].reduce((a, r) => a + r.n, 0)), eur([...byRate.values()].reduce((a, r) => a + r.g - r.n, 0)), eur([...byRate.values()].reduce((a, r) => a + r.g, 0)), ''],
        extra: [...byRate.entries()].sort().map(([rate, r]) => `${Math.round(rate * 100)} %: netto ${eur(r.n)} €, USt ${eur(r.g - r.n)} €, brutto ${eur(r.g)} €`).join(' · ') },
      ...(depRows.length ? [{ heading: 'Pfand (Kaution, kein Wareneinsatz)', columns: ['Datum', 'Artikel', 'Menge', 'USt-Satz', 'Netto (€)', 'USt (€)', 'Brutto (€)', 'Notiz'], rows: depRows,
        foot: ['Summe Pfand', '', '', '', eur(dep.n), eur(dep.g - dep.n), eur(dep.g), ''],
        extra: 'Pfandbeträge sind getrennt von den Einkäufen ausgewiesen und gehen nicht in die Wareneinsatz- bzw. Rezepturkosten ein. Rückgaben erscheinen als negative Beträge.' }] : []),
      { heading: 'Kassenzählungen (Tagesabschluss)', columns: ['Tag', 'Bargeld gezählt (€)', 'Z-Bon Gesamtumsatz laut Kasse (€)', 'Gezählt von'], rows: cashRows, extra: 'Der Z-Bon-Betrag enthält alle Zahlarten (auch Karte) und ist deshalb nicht mit dem gezählten Bargeld vergleichbar.' },
      { heading: 'Arbeitsstunden je Person (für die Lohnabrechnung)', columns: ['Person', 'Schichten', 'Stunden'], rows: staffRows },
    ],
    summary: [`${buyRows.length} Einkaufsbelege`, ...(depRows.length ? [`${depRows.length} Pfandposten`] : []), `${cashRows.length} Kassenzählungen`, `${staffRows.length} Person(en) mit Arbeitszeit`],
    notes: ['Keine Buchführung und kein Kassenbuch im Sinne der GoBD – Übersicht zur Vorbereitung. Originalbelege, Kassenberichte und Z-Bons bitte wie gewohnt aufbewahren und übergeben.', 'Netto/USt stammen aus der E-Rechnung, sonst aus dem Bruttobetrag und dem erfassten Steuersatz berechnet (auf Cent gerundet).', 'Korrekturen werden nicht überschrieben: Ein Storno (negativer Betrag) hebt den ursprünglichen Eintrag auf, danach folgt ggf. der berichtigte Eintrag.', 'Einzelheiten zu den Arbeitszeiten: separater Arbeitszeitnachweis.'],
    signatures: [] };
}

// ── 출력 ──
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const csvCell = (v) => { const t = String(v ?? ''); return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
export function toCsv(rep) {
  const lines = [[rep.title], [rep.shop, rep.address], [`Zeitraum: ${rep.period}`], []];
  for (const sec of rep.sections) {
    lines.push([sec.heading], sec.columns, ...sec.rows);
    if (sec.foot) lines.push(sec.foot);
    lines.push([]);
  }
  return `﻿${lines.map((l) => l.map(csvCell).join(';')).join('\r\n')}\r\n`;
}
// 앱 밖 문서에서 늘 앱으로 돌아오는 길: 이전 화면이 앱이면 뒤로, 새 창이면 앱 화면으로 연다
export const BACK_ROUTES = ['records', 'me', 'now', 'shop'];
export const backRoute = (r) => (BACK_ROUTES.includes(r) ? r : 'records');
export const BACK_SCRIPT = `function ykBack(e){try{if(history.length>1&&document.referrer&&new URL(document.referrer).origin===location.origin){e.preventDefault();history.back();}}catch(x){}}
async function ykCsv(e){e.preventDefault();var a=e.currentTarget,u=a.href,m=document.getElementById('yk-msg');try{var r=await fetch(u,{credentials:'same-origin'});if(!r.ok)throw new Error(String(r.status));var b=await r.blob();var cd=r.headers.get('Content-Disposition')||'';var n=(cd.match(/filename="([^"]+)"/)||[])[1]||'yolkly.csv';var f=typeof File==='function'?new File([b],n,{type:'text/csv'}):null;if(f&&navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]});}catch(x){if(!x||x.name!=='AbortError')throw x;}return;}var o=URL.createObjectURL(b),d=document.createElement('a');d.href=o;d.download=n;document.body.appendChild(d);d.click();setTimeout(function(){URL.revokeObjectURL(o);d.remove();},1500);}catch(x){if(m)m.textContent='CSV konnte nicht geladen werden · CSV를 받지 못했어요';}}`;
export function toHtml(rep, { generatedAt = new Date().toISOString(), ledgerOk = null, back = 'records' } = {}) {
  const tbl = (sec) => `<h2>${esc(sec.heading)}</h2>${sec.rows.length ? `<table><thead><tr>${sec.columns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${sec.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>${sec.foot ? `<tfoot><tr>${sec.foot.map((c) => `<td>${esc(c)}</td>`).join('')}</tr></tfoot>` : ''}</table>` : '<p class="empty">Keine Einträge in diesem Zeitraum.</p>'}${sec.extra ? `<p class="small">${esc(sec.extra)}</p>` : ''}`;
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(rep.title)} · ${esc(rep.period)} · ${esc(rep.shop)}</title>
<style>@page{size:A4;margin:14mm}body{font:12px/1.45 -apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#111;margin:0;padding:16px;max-width:900px}
header{border-bottom:2px solid #111;padding-bottom:8px;margin-bottom:12px}h1{font-size:18px;margin:0}h2{font-size:14px;margin:18px 0 6px}.meta{color:#444}
table{border-collapse:collapse;width:100%;font-size:11px}th,td{border:1px solid #bbb;padding:4px 6px;text-align:left;vertical-align:top}th{background:#f2f2f2}tfoot td{font-weight:700;background:#fafafa}
.small{font-size:11px;color:#444}.empty{color:#666;font-style:italic}.sum{margin:6px 0}.sig{display:flex;gap:40px;margin-top:36px}.sig div{flex:1;border-top:1px solid #111;padding-top:4px;font-size:11px}
.bar{position:sticky;top:0;background:#fff;padding:8px 0;margin-bottom:8px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;z-index:2}.bar .home{font-weight:700}#yk-msg{font-size:12px;color:#a00}.bar button,.bar a{font:inherit;font-size:13px;padding:8px 12px;border:1px solid #111;border-radius:8px;background:#111;color:#fff;text-decoration:none}.bar a{background:#fff;color:#111}
@media print{.bar{display:none}body{padding:0}}</style></head><body>
<div class="bar"><a class="home" href="/#${backRoute(back)}" onclick="ykBack(event)">← Yolkly · 앱으로</a><button type="button" onclick="window.print()">Drucken / als PDF</button><a href="?${esc(new URLSearchParams({ month: rep.monthKey || '', format: 'csv', ...(rep.member ? { member: rep.member } : {}) }))}" onclick="ykCsv(event)">CSV</a><span id="yk-msg" role="status"></span></div>
<script>${BACK_SCRIPT}</script>
<header><h1>${esc(rep.title)}</h1><div class="meta"><b>${esc(rep.shop)}</b>${rep.address ? ` · ${esc(rep.address)}` : ''}<br>Zeitraum: ${esc(rep.period)}</div></header>
<p class="sum">${rep.summary.map(esc).join(' · ')}</p>
${rep.sections.map(tbl).join('')}
<h2>Hinweise</h2><ul class="small">${rep.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
${rep.signatures.length ? `<div class="sig">${rep.signatures.map((s) => `<div>Datum, Unterschrift ${esc(s)}</div>`).join('')}</div>` : ''}
<p class="small" style="margin-top:24px">Erstellt am ${esc(fmtD.format(new Date(generatedAt)))} ${esc(timeDe(generatedAt))} Uhr mit Yolkly aus den Aufzeichnungen des Betriebs.${ledgerOk === true ? ' Änderungsverlauf geprüft: unverändert.' : ledgerOk === false ? ' Achtung: Änderungsverlauf konnte nicht bestätigt werden.' : ''}</p>
</body></html>`;
}
export { lastDay };
