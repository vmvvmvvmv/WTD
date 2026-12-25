import { Ionicons } from '@expo/vector-icons';

import type { TabKey } from '../types/navigation';

export type TabRoute = {
  key: TabKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
};

// Keep navigation metadata in one place. Detail views are opened from a tab and
// are intentionally not duplicated as bottom-tab items.
export const tabRoutes: readonly TabRoute[] = [
  { key: 'home', label: '\uD648', icon: 'home' },
  { key: 'calendar', label: '\uCE98\uB9B0\uB354', icon: 'calendar' },
  // 설정은 탭에서 빼고 홈 오른쪽 위 톱니바퀴로 엶
  // 일정 추천('recommend')은 탭에 없고 홈 '방문해볼만한 곳'의 '더 보기'로 엶
  { key: 'health', label: '건강', icon: 'heart-outline' },
];
