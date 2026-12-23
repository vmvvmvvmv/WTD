// API가 문자열·숫자·'-'로 섞어 보내는 값을 숫자로(없으면 undefined).
export function toNumber(value?: string | number | null) {
  if (value === null || value === undefined || value === '' || value === '-') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}
