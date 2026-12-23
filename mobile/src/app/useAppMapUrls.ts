import type { StationDustItem } from '../types/dust';
import type { RegionState } from '../types/region';
import { normalizeLatLng } from '../utils/geo';
import { buildMobileMapUrl } from '../utils/mobileMapUrl';

// 홈 날씨 지도와 전국 지도의 가운데 좌표, 일정 장소 고르기 지도의 주소, 일정 기본 장소를 정합니다.
// 기준은 현재 위치(GPS) 지역의 측정소, 없으면 선택 지역의 측정소입니다.
export function useAppMapUrls({
  findStationForRegion,
  gpsRegion,
  selectedRegion,
}: {
  findStationForRegion: (region: RegionState | null) => StationDustItem | null | undefined;
  gpsRegion: RegionState | null;
  selectedRegion: RegionState | null;
}) {
  const calendarMapPickerStation = findStationForRegion(gpsRegion) ?? findStationForRegion(selectedRegion);
  const calendarMapPickerCoords = normalizeLatLng(calendarMapPickerStation?.lat, calendarMapPickerStation?.lng);
  const homeMapPreviewStation = findStationForRegion(gpsRegion) ?? findStationForRegion(selectedRegion);
  const homeMapPreviewCoords = normalizeLatLng(homeMapPreviewStation?.lat, homeMapPreviewStation?.lng);
  const calendarMapPickerUrl = calendarMapPickerCoords
    ? buildMobileMapUrl({ lat: calendarMapPickerCoords.lat, lng: calendarMapPickerCoords.lng, zoom: 15, view: 'picker' })
    : buildMobileMapUrl({ view: 'picker' });
  const calendarDefaultLocation = calendarMapPickerStation && calendarMapPickerCoords
    ? {
      address: calendarMapPickerStation.addr,
      city: calendarMapPickerStation.sido || gpsRegion?.city || selectedRegion?.city,
      label: [calendarMapPickerStation.sido || gpsRegion?.city || selectedRegion?.city, calendarMapPickerStation.city || gpsRegion?.region || calendarMapPickerStation.name || selectedRegion?.region].filter(Boolean).join(' '),
      lat: calendarMapPickerCoords.lat,
      lng: calendarMapPickerCoords.lng,
      region: calendarMapPickerStation.city || gpsRegion?.region || calendarMapPickerStation.name,
      source: 'station',
    }
    : null;
  return { calendarDefaultLocation, calendarMapPickerUrl, homeMapPreviewCoords };
}
