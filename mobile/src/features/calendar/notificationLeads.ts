// 일정 알림 시각(몇 시간 전). 저장은 첫 값을 notificationHoursBefore, 나머지를 notificationExtraHoursBefore에 둔다.
// 예전 일정과 '알림이 있는 일정'을 찾는 코드는 notificationHoursBefore만 보면 된다.
export const MAX_LEADS = 5;
export const MAX_RECENT_LEADS = 3;
export const PRESET_LEADS = [0, 10 / 60, 0.5, 1, 3, 24];

export const leadMinutes = (hours: number) => Math.round(hours * 60);

export function leadLabel(hours: number) {
  const minutes = leadMinutes(hours);
  if (minutes === 0) return '시작할 때';
  if (minutes % 1440 === 0) return `${minutes / 1440}일 전`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${[h ? `${h}시간` : '', m ? `${m}분` : ''].filter(Boolean).join(' ')} 전`;
}

// 분 단위로 같은 값은 하나로, 시작에 가까운 순.
export function normalizeLeads(values: unknown[]): number[] {
  const byMinutes = new Map<number, number>();
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) byMinutes.set(leadMinutes(value), value);
  }
  return [...byMinutes.entries()].sort((a, b) => a[0] - b[0]).map(([, value]) => value).slice(0, MAX_LEADS);
}

export function eventLeads(event: { notificationHoursBefore?: number | null; notificationExtraHoursBefore?: number[] }) {
  if (typeof event.notificationHoursBefore !== 'number') return [];
  return normalizeLeads([event.notificationHoursBefore, ...(event.notificationExtraHoursBefore ?? [])]);
}

export function leadFields(leads: number[]) {
  const [first, ...rest] = normalizeLeads(leads);
  return { notificationHoursBefore: first ?? null, notificationExtraHoursBefore: rest.length ? rest : undefined };
}

// 직접 설정한 시간은 최근 3개만 남긴다. 기본 칩에 이미 있는 값은 넣지 않는다.
export function addRecentLead(recent: number[], hours: number) {
  const same = (value: number) => leadMinutes(value) === leadMinutes(hours);
  if (PRESET_LEADS.some(same)) return recent;
  return [hours, ...recent.filter((value) => !same(value))].slice(0, MAX_RECENT_LEADS);
}

// '오전 4:00'. 일정 날짜와 다르면 앞에 '12/23 '을 붙인다.
export function alertClock(time: number, start: number) {
  const date = new Date(time);
  const day = date.toDateString() === new Date(start).toDateString() ? '' : `${date.getMonth() + 1}/${date.getDate()} `;
  return `${day}${date.getHours() < 12 ? '오전' : '오후'} ${date.getHours() % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')}`;
}
