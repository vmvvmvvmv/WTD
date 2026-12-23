import { useEffect, useMemo, useState } from 'react';

import type { StationDustItem } from '../../types/dust';
import type { SearchNear } from '../places/naverPlaces';
import { placesWithNearestStation, regionKeywordSuggestions, type RegionSearchResult } from './regionPlaceSearch';
import { searchRegionPlaces } from './searchRegionPlaces';

// 홈·지도 지역 검색: 네이버 장소 검색으로 아무 장소·주소·지역이나 찾고, 각 결과에 가장 가까운 측정소를 붙입니다.
// 검색어(필요하면 기준 지역 이름을 붙인 검색어)만 서버(→네이버)로 보내고, 가까운 측정소·거리 계산은 휴대폰 안에서 합니다.
// near: 이 위치에서 가까운 장소부터 보여 줍니다(내 GPS 지역이나 지금 기준 지역의 측정소). 없으면 네이버가 준 순서.
export function useRegionPlaceSearch(searchText: string, stations: StationDustItem[], near?: SearchNear | null) {
  const [results, setResults] = useState<RegionSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const nearLat = near?.lat;
  const nearLng = near?.lng;
  const nearArea = near?.areaName;

  useEffect(() => {
    const query = searchText.trim();
    if (!query) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 검색어를 지우면 결과를 비우고, 아니면 같은 효과에서 늦춘 검색을 건다(검색 취소와 묶여 있음)
      setResults([]);
      setIsSearching(false);
      return;
    }
    let cancelled = false;
    setIsSearching(true);
    // 글자를 칠 때마다 요청하지 않게 잠깐 기다립니다.
    const timer = setTimeout(async () => {
      const origin = nearLat === undefined || nearLng === undefined ? null : { areaName: nearArea, lat: nearLat, lng: nearLng };
      const { areas, places } = await searchRegionPlaces(query, stations, origin);
      if (cancelled) return;
      setResults([...areas, ...placesWithNearestStation(places, stations)]);
      setIsSearching(false);
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [nearArea, nearLat, nearLng, searchText, stations]);

  // 추천 검색어는 휴대폰 안에서 바로 만든다(서버를 기다리지 않음).
  const keywords = useMemo(() => regionKeywordSuggestions(stations, searchText), [searchText, stations]);

  return { isSearching, keywords, results };
}
