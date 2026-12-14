// 부서 아이콘. 24x24 선 아이콘, 직접 그림.
const P = {
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.5 3.6 5.3 3.6 8.5s-1.2 6-3.6 8.5c-2.4-2.5-3.6-5.3-3.6-8.5s1.2-6 3.6-8.5z"/>',
  news: '<path d="M4 5h13v14H6a2 2 0 0 1-2-2z"/><path d="M17 9h3v8a2 2 0 0 1-2 2"/><path d="M7 9h7M7 12h7M7 15h4"/>',
  control: '<circle cx="12" cy="12" r="8.5"/><path d="M12 12l4.5-3"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><path d="M12 3.5v2M20.5 12h-2M3.5 12h2"/>',
  cost: '<path d="M3.5 11h17a8.5 8.5 0 0 1-17 0z"/><path d="M8 7c0-1.5 1-1.5 1-3M12 7c0-1.5 1-1.5 1-3M16 7c0-1.5 1-1.5 1-3"/>',
  tax: '<path d="M19.5 12a7.5 7.5 0 0 1-12.8 5.3"/><path d="M4.5 12a7.5 7.5 0 0 1 12.8-5.3"/><path d="M17.3 3.5v3.2h-3.2M6.7 20.5v-3.2h3.2"/>',
  verify: '<path d="M12 3l7.5 3v5.5c0 4.5-3.2 7.8-7.5 9.5-4.3-1.7-7.5-5-7.5-9.5V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  intake: '<path d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  sales: '<path d="M4 20h16"/><path d="M7 20v-6M12 20V8M17 20v-9"/>',
  alert: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  labor: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
  ai: '<path d="M12 3.5l1.8 4.7 4.7 1.8-4.7 1.8L12 16.5l-1.8-4.7L5.5 10l4.7-1.8z"/><path d="M18 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
  external: '<path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  admin: '<path d="M4 20h16M5 20V10M19 20V10M3.5 10 12 4.5 20.5 10z"/><path d="M9 20v-6h6v6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M4.2 7.5l2 1.2M17.8 15.3l2 1.2M4.2 16.5l2-1.2M17.8 8.7l2-1.2"/><circle cx="12" cy="12" r="6.6"/>',
  bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.4 1.1 2.2h5c0-.8.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/>',
  send: '<path d="M4 12l16-8-6 16-2.5-6.5z"/><path d="M11.5 13.5L20 4"/>',
  marketing: '<path d="M4 10v4h3l6 4V6L7 10H4z"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
  mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5"/>',
  camera: '<path d="M3.5 8.5a2 2 0 0 1 2-2h2.3l1.5-2h5.4l1.5 2h2.3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.6"/>',
  // ── v6 습관 아이콘: 기능 하나 = 실루엣 하나. 탭·알약·카드·기록 줄 어디서나 같은 모양 ──
  h_now: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.2"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>',
  h_approve: '<path d="M9.5 3.5h5v4.2l3.5 2.8v2.3H6v-2.3l3.5-2.8z"/><rect x="4.5" y="15.5" width="15" height="4" rx="1.2" fill="currentColor"/>',
  h_records: '<path d="M5 5a1.5 1.5 0 0 1 1.5-1.5H19v14H7a2 2 0 0 0-2 2z"/><path d="M5 19.5a2 2 0 0 0 2 1H19v-3"/><path d="M9 8h6M9 11h4"/>',
  h_shop: '<path d="M4 9.5l1.6-5h12.8L20 9.5"/><path d="M4 9.5a2.67 2.67 0 0 0 5.33 0 2.67 2.67 0 0 0 5.34 0 2.67 2.67 0 0 0 5.33 0"/><path d="M5.5 12v8h13v-8"/><path d="M10 20v-4.5h4V20"/>',
  h_leave: '<rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6"/>',
  h_shifts: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/><path d="M12 12.5v3l2.2 1.3"/>',
  h_duty: '<path d="M9 3.5h6v3H9z" fill="currentColor"/><path d="M8.5 5H7a1.5 1.5 0 0 0-1.5 1.5v13A1.5 1.5 0 0 0 7 21h10a1.5 1.5 0 0 0 1.5-1.5v-13A1.5 1.5 0 0 0 17 5h-1.5"/><path d="M8.5 13.5l2.5 2.5 4.5-5"/>',
  h_me: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
  h_money: '<circle cx="12" cy="12" r="8.5"/><path d="M15.2 8.7a4 4 0 1 0 0 6.6M7.5 11h5.5M7.5 13.5h5.5"/>',
  h_due: '<path d="M6.5 3.5h11M6.5 20.5h11"/><path d="M8 3.5V6a4 4 0 0 0 8 0V3.5M8 20.5V18a4 4 0 0 1 8 0v2.5"/><path d="M9.5 19.5h5" stroke-width="2.4"/>',
  h_people: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19.5a5.5 5.5 0 0 1 11 0"/><circle cx="16.8" cy="9.5" r="2.4"/><path d="M15.6 14.2a4.6 4.6 0 0 1 5.4 4.8"/>',
  h_hygiene: '<path d="M10 4.5a2 2 0 0 1 4 0v9.3a4 4 0 1 1-4 0z"/><circle cx="12" cy="17" r="1.8" fill="currentColor"/><path d="M12 9v6.5"/>',
  h_cost: '<path d="M12 4v15.5M7 20h10M4.5 7.5h15"/><path d="M4.5 7.5l-2.3 5.5a2.4 2.4 0 0 0 4.6 0zM19.5 7.5l-2.3 5.5a2.4 2.4 0 0 0 4.6 0z"/><circle cx="12" cy="4" r="1.2" fill="currentColor"/>',
  h_stock: '<path d="M3.5 7.5L12 3.5l8.5 4v9L12 20.5l-8.5-4z"/><path d="M3.5 7.5L12 11.5l8.5-4M12 11.5v9"/>',
  h_tax: '<path d="M4 20h16M5.5 20v-9M18.5 20v-9M10 20v-9M14 20v-9M3.5 11L12 4.5l8.5 6.5z"/>',
  h_mail: '<path d="M4 20.5V11a4 4 0 0 1 8 0v9.5z"/><path d="M12 11h8v9.5h-8"/><path d="M15.5 11V4.5h3.5v2.5h-3.5" fill="currentColor"/>',
  h_order: '<path d="M2.5 6.5h11.5v10H2.5z"/><path d="M14 9.8h3.6l3 3.5v3.2H14"/><circle cx="6.5" cy="18" r="1.8" fill="currentColor"/><circle cx="17" cy="18" r="1.8" fill="currentColor"/>',
  h_vacation: '<path d="M3.5 11.5a8.5 8.5 0 0 1 17 0z"/><path d="M12 3v8.5M12 11.5v7a2 2 0 0 1-4 0"/><circle cx="19.5" cy="18.5" r="1.6" fill="currentColor"/>',
  h_open: '<path d="M3 18h18M6.5 18a5.5 5.5 0 0 1 11 0"/><path d="M12 4.5v3M5 9l1.8 1.8M19 9l-1.8 1.8"/>',
  h_handover: '<path d="M6.5 7.5h12M15 4l3.5 3.5L15 11M17.5 16.5h-12M9 20l-3.5-3.5L9 13"/>',
  h_close: '<path d="M19 14.5A7.5 7.5 0 1 1 9.5 5a6 6 0 0 0 9.5 9.5z" fill="currentColor" fill-opacity=".15"/>',
  h_floor: '<path d="M12 3.5l8.5 4.5-8.5 4.5L3.5 8z"/><path d="M3.5 12.5L12 17l8.5-4.5M3.5 16.5L12 21l8.5-4.5"/>',
  back: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
};
export function icon(name, cls = '') {
  return `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
}

// 노선 색: 가동 부서는 진한 색, 동결 부서는 옅게.
export const LINE_COLOR = {
  control: 'var(--red)',
  cost: 'var(--amber)',
  tax: 'var(--blue)',
  verify: 'var(--green)',
  admin: 'var(--violet)',
  intake: 'var(--teal)',
  sales: 'var(--mute)',
  alert: 'var(--mute)',
  labor: 'var(--mute)',
  ai: 'var(--ink)',
  marketing: 'var(--teal)',
  external: 'var(--mute)',
};

// 기능 → 습관 아이콘. 같은 기능은 어디서나 같은 실루엣 (탭 · 알약 · 승인 카드 · 기록 줄 · 루틴 · 알림)
export const FEAT = {
  floor: 'h_floor', map: 'h_floor', now: 'h_now', approve: 'h_approve', records: 'h_records', shop: 'h_shop', leave: 'h_leave',
  shifts: 'h_shifts', duty: 'h_duty', me: 'h_me',
  money: 'h_money', due: 'h_due', people: 'h_people',
  hygiene: 'h_hygiene', cost: 'h_cost', stock: 'h_stock', tax: 'h_tax', marketing: 'marketing', trends: 'news', mail: 'h_mail', intake: 'intake',
  order: 'h_order', vacation: 'h_vacation', idea: 'bulb', ai: 'ai', open: 'h_open', delivery: 'h_order', handover: 'h_handover', close: 'h_close',
  verify: 'verify', prefs: 'gear', price: 'h_cost', admin: 'h_tax',
};
export const fi = (feat, cls = '') => icon(FEAT[feat] || feat, cls);
