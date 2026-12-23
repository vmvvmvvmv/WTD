// 서버·저장소에서 온 공휴일 값을 {YYYY-MM-DD: 이름}으로 바꿉니다. 모양이 이상한 항목은 건너뜁니다.
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// 공공데이터 이름을 흔히 쓰는 이름으로('1월1일'은 목록에서 날짜가 두 번 적힌 것처럼 보인다).
const COMMON_HOLIDAY_NAMES: Record<string, string> = { 기독탄신일: '성탄절', '1월1일': '신정' };

export function parseHolidayItems(items: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!Array.isArray(items)) return result;
  items.forEach((item) => {
    const { date, name } = (item ?? {}) as { date?: unknown; name?: unknown };
    if (typeof date === 'string' && DATE_PATTERN.test(date) && typeof name === 'string' && name.trim()) result[date] = COMMON_HOLIDAY_NAMES[name.trim()] ?? name.trim();
  });
  return result;
}

export function parseHolidayCache(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return parseHolidayItems(Object.entries(value).map(([date, name]) => ({ date, name })));
}

// 한 해치를 새로 받으면 그해 값만 통째로 바꿉니다(취소된 임시공휴일이 남지 않게). 다른 해는 그대로 둡니다.
export function replaceHolidayYear(current: Record<string, string>, year: number, fresh: Record<string, string>) {
  const prefix = `${year}-`;
  return {
    ...Object.fromEntries(Object.entries(current).filter(([date]) => !date.startsWith(prefix))),
    ...fresh,
  };
}

// 칸에 들어가게 공휴일 이름을 줄입니다. "대체공휴일(개천절)" → "대체휴일". 전체 이름은 날짜 창에서 보여 줍니다.
const SHORT_HOLIDAY_NAMES: Record<string, string> = { 기독탄신일: '성탄절', 대체공휴일: '대체휴일', 임시공휴일: '임시휴일' };
export function shortHolidayName(name: string) {
  const base = name.replace(/\(.*\)$/, '').trim();
  return SHORT_HOLIDAY_NAMES[base] ?? (base.endsWith('선거') ? '선거일' : base);
}
