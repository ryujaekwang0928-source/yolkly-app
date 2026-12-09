// 사업자 유형별 세금 루프(1년 동안 반복되는 신고·납부 일정)를 만든다.
// 금액은 계산하지 않는다. 언제, 무엇을, 누가 하는지만 보여준다(세무 판단 아님).

import { LEGAL_FORMS } from './facts.js';
import { shiftDeadline } from '../rules/holidays.js';

const pad = (n) => String(n).padStart(2, '0');
export const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

function dow(y, m, d) {
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
function lastDay(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
export function addMonths(y, m, k) {
  const t = y * 12 + (m - 1) + k;
  return { y: Math.floor(t / 12), m: (t % 12) + 1 };
}
export function shiftWeekend(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  const w = dt.getUTCDay();
  if (w === 6) dt.setUTCDate(d + 2);
  if (w === 0) dt.setUTCDate(d + 1);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), shifted: w === 0 || w === 6 };
}
export function thirdLastBankDay(y, m) {
  let d = lastDay(y, m);
  let count = 0;
  for (;;) {
    const w = dow(y, m, d);
    if (w !== 0 && w !== 6) {
      count += 1;
      if (count === 3) return d;
    }
    d -= 1;
  }
}
function parseIso(s) {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  return { y, m, d };
}

export const DEFAULT_TAX_PROFILE = {
  legalForm: null,
  foundedOn: null,
  advisor: true,
  vatPeriod: 'auto',
  priorYearVatCents: null,
  dauerfrist: false,
  employees: false,
  lstPeriod: 'auto',
  priorYearLstCents: null,
  prepay: { income: 'unknown', trade: 'unknown' },
};

// 부가세 신고 주기 판정. 판정 근거와 확실성을 함께 돌려준다.
export function resolveVatPeriod(profile, year) {
  if (profile.legalForm === 'klein') {
    return { period: 'none', why: '소규모사업자는 부가세 예정신고를 하지 않습니다.', facts: ['KLEIN'], certainty: 'rule' };
  }
  if (profile.vatPeriod === 'monthly' || profile.vatPeriod === 'quarterly') {
    return {
      period: profile.vatPeriod,
      why: '사장님(또는 세무사)이 직접 고른 주기입니다.',
      facts: ['VAT_PERIOD'],
      certainty: 'rule',
    };
  }
  const f = parseIso(profile.foundedOn);
  if (f && (year === f.y || year === f.y + 1)) {
    if (year >= 2027) {
      return {
        period: 'monthly',
        why: `창업한 해와 다음 해(${f.y}~${f.y + 1})에는 매달 신고합니다. 2021~2026년 예외가 끝났기 때문입니다.`,
        facts: ['VAT_FOUNDER'],
        certainty: 'check',
      };
    }
    return {
      period: 'quarterly',
      why: '2026년까지 창업한 해에는 예상 세액으로 주기를 정합니다. 금액을 몰라 분기로 가정했습니다.',
      facts: ['VAT_FOUNDER', 'VAT_PERIOD'],
      certainty: 'check',
    };
  }
  const prior = profile.priorYearVatCents;
  if (!Number.isFinite(prior)) {
    return {
      period: 'quarterly',
      why: '전년도 부가세 금액을 몰라 기본 주기(분기)로 가정했습니다.',
      facts: ['VAT_PERIOD'],
      certainty: 'check',
    };
  }
  if (prior > 900000) {
    return { period: 'monthly', why: '전년도 부가세가 9.000 €를 넘었습니다.', facts: ['VAT_PERIOD'], certainty: 'rule' };
  }
  if (prior > 200000) {
    return { period: 'quarterly', why: '전년도 부가세가 2.000~9.000 € 사이입니다.', facts: ['VAT_PERIOD'], certainty: 'rule' };
  }
  return {
    period: 'quarterly',
    why: '전년도 부가세가 2.000 € 이하라 세무서가 예정신고를 면제할 수도 있습니다. 면제 통지가 없으면 분기로 신고합니다.',
    facts: ['VAT_PERIOD'],
    certainty: 'check',
  };
}

export function resolvePayrollPeriod(profile) {
  if (!profile.employees) return { period: 'none' };
  if (['monthly', 'quarterly', 'annual'].includes(profile.lstPeriod)) {
    return { period: profile.lstPeriod, why: '직접 고른 주기입니다.', certainty: 'rule' };
  }
  const p = profile.priorYearLstCents;
  if (!Number.isFinite(p)) {
    return { period: 'monthly', why: '기본은 매달입니다. 전년도 금액이 작으면 분기·연 1회가 될 수 있습니다.', certainty: 'check' };
  }
  if (p > 500000) return { period: 'monthly', why: '전년도 근로소득세가 5.000 €를 넘었습니다.', certainty: 'rule' };
  if (p > 108000) return { period: 'quarterly', why: '전년도 근로소득세가 1.080~5.000 € 사이입니다.', certainty: 'rule' };
  return { period: 'annual', why: '전년도 근로소득세가 1.080 € 이하입니다.', certainty: 'rule' };
}

const MONTH = (m) => `${m}월`;

export function generateTaxLoop(profileIn, year) {
  const profile = { ...DEFAULT_TAX_PROFILE, ...profileIn, prepay: { ...DEFAULT_TAX_PROFILE.prepay, ...(profileIn && profileIn.prepay) } };
  const form = LEGAL_FORMS[profile.legalForm];
  if (!form) return { year, events: [], ready: false, warnings: [] };

  const founded = parseIso(profile.foundedOn);
  const foundedKey = founded ? founded.y * 12 + founded.m : -Infinity;
  const startsAfterFounding = (y, m) => y * 12 + m >= foundedKey; // 기간이 창업 달 이후에 끝나면 포함
  const events = [];
  const warnings = [];
  const filer = profile.advisor ? 'both' : 'owner';

  const push = (ev) => {
    const s = profile.state ? shiftDeadline(ev.y, ev.m, ev.d, profile.state, profile.city) : shiftWeekend(ev.y, ev.m, ev.d);
    if (s.y !== year) return;
    events.push({ ...ev, y: s.y, m: s.m, d: s.d, date: iso(s.y, s.m, s.d), shifted: s.shifted, holiday: s.holiday || null });
  };

  // 1) 부가세 예정신고
  const vatThisYear = resolveVatPeriod(profile, year);
  const lag = profile.dauerfrist ? 2 : 1;
  for (const py of [year - 1, year]) {
    const r = resolveVatPeriod(profile, py);
    if (r.period === 'monthly') {
      for (let m = 1; m <= 12; m += 1) {
        if (!startsAfterFounding(py, m)) continue;
        const due = addMonths(py, m, lag);
        push({
          id: `vat-${py}-${pad(m)}`, y: due.y, m: due.m, d: 10, group: 'vat', kind: 'file-pay', who: filer,
          title: `부가세 신고·납부 (${py === year ? '' : py + '년 '}${MONTH(m)}분)`,
          de: 'Umsatzsteuer-Voranmeldung', certainty: r.certainty,
          facts: [...r.facts, 'VAT_DUE', ...(profile.dauerfrist ? ['VAT_DAUER'] : [])],
        });
      }
    } else if (r.period === 'quarterly') {
      for (let q = 1; q <= 4; q += 1) {
        if (!startsAfterFounding(py, q * 3)) continue;
        const due = addMonths(py, q * 3, lag);
        push({
          id: `vat-${py}-q${q}`, y: due.y, m: due.m, d: 10, group: 'vat', kind: 'file-pay', who: filer,
          title: `부가세 신고·납부 (${py === year ? '' : py + '년 '}${q}분기)`,
          de: 'Umsatzsteuer-Voranmeldung', certainty: r.certainty,
          facts: [...r.facts, 'VAT_DUE', ...(profile.dauerfrist ? ['VAT_DAUER'] : [])],
        });
      }
    }
  }
  if (profile.dauerfrist && vatThisYear.period === 'monthly') {
    const firstDue = founded && founded.y === year ? addMonths(founded.y, founded.m, 1) : { y: year, m: 2 };
    push({
      id: `vat-sonder-${year}`, y: firstDue.y, m: firstDue.m, d: 10, group: 'vat', kind: 'file-pay', who: filer,
      title: '기한 연장 신청 + 특별 선납금', de: 'Dauerfristverlängerung / Sondervorauszahlung',
      certainty: 'check', facts: ['VAT_DAUER'],
    });
  }
  if (vatThisYear.facts.includes('VAT_FOUNDER') && vatThisYear.period === 'monthly') {
    warnings.push({ fact: 'VAT_FOUNDER', text: '새로 연 가게라 올해는 부가세를 매달 신고합니다. 법이 연장되면 분기로 바뀔 수 있습니다.' });
  }

  // 2) 소득세·법인세 선납
  const incomeDe = form.incomeTax === 'kst' ? 'Körperschaftsteuer-Vorauszahlung' : 'Einkommensteuer-Vorauszahlung';
  const incomeKo = form.incomeTax === 'kst' ? '법인세 선납' : '소득세 선납';
  if (profile.prepay.income !== 'no') {
    for (const m of [3, 6, 9, 12]) {
      if (!startsAfterFounding(year, m)) continue;
      push({
        id: `income-${year}-${m}`, y: year, m, d: 10, group: 'income', kind: 'pay', who: 'owner',
        title: profile.legalForm === 'gbr' ? `${incomeKo} (동업자 각자)` : incomeKo,
        de: incomeDe, certainty: profile.prepay.income === 'yes' ? 'rule' : 'depends', facts: ['PREPAY_INCOME'],
      });
    }
  }

  // 3) 영업세 선납 (식당은 영업(Gewerbe)이다)
  if (profile.prepay.trade !== 'no') {
    for (const m of [2, 5, 8, 11]) {
      if (!startsAfterFounding(year, m)) continue;
      push({
        id: `trade-${year}-${m}`, y: year, m, d: 15, group: 'trade', kind: 'pay', who: 'owner',
        title: '영업세 선납 (시에 납부)', de: 'Gewerbesteuer-Vorauszahlung',
        certainty: profile.prepay.trade === 'yes' ? 'rule' : 'depends', facts: ['PREPAY_TRADE'],
      });
    }
  }

  // 4) 직원이 있으면: 근로소득세 원천신고 + 사회보험료
  const lst = resolvePayrollPeriod(profile);
  if (lst.period !== 'none') {
    const periods = [];
    if (lst.period === 'monthly') {
      for (let k = -1; k < 11; k += 1) periods.push({ ...addMonths(year, 1, k), span: 1 });
    } else if (lst.period === 'quarterly') {
      periods.push({ y: year - 1, m: 12, span: 3 }, { y: year, m: 3, span: 3 }, { y: year, m: 6, span: 3 }, { y: year, m: 9, span: 3 });
    } else {
      periods.push({ y: year - 1, m: 12, span: 12 });
    }
    for (const p of periods) {
      if (!startsAfterFounding(p.y, p.m)) continue;
      const due = addMonths(p.y, p.m, 1);
      const label = p.span === 1 ? `${p.y === year ? '' : p.y + '년 '}${MONTH(p.m)}분` : p.span === 3 ? `${p.y === year ? '' : p.y + '년 '}${p.m / 3}분기` : `${p.y}년분`;
      push({
        id: `lst-${p.y}-${pad(p.m)}`, y: due.y, m: due.m, d: 10, group: 'payroll', kind: 'file-pay', who: filer,
        title: `근로소득세 원천신고 (${label})`, de: 'Lohnsteuer-Anmeldung', certainty: lst.certainty, facts: ['PAYROLL_TAX'],
      });
    }
    for (let m = 1; m <= 12; m += 1) {
      if (!startsAfterFounding(year, m)) continue;
      events.push({
        id: `sv-${year}-${pad(m)}`, y: year, m, d: thirdLastBankDay(year, m), date: iso(year, m, thirdLastBankDay(year, m)),
        shifted: false, group: 'social', kind: 'pay', who: profile.advisor ? 'both' : 'owner',
        title: `사회보험료 납부 (${MONTH(m)}분)`, de: 'Sozialversicherungsbeiträge', certainty: 'rule', facts: ['SOCIAL_SECURITY'],
      });
    }
  }

  // 5) 연간 신고 (작년 것 또는 재작년 것)
  const taxYear = profile.advisor ? year - 2 : year - 1;
  if (!founded || taxYear >= founded.y) {
    const items = {
      klein: ['소득세', '영업세'],
      einzel: ['소득세', '영업세', '부가세'],
      gbr: ['이익 확정 신고', '영업세', '부가세'],
      gmbh: ['법인세', '영업세', '부가세'],
    }[profile.legalForm];
    const due = profile.advisor ? { y: year, m: 2, d: lastDay(year, 2) } : { y: year, m: 7, d: 31 };
    push({
      id: `annual-${taxYear}`, ...due, group: 'annual', kind: 'file', who: profile.advisor ? 'advisor' : 'owner',
      title: `${taxYear}년분 연간 신고 (${items.join('·')})`, de: 'Jahressteuererklärungen',
      certainty: profile.legalForm === 'klein' ? 'check' : 'rule', facts: ['ANNUAL_DEADLINE', 'LATE_FILING'],
      note: profile.legalForm === 'klein' ? '부가세 연간 신고가 필요한지는 세무사에게 확인하세요.' : profile.legalForm === 'gbr' ? '동업자 각자의 소득세 신고는 따로 합니다.' : null,
    });
  }

  events.sort((a, b) => a.date.localeCompare(b.date) || a.group.localeCompare(b.group));
  if (profile.state) warnings.push({ fact: 'HOLIDAYS', text: '토·일요일과 이 주의 법정 공휴일이면 다음 평일로 미뤘습니다. 일부 동네만 쉬는 날은 넣지 않았습니다.' });
  else warnings.push({ fact: 'HOLIDAYS', text: '가게가 있는 주를 고르지 않아 토·일요일만 다음 평일로 미뤘습니다. 주를 고르면 공휴일도 반영합니다.' });
  return { year, events, ready: true, vat: vatThisYear, payroll: lst, warnings, form };
}

export function upcomingEvents(profile, todayIso) {
  const y = Number(todayIso.slice(0, 4));
  return [...generateTaxLoop(profile, y).events, ...generateTaxLoop(profile, y + 1).events].filter((e) => e.date >= todayIso);
}

export function nextEvents(events, todayIso, n = 3) {
  return events.filter((e) => e.date >= todayIso).slice(0, n);
}
