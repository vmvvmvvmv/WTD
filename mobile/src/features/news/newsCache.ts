import type { WeatherNewsItem } from '../../api/dustEndpoints';

// 마지막으로 받은 날씨 뉴스: 뉴스 탭을 열자마자 보여 주고 뒤에서 새로 받는다(앱을 껐다 켜도 남게 저장).
export type NewsCache = { at: number; city?: string; items: WeatherNewsItem[] };

const isItem = (v: unknown): v is WeatherNewsItem => {
  const o = v as Record<string, unknown> | null;
  return !!o && typeof o.link === 'string' && typeof o.title === 'string' && typeof o.publishedAt === 'string';
};

// 저장해 둔 값이 깨졌거나 모양이 다르면 null(그냥 새로 받음)
export function parseNewsCache(raw: string | null | undefined): NewsCache | null {
  try {
    const v = JSON.parse(raw ?? '');
    if (typeof v?.at !== 'number' || !Array.isArray(v.items)) return null;
    return { at: v.at, city: typeof v.city === 'string' ? v.city : undefined, items: v.items.filter(isItem) };
  } catch {
    return null;
  }
}
