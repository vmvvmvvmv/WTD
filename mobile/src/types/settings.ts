import type { RegionState } from './region';

// 설정 탭의 푸시 알림 옵션.
export type NotificationSettings = {
  enabled: boolean;
  calendarReminders: boolean;
  weatherMorningAlerts: boolean;
  // 오늘 미세먼지가 나쁨 이상으로 바뀌면 서버가 하루 한 번 푸시
  dustSpikeAlerts: boolean;
  // 알림 지역에 기상청 기상특보(호우·대설·강풍 등)가 발효되면 서버가 푸시
  weatherWarningAlerts: boolean;
  // 알림창에 지금 날씨와 다음 일정을 늘 띄워 둔다(안드로이드만). 앱이 직접 띄우는 알림이라 서버에는 안 보낸다.
  statusBarWeather: boolean;
  // TODO: 즐겨찾기 지역까지 알림에 넣는 기능. 필요 없으면 지울 후보.
  includeFavorites: boolean;
  // 알림 지역을 한 곳으로 고정. null이면 현재 위치(없으면 보고 있는 지역)를 따른다.
  // 앱을 켠 곳이 알림 지역이 되어, 여행지에서 켜고 집에 와도 여행지 알림이 오던 문제 때문.
  fixedRegion: RegionState | null;
};
