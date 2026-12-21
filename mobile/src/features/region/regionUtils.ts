import type { RegionState } from '../../types/region';

// 두 지역이 같은 시도·시군구인지.
export function isSameRegion(a: RegionState, b: RegionState) {
  return a.city === b.city && a.region === b.region;
}

// 화면에 보여 줄 지역 이름: 시·군·구와 동·리, 없으면 측정소 이름.
export function regionName(region: RegionState) {
  return region.name ?? region.region;
}
