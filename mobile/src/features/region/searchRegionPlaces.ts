import type { StationDustItem } from '../../types/dust';
import type { NaverPlace, SearchNear } from '../places/naverPlaces';
import { searchPlacesNear } from '../places/placeSearch';
import { findStationSuggestions } from '../stations/stationUtils';
import { districtResults, isLandmarkPlace, regionPhraseStation, stationResults, type RegionSearchResult } from './regionPlaceSearch';

// 홈·지도·일정 '지도에서 선택'이 함께 쓰는 지역 검색. areas(지역 이름 자체)를 places(장소·주소) 앞에 보여 준다.
// failed: 서버·네이버가 안 돼서 장소를 못 찾음(지역 이름은 폰 안에서 찾아 그대로 나옴).
export async function searchRegionPlaces(query: string, stations: StationDustItem[], near: SearchNear | null): Promise<{ areas: RegionSearchResult[]; failed: boolean; places: NaverPlace[] }> {
  let found: NaverPlace[] = [];
  let failed = false;
  try {
    found = await searchPlacesNear(query, near);
  } catch {
    failed = true;
  }
  const places = found.filter(isLandmarkPlace);
  return { areas: areaResults(query, stations, found, places.length > 0, near), failed, places };
}

function areaResults(query: string, stations: StationDustItem[], found: NaverPlace[], hasPlaces: boolean, near: SearchNear | null) {
  const districts = districtResults(stations, query, found, near);
  if (districts.length) return districts;
  if (!hasPlaces) return stationResults(findStationSuggestions(stations, query, 6));
  // '대신동'·'삼남읍'처럼 동네 이름을 치면 그 이름의 측정소(=그 동네)를 맨 앞에 둡니다.
  // 주소 검색은 법정동만 찾아서(예: 부산 '대신동'은 동대신동·서대신동) 동네 자체가 안 나올 수 있어서.
  // 이름이 정확히 같은 측정소만('대신동'으로 '대신면'이 끼지 않게).
  if (/^[가-힣]+(동|읍|면|리)$/.test(query)) return stationResults(findStationSuggestions(stations, query, 6).filter((station) => station.name === query));
  const regionStation = regionPhraseStation(stations, query);
  return regionStation ? stationResults([regionStation]) : [];
}
