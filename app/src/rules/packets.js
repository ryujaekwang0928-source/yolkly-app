// 서류 꾸러미: 행정 할 일 하나를 '제출 직전'까지 대시보드 안에서 준비한다.
// 마지막 제출(본인 로그인·서명)은 사장님이 한다. 우리는 대신 로그인하거나 대신 내지 않는다.
// 관청 연락처는 분기마다 예약 작업(Claude)이 공식 출처(PVOG 행정 검색, 시 홈페이지)에서 확인해
// 공유 저장소 'authorities/<placeKey>' 에 쓴다. 여기 SEED는 그 전까지 쓰는, 출처가 확인된 최소값이다.
import { placeKey } from './places.js';

const S = (title, url, official = true) => ({ title, url, official });

// 관청 종류
export const OFFICE = {
  gewerbe: '영업 담당 (Gewerbebehörde)',
  lmu: '식품 위생 감독 (Lebensmittelüberwachung)',
  gesundheit: '보건청 (Gesundheitsamt)',
  finanzamt: '세무서 (Finanzamt)',
  bgn: '산재보험 (BGN)',
};

// 출처를 확인한 시작 값 (2026-12-08 확인)
export const SEED = {
  'DE-SN-leipzig': {
    checkedAt: '2026-12-08',
    offices: {
      gewerbe: {
        name: 'Stadt Leipzig, Ordnungsamt – Gewerbebehörde',
        street: 'Prager Straße 130–136 (Technisches Rathaus, Haus A, Eingang A.I, 2. OG)', zip: '04317', city: 'Leipzig',
        phone: '0341 115', email: 'gewerbebehoerde@leipzig.de',
        hours: '화 9–12·13–18, 목 9–12·13–16 (예약제)',
        online: { url: 'https://amt24.sachsen.de', label: 'Amt24 (작센 행정 포털)', login: 'BundID 또는 Mein Unternehmenskonto 로그인 필요 (2026-05-04부터)' },
        fee: '22–112 €',
        sources: [S('firma.de — Gewerbeamt Leipzig (시 정보 2026-10-19 기준 정리)', 'https://www.firma.de/gewerbeamt/leipzig/', false)],
      },
    },
  },
};

// 전국 공통 온라인 창구
const ELSTER = { url: 'https://www.elster.de', label: 'Mein ELSTER', login: 'ELSTER 계정(인증서) 로그인 필요' };

// 규칙 id → 꾸러미
export const PACKETS = {
  'de-gewerbe': {
    office: 'gewerbe', form: 'GewA 1 (Gewerbe-Anmeldung, 전국 같은 양식)',
    online: 'office',
    docs: ['신분증 또는 여권', 'UG·GmbH이면 상업등기부 등본 (Handelsregisterauszug)', '대리인이 내면 위임장 (Vollmacht)', '허가가 필요한 업종이면 그 허가서'],
    fields: ['ownerName', 'shopName', 'street', 'zip', 'cityName', 'activity', 'foundedOn', 'legalForm', 'email', 'phone'],
    mail: {
      subject: (v) => `Gewerbeanmeldung – ${v.shopName || v.ownerName}`,
      body: (v) => `Sehr geehrte Damen und Herren,\n\nhiermit möchte ich mein Gewerbe anmelden.\n\nBetrieb: ${v.shopName || '—'}\nAnschrift der Betriebsstätte: ${v.street || '—'}, ${v.zip || ''} ${v.cityName || ''}\nTätigkeit: ${v.activity || '—'}\nBeginn: ${v.foundedOnDe || '—'}\nRechtsform: ${v.legalFormDe || '—'}\n\nDas ausgefüllte und unterschriebene Formular GewA 1 sowie eine Kopie meines Ausweises füge ich bei. Bitte teilen Sie mir mit, ob noch Unterlagen fehlen.\n\nMit freundlichen Grüßen\n${v.ownerName || ''}\n${v.phone || ''}`,
    },
  },
  'sn-gast-anzeige': {
    office: 'gewerbe', form: '작센 음식점 영업 신고 (§ 1·2 SächsGastG, 시 양식)',
    online: 'office',
    docs: ['영업 신고(GewA 1) 사본 또는 함께 제출', '가게 평면도·좌석 수 (시가 요청하는 경우)', '술을 팔면: 신뢰성 확인 서류 (시에 종류를 먼저 확인)'],
    fields: ['ownerName', 'shopName', 'street', 'zip', 'cityName', 'activity', 'foundedOn', 'alcohol', 'email', 'phone'],
    note: '시가 이 신고를 식품 위생, 건축 감독, 소음, 보건, 청소년 보호 관청에 넘깁니다. 오픈 4주 전까지.',
    mail: {
      subject: (v) => `Anzeige eines Gaststättengewerbes (§ 1 SächsGastG) – ${v.shopName || ''}`,
      body: (v) => `Sehr geehrte Damen und Herren,\n\nhiermit zeige ich die Aufnahme eines stehenden Gaststättengewerbes an.\n\nBetrieb: ${v.shopName || '—'}\nBetriebsstätte: ${v.street || '—'}, ${v.zip || ''} ${v.cityName || ''}\nArt des Betriebs: ${v.activity || '—'}\nGeplante Eröffnung: ${v.foundedOnDe || '—'}\nAusschank alkoholischer Getränke: ${v.alcohol === true ? 'ja' : v.alcohol === false ? 'nein' : '—'}\n\nBitte teilen Sie mir mit, welche Unterlagen Sie zusätzlich benötigen.\n\nMit freundlichen Grüßen\n${v.ownerName || ''}\n${v.phone || ''}`,
    },
  },
  'de-lm-reg': {
    office: 'lmu', form: '식품업체 등록 (시·군 양식 또는 온라인)',
    online: 'office',
    docs: ['영업 신고 사본', '하는 일(조리·판매·배달) 설명'],
    fields: ['ownerName', 'shopName', 'street', 'zip', 'cityName', 'activity', 'foundedOn', 'email', 'phone'],
    mail: {
      subject: (v) => `Registrierung als Lebensmittelunternehmen – ${v.shopName || ''}`,
      body: (v) => `Sehr geehrte Damen und Herren,\n\nich möchte meinen Betrieb als Lebensmittelunternehmen registrieren (Art. 6 VO (EG) Nr. 852/2004).\n\nBetrieb: ${v.shopName || '—'}\nBetriebsstätte: ${v.street || '—'}, ${v.zip || ''} ${v.cityName || ''}\nTätigkeit: ${v.activity || '—'}\nBeginn: ${v.foundedOnDe || '—'}\n\nBitte senden Sie mir ggf. das zu verwendende Formular.\n\nMit freundlichen Grüßen\n${v.ownerName || ''}\n${v.phone || ''}`,
    },
  },
  'de-ifsg': {
    office: 'gesundheit', form: '위생 교육 예약 (보건청 또는 위임 의사)',
    online: 'office',
    docs: ['신분증', '교육 받을 사람 명단', '수수료 (보건청마다 다름)'],
    fields: ['ownerName', 'shopName', 'email', 'phone'],
    mail: {
      subject: () => 'Terminanfrage: Belehrung nach § 43 IfSG',
      body: (v) => `Sehr geehrte Damen und Herren,\n\nwir benötigen für unseren Betrieb ${v.shopName || ''} einen Termin für die Erstbelehrung nach § 43 Infektionsschutzgesetz.\n\nAnzahl der Personen: [bitte ergänzen]\nGewünschter Zeitraum: [bitte ergänzen]\n\nMit freundlichen Grüßen\n${v.ownerName || ''}\n${v.phone || ''}`,
    },
  },
  'de-fragebogen': {
    office: 'finanzamt', form: 'Fragebogen zur steuerlichen Erfassung (ELSTER)', online: ELSTER,
    docs: ['세금 신원번호 (Steuer-ID)', '은행 계좌', '예상 매출·이익 (첫해, 대략)', '영업 신고 사본'],
    fields: ['ownerName', 'shopName', 'street', 'zip', 'cityName', 'activity', 'foundedOn', 'legalForm'],
    note: '세무사가 있으면 세무사에게 이 꾸러미를 넘기면 됩니다.',
  },
  'de-kasse': {
    office: 'finanzamt', form: '전자 계산대 신고 (§ 146a Abs. 4 AO, Mein ELSTER)', online: ELSTER,
    docs: ['계산대 모델·일련번호', '보안 모듈(TSE) 번호', '산 날짜 (영수증)'],
    fields: ['shopName', 'street', 'zip', 'cityName'],
  },
  'de-bgn': {
    office: 'bgn', form: '산재보험 사업 신고 (영업 신고를 1주 안에 했다면 안 해도 됨)',
    online: { url: 'https://dguv.de/de/versicherung/register_business/index.jsp', label: 'DGUV 사업 신고 안내', login: '' },
    docs: ['영업 신고 사본', '직원 수'],
    fields: ['ownerName', 'shopName', 'street', 'zip', 'cityName', 'activity', 'foundedOn'],
  },
};

export const FIELD = {
  ownerName: '대표자 이름', shopName: '가게 이름', street: '가게 주소 (거리·번지)', zip: '우편번호', cityName: '도시',
  activity: '하는 일 (독일어)', foundedOn: '영업 시작일', legalForm: '사업 형태', alcohol: '술 판매', email: '이메일', phone: '전화',
};
const LEGAL_DE = { klein: 'Einzelunternehmen (Kleinunternehmer)', einzel: 'Einzelunternehmen', gbr: 'GbR', gmbh: 'GmbH / UG' };
const ACTIVITY_DE = { cafe: 'Betrieb eines Cafés', brunch: 'Betrieb eines Cafés mit Frühstücks- und Brunchangebot', bakery: 'Betrieb einer Bäckerei mit Café', asian: 'Betrieb eines Restaurants (asiatische/koreanische Küche)', restaurant: 'Betrieb eines Restaurants', imbiss: 'Betrieb eines Imbisses mit Lieferservice' };
const deDate = (iso) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '');

// 가게 정보 → 양식 값. 모르는 값은 비워 둔다(지어내지 않는다).
export function packetValues(state, cityName = '') {
  const p = state.profile;
  const b = p.biz || {};
  return {
    ownerName: p.ownerName || '', shopName: p.shopName || '', street: b.street || '', zip: b.zip || '', cityName: b.city || cityName,
    activity: b.activity || ACTIVITY_DE[p.category] || '', foundedOn: p.foundedOn || '', foundedOnDe: deDate(p.foundedOn),
    legalForm: p.legalForm || '', legalFormDe: LEGAL_DE[p.legalForm] || '', alcohol: p.alcohol, email: b.email || '', phone: b.phone || '',
  };
}

// 이 가게·이 규칙의 관청: 저장소(에이전트 갱신) → 시작 값 순서. 없으면 null.
export function officeFor(state, ruleId, dirDoc) {
  const pk = PACKETS[ruleId];
  if (!pk) return null;
  const key = placeKey(state.profile);
  const fromDir = dirDoc && dirDoc.offices && dirDoc.offices[pk.office];
  const fromSeed = SEED[key] && SEED[key].offices[pk.office];
  const o = fromDir || fromSeed;
  if (!o) return null;
  return { ...o, checkedAt: (fromDir ? dirDoc.checkedAt : SEED[key].checkedAt) || '', from: fromDir ? 'agent' : 'seed' };
}

export function onlineFor(state, ruleId, office) {
  const pk = PACKETS[ruleId];
  if (!pk) return null;
  if (pk.online === 'office') return office && office.online && /^https:\/\//.test(office.online.url) ? office.online : null;
  return pk.online || null;
}

export function mailFor(state, ruleId, office, cityName) {
  const pk = PACKETS[ruleId];
  if (!pk || !pk.mail) return null;
  const v = packetValues(state, cityName);
  const to = office && /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(office.email || '') ? office.email : '';
  const subject = pk.mail.subject(v);
  const body = pk.mail.body(v);
  return { to, subject, body, href: `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` };
}

export const missingFields = (state, ruleId, cityName) => {
  const pk = PACKETS[ruleId];
  if (!pk) return [];
  const v = packetValues(state, cityName);
  return pk.fields.filter((f) => v[f] === '' || v[f] === null || v[f] === undefined);
};

// 예약 작업이 쓴 관청 목록을 들일 때: 길이를 자르고, https 출처가 하나도 없는 관청은 버린다
// (원칙: 출처 없는 값은 화면에 올리지 않는다 → 그 관청은 시작 값(SEED)으로 돌아간다)
export function cleanAuthorities(raw) {
  if (!raw || typeof raw !== 'object' || !raw.offices || typeof raw.offices !== 'object') return null;
  const okStr = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  const https = (u) => typeof u === 'string' && /^https:\/\/[^\s]+$/.test(u);
  const offices = {};
  for (const [k, o] of Object.entries(raw.offices)) {
    if (!o || typeof o !== 'object' || !okStr(o.name, 120)) continue;
    const sources = (Array.isArray(o.sources) ? o.sources : []).filter((x) => x && https(x.url)).slice(0, 4).map((x) => ({ title: okStr(x.title, 120), url: okStr(x.url, 300) }));
    if (!sources.length) continue;
    offices[k.slice(0, 20)] = {
      name: okStr(o.name, 120), street: okStr(o.street, 160), zip: okStr(o.zip, 10), city: okStr(o.city, 60), phone: okStr(o.phone, 40), email: okStr(o.email, 80), hours: okStr(o.hours, 200), fee: okStr(o.fee, 160), note: okStr(o.note, 600),
      online: o.online && https(o.online.url) ? { url: okStr(o.online.url, 300), label: okStr(o.online.label, 80), login: okStr(o.online.login, 160) } : null,
      sources,
    };
  }
  return { checkedAt: okStr(raw.checkedAt, 10), offices };
}
