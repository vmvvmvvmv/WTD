import { useEffect, useMemo, useState } from 'react';

import { getGuidePlaceInfo, getGuidePlaces } from '../../api/dustEndpoints';
import { type GuidePlace, guideThemes, type HotTheme, type PlaceInfo } from '../../features/dashboard/hotPlaces';

// 같은 지역·장소를 두 번 부르지 않게 앱이 켜져 있는 동안 기억함(실패는 기억하지 않음)
const listCache = new Map<string, Promise<GuidePlace[]>>();
const infoCache = new Map<string, Promise<PlaceInfo>>();
const remember = <T,>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>) => {
  if (!cache.has(key)) cache.set(key, load().catch((error) => { cache.delete(key); throw error; }));
  return cache.get(key)!;
};
// 실패하면 3초, 6초 … 48초 뒤 다시
const retryDelay = (attempt: number) => 3000 * 2 ** Math.min(attempt, 4);

type Options = { center?: { lat: number; lng: number } | null; day: string; enabled: boolean; home: boolean; outdoor: boolean; raining: boolean };

// 추천 가이드의 테마 칩과 장소: 지역 목록을 한 번 받아 폰에서 고름(guideThemes). 운영 시간·소개는 보이는 장소만 뒤이어 받음.
// loading은 처음 받는 동안만. 한 번이라도 실패하면 오늘 날씨 안내를 보여 주며 뒤에서 다시 받음
export function useHotThemes({ center, day, enabled, home, outdoor, raining }: Options): { loading: boolean; themes: HotTheme[] } {
  const { lat, lng } = center ?? {};
  const key = enabled && lat !== undefined && lng !== undefined ? `${lat},${lng}` : '';
  const [lists, setLists] = useState<Record<string, GuidePlace[]>>({});
  const [infos, setInfos] = useState<Record<string, PlaceInfo>>({});
  const [failed, setFailed] = useState({ count: 0, key: '' });
  const attempt = failed.key === key ? failed.count : 0;
  const all = lists[key];
  useEffect(() => {
    if (!key || all || lat === undefined || lng === undefined) return undefined;
    let alive = true;
    const timer = setTimeout(() => {
      remember(listCache, key, () => getGuidePlaces(lat, lng).then((data) => {
        if (!Array.isArray(data?.places)) throw new Error('no guide places');
        return data.places;
      })).then((places) => { if (alive) setLists((prev) => ({ ...prev, [key]: places })); }, () => { if (alive) setFailed({ count: attempt + 1, key }); });
    }, attempt === 0 ? 0 : retryDelay(attempt - 1));
    return () => { alive = false; clearTimeout(timer); };
  }, [all, attempt, key, lat, lng]);
  const themes = useMemo(() => (all && lat !== undefined && lng !== undefined ? guideThemes(all, { center: { lat, lng }, day, home, outdoor, raining }) : []), [all, day, home, lat, lng, outdoor, raining]);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // 앱을 켤 때 날씨·뉴스와 한꺼번에 몰리면 서버가 429로 거절해서(한 IP 초당 10번) 하나씩 차례로 받고, 못 받은 곳은 쉬었다가 세 번까지 다시 받음
    const loadInfos = async (ids: string[], round: number) => {
      const missed: string[] = [];
      for (const id of ids) {
        if (!alive) return;
        try {
          const info = await remember(infoCache, id, () => getGuidePlaceInfo(id).then((data) => {
            if (!data?.info || Object.keys(data.info).length === 0) throw new Error('no info');
            // 서버가 문장 끝에서 자르면 '인상적이다.…'가 됨
            return { ...data.info, overview: data.info.overview?.replace(/\.…$/, '.') };
          }));
          if (alive) setInfos((prev) => (prev[id] ? prev : { ...prev, [id]: info }));
        } catch {
          missed.push(id);
        }
      }
      if (alive && missed.length > 0 && round < 3) timer = setTimeout(() => loadInfos(missed, round + 1), retryDelay(round));
    };
    loadInfos(themes.flatMap((theme) => theme.places.map((place) => place.id)), 0);
    return () => { alive = false; clearTimeout(timer); };
  }, [themes]);
  return {
    loading: !!key && !all && attempt === 0,
    themes: useMemo(() => themes.map((theme) => ({ ...theme, places: theme.places.map((place) => ({ ...place, info: infos[place.id] })) })), [infos, themes]),
  };
}
