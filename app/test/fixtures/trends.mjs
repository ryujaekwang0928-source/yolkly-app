export const ISSUE = {
  v: 1, month: '2026-12', category: 'asian', label: '한식·아시아 식당', madeAt: '2026-12-07T16:10:00Z',
  headline: '쌀·식용유 값 안정, 연말 단체 예약 수요',
  items: [
    { kind: 'price', title: '식용유 값 보합', what: '식용유 도매가가 지난달과 비슷했다. 양파는 소폭 올랐다.', action: '튀김 메뉴 원가율 확인', source: '예시 통계청', url: 'https://example.org/a', date: '2026-11-30' },
    { kind: 'season', title: '연말 단체 예약', what: '12월 셋째 주 단체 예약이 늘어난다.', action: '단체 세트 1개 준비', source: '예시 협회', url: 'https://example.org/b', date: '2026-12-01' },
    { kind: 'survey', title: '출처 없는 항목', what: '버려져야 한다', source: 'x', url: 'http://insecure.example', date: '2026-12-01' },
    { kind: 'weird', title: '<b>태그</b>', what: '', source: 'y', url: 'https://example.org/c', date: 'bad' },
  ],
  watch: '1월 최저임금',
};
