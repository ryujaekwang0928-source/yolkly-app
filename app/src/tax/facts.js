// 세금 루프가 기대는 사실들. 모든 일정은 여기 있는 사실 id를 근거로 단다.
// checked: 이 출처를 마지막으로 확인한 날. 법이 바뀌면 이 파일만 고친다.

export const CHECKED = '2026-12-04';

export const FACTS = {
  VAT_PERIOD: {
    title: '부가세 예정신고 주기',
    text: '전년도 부가세가 9.000 € 넘으면 매달, 2.000 € 넘고 9.000 € 이하면 분기마다 신고한다. 2.000 € 이하면 세무서가 예정신고를 면제할 수 있다.',
    source: 'Bremen 시 행정 안내 — Umsatzsteuer voranmelden',
    url: 'https://www.service.bremen.de/dienstleistungen/umsatzsteuer-voranmelden-195702',
  },
  VAT_DUE: {
    title: '부가세 신고·납부 기한',
    text: '신고와 납부는 기간이 끝난 다음 달 10일까지다. 그날이 토·일요일이면 다음 평일까지다.',
    source: '연방경제부 창업 플랫폼 — Umsatzsteuervoranmeldung',
    url: 'https://gruenderplattform.de/unternehmen-gruenden/umsatzsteuervoranmeldung',
  },
  VAT_DAUER: {
    title: '기한 연장(Dauerfristverlängerung)',
    text: '신청하면 신고·납부 기한이 한 달 늦춰진다. 매달 신고하는 가게는 연장을 받으려면 특별 선납금(Sondervorauszahlung)을 내야 한다.',
    source: 'Bremen 시 행정 안내 — Umsatzsteuer voranmelden',
    url: 'https://www.service.bremen.de/dienstleistungen/umsatzsteuer-voranmelden-195702',
  },
  VAT_FOUNDER: {
    title: '새로 연 가게의 부가세 주기',
    text: '원래 법은 창업한 해와 다음 해에 매달 신고하게 한다. 이 규칙은 2021~2026년에만 멈춰 있었다. 2026년 10월 기준 연장은 정해지지 않았으므로, 2027년부터 창업하면 창업 연도와 다음 해에 매달 신고한다.',
    source: 'NRW 주 재무청 — Umsatzsteuer-Voranmeldungen / fideus.de (2026-10 기준 해설)',
    url: 'https://www.finanzamt.nrw.de/steuerinfos/unternehmen/umsatzsteuer/umsatzsteuer-voranmeldungen',
    url2: 'https://www.fideus.de/wissen/umsatzsteuervoranmeldung-gmbh',
    caution: '법이 연장되면 바뀐다. 세무사에게 확인하세요.',
  },
  KLEIN: {
    title: '소규모사업자(Kleinunternehmer)',
    text: '전년도 매출이 25.000 € 이하이고 올해 매출이 100.000 € 이하로 예상되면 부가세를 받지 않는 소규모사업자를 고를 수 있다. 대신 매입 때 낸 부가세도 돌려받지 못한다. 첫해에는 25.000 €를 넘으면 안 된다.',
    source: 'IHK Schwerin — Kleinunternehmerregelung 2025',
    url: 'https://www.ihk.de/schwerin/recht/steuern-und-finanzen/kleinunternehmerregelung-2025-6403002',
  },
  PREPAY_INCOME: {
    title: '소득세·법인세 선납',
    text: '세무서가 선납금을 정해 통지하면 3월 10일, 6월 10일, 9월 10일, 12월 10일에 낸다.',
    source: 'NRW 주 재무청 — Vorauszahlungen',
    url: 'https://www.finanzamt.nrw.de/steuerinfos/weitere-themen/steuerbescheid/vorauszahlungen',
  },
  PREPAY_TRADE: {
    title: '영업세 선납',
    text: '시(Gemeinde)가 선납금을 정해 통지하면 2월 15일, 5월 15일, 8월 15일, 11월 15일에 시에 낸다.',
    source: 'Bremen 시 행정 안내 — Steuervorauszahlungen',
    url: 'https://www.service.bremen.de/dienstleistungen/steuervorauszahlungen-10837',
  },
  ANNUAL_DEADLINE: {
    title: '연간 세금 신고 기한',
    text: '직접 신고하면 다음 해 7월 31일까지다. 세무사가 신고하면 더 늦다. 예: 2025년분은 2027년 3월 1일.',
    source: 'IHK Pfalz — Steuerliche Zahlungspflichten einplanen',
    url: 'https://www.ihk.de/pfalz/innovation-umwelt-und-existenzgruendung/steuern-und-oeffentliche-finanzen/steuern-fuer-existenzgruender/steuerliche-zahlungspflichten-einplanen-1278994',
  },
  PAYROLL_TAX: {
    title: '근로소득세 원천신고(Lohnsteuer-Anmeldung)',
    text: '직원 급여에서 뗀 근로소득세를 신고·납부한다. 전년도 금액이 5.000 € 넘으면 매달, 1.080 € 넘으면 분기, 그 이하면 1년에 한 번. 기한은 다음 달(분기·해) 10일이다.',
    source: 'Baden-Württemberg 주 재무청 — Lohnsteuer-Anmeldung',
    url: 'https://finanzamt-bw.fv-bwl.de/site/pbs-bw-mlr-root/node/5279326/Lde/index.html',
  },
  SOCIAL_SECURITY: {
    title: '사회보험료 납부',
    text: '직원이 있으면 매달 사회보험료를 그달 끝에서 셋째 은행영업일까지 낸다(예: 2026년 3월은 27일).',
    source: 'IHK Pfalz — Abgabe- und Zahlungstermine 2026',
    url: 'https://www.ihk.de/pfalz/innovation-umwelt-und-existenzgruendung/steuern-und-oeffentliche-finanzen/steuern/abgabe-und-zahlungstermine-7010556',
  },
  LATE_FILING: {
    title: '연간 신고가 늦으면',
    text: '늦은 달마다 세금의 0,25 %, 최소 25 €가 가산금(Verspätungszuschlag)으로 붙습니다. 세무서가 기한을 늘려 줬거나 세금이 0이면 붙지 않습니다.',
    source: 'NRW 주 재무청 — Verspätungszuschlag',
    url: 'https://www.finanzamt.nrw.de/steuerinfos/weitere-themen/steuerbescheid/verspaetungszuschlag',
  },
  HOLIDAYS: {
    title: '기한이 쉬는 날이면',
    text: '기한이 토·일요일이나 법정 공휴일이면 다음 평일까지다. 공휴일은 주마다 다르다. 일부 동네만 쉬는 날(작센·튀링겐 일부의 성체 축일 등)은 이 일정표에 넣지 않았다.',
    source: '법령 — § 108 Abs. 3 AO',
    url: 'https://www.gesetze-im-internet.de/ao_1977/__108.html',
  },
};

export const LEGAL_FORMS = {
  klein: {
    name: '개인사업자 · 소규모사업자',
    de: 'Einzelunternehmen mit Kleinunternehmerregelung (§ 19 UStG)',
    short: '매출이 작아 부가세를 받지 않는 개인 가게',
    who: '사장님 한 명. 전년도 매출 25.000 € 이하.',
    incomeTax: 'est',
  },
  einzel: {
    name: '개인사업자 · 일반과세',
    de: 'Einzelunternehmen (Regelbesteuerung)',
    short: '사장님 한 명이 운영하고 부가세를 받는 가게',
    who: '사장님 한 명. 대부분의 작은 식당.',
    incomeTax: 'est',
  },
  gbr: {
    name: '동업 · 민법상 조합',
    de: 'GbR (Personengesellschaft)',
    short: '두 사람 이상이 함께 운영하는 가게',
    who: '동업자 2명 이상. 이익은 각자 소득세로 낸다.',
    incomeTax: 'est',
  },
  gmbh: {
    name: '법인 · 유한회사',
    de: 'GmbH / UG (haftungsbeschränkt)',
    short: '회사를 세워 운영하는 가게',
    who: '회사가 법인세를 낸다. 사장님 급여는 따로.',
    incomeTax: 'kst',
  },
};

export const SOURCE_LIST = Object.entries(FACTS)
  .filter(([, f]) => f.url)
  .map(([id, f]) => ({ id, title: f.title, source: f.source, url: f.url }));
