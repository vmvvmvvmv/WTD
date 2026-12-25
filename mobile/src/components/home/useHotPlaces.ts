import { type Dispatch, type SetStateAction, useEffect, useMemo, useState } from 'react';

import { getGuidePlaceInfo, getGuidePlaces } from '../../api/dustEndpoints';
import { bannerThemes, type GuidePlace, guideThemes, type HotTheme, isClosedToday, type PlaceInfo } from '../../features/dashboard/hotPlaces';

// 같은 지역·장소를 두 번 부르지 않게 앱이 켜져 있는 동안 기억함(실패는 기억하지 않음)
const listCache = new Map<string, Promise<GuidePlace[]>>();
const infoCache = new Map<string, Promise<PlaceInfo>>();
const remember = <T,>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>) => {
  if (!cache.has(key)) cache.set(key, load().catch((error) => { cache.delete(key); throw error; }));
  return cache.get(key)!;
};
// 처음에 함께 보여 줄 수, 끝까지 넘길 때마다 더 받을 수
const FIRST = 4;
const MORE = 6;
// 홈에는 여기까지만. 그 뒤는 '더 보기'(일정 추천)
const MAX = 12;
// 일정 추천에 갔다 와도 넘겨 본 곳까지 다시 보이게 마지막 값을 기억함
let lastMore = { count: 0, key: '' };
// 실패하면 3초, 6초 … 48초 뒤 다시
const retryDelay = (attempt: number) => 3000 * 2 ** Math.min(attempt, 4);

// 보이는 장소(쉼표로 이은 번호)의 운영 시간·소개를 받아 setInfos에 채움. 일정 추천도 함께 씀
export function useLoadPlaceInfos(shownIds: string, setInfos: Dispatch<SetStateAction<Record<string, PlaceInfo>>>) {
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
          if (alive) setInfos((prev) => (prev[id] === info ? prev : { ...prev, [id]: info }));
        } catch {
          missed.push(id);
          // 못 받은 곳은 빈 정보로 두고 보여 줌(다시 받으면 채움)
          if (alive) setInfos((prev) => (prev[id] ? prev : { ...prev, [id]: {} }));
        }
      }
      if (alive && missed.length > 0 && round < 3) timer = setTimeout(() => loadInfos(missed, round + 1), retryDelay(round));
    };
    if (shownIds) loadInfos(shownIds.split(','), 0);
    return () => { alive = false; clearTimeout(timer); };
  }, [setInfos, shownIds]);
}

type Options = { center?: { lat: number; lng: number } | null; day: string; home: boolean; outdoor: boolean; raining: boolean; time: string; until?: string };

// 추천 가이드의 장소: 지역 목록을 한 번 받아 폰에서 고름(guideThemes). 운영 시간·소개는 보이는 장소만 뒤이어 받고, 끝까지 넘기면 loadMore로 이어서.
// loading은 처음 받는 동안과 운영 시간을 확인하는 동안. 한 번이라도 실패하면 오늘 날씨 안내를 보여 주며 뒤에서 다시 받음
export function useHotThemes({ center, day, home, outdoor, raining, time, until }: Options): { loadMore: () => void; loading: boolean; themes: HotTheme[] } {
  const { lat, lng } = center ?? {};
  const key = lat !== undefined && lng !== undefined ? `${lat},${lng}` : '';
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
  const candidates = useMemo(() => (all && lat !== undefined && lng !== undefined ? guideThemes(all, { center: { lat, lng }, day, home, outdoor, raining }) : []), [all, day, home, lat, lng, outdoor, raining]);
  // 운영 시간을 받아 보니 오늘 끝난 곳이면 같은 테마의 다음 장소로(그 장소의 운영 시간도 이어서 받음)
  const [more, setMore] = useState(() => lastMore);
  const limit = Math.min(MAX, FIRST + (more.key === key ? more.count : 0));
  const themes = useMemo(() => bannerThemes(candidates, day, (place) => isClosedToday(infos[place.id], day, time, until)).slice(0, limit), [candidates, day, infos, limit, time, until]);
  const shownIds = themes.map((theme) => theme.places[0].id).join();
  useLoadPlaceInfos(shownIds, setInfos);
  // 운영 시간을 확인하기 전에 보여 주면 닫은 곳이 잠깐 나왔다 바뀌어서, 확인한 곳까지만 보여 줌. 처음 몇 곳을 다 확인할 때까지는 '찾는 중'
  const unchecked = themes.findIndex((theme) => !infos[theme.places[0].id]);
  const ready = unchecked < 0 ? themes.length : unchecked;
  const checked = ready >= Math.min(FIRST, themes.length);
  return {
    // 받는 중에 또 불려도 보이는 곳보다 MORE곳까지만 앞서 받음
    loadMore: () => {
      if (limit >= MAX || ready + MORE <= limit) return;
      lastMore = { count: ready + MORE - FIRST, key };
      setMore(lastMore);
    },
    loading: !!key && ((!all && attempt === 0) || !checked),
    themes: useMemo(() => (checked ? themes.slice(0, ready) : []).map((theme) => ({ ...theme, places: theme.places.map((place) => ({ ...place, info: infos[place.id] })) })), [checked, infos, ready, themes]),
  };
}
