import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { type StyleProp, View, type ViewStyle } from 'react-native';

import { textColors } from '../../theme/bauhaus';

// 앱 동작·활동 아이콘. DoodleIcon과 같은 선 아이콘(Ionicons outline, 한 가지 색)으로 그린다.
export type AppActionIconName =
  | 'activityIndoor' | 'activityOutdoor' | 'activityTransit'
  | 'edit' | 'delete' | 'favorite' | 'location' | 'map' | 'news' | 'notification' | 'outfit' | 'schedule' | 'search';

const ICON_NAMES: Record<AppActionIconName, ComponentProps<typeof Ionicons>['name']> = {
  activityIndoor: 'home-outline',
  activityOutdoor: 'walk-outline',
  activityTransit: 'bus-outline',
  delete: 'trash-outline',
  edit: 'create-outline',
  favorite: 'star-outline',
  location: 'location-outline',
  map: 'map-outline',
  news: 'newspaper-outline',
  notification: 'notifications-outline',
  outfit: 'shirt-outline',
  schedule: 'calendar-outline',
  search: 'search-outline',
};

export function AppActionIcon({
  color = textColors.primary,
  name,
  size = 24,
  style,
}: {
  color?: string;
  name: AppActionIconName;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ alignItems: 'center', flexShrink: 0, height: size, justifyContent: 'center', width: size }, style]}>
      <Ionicons color={color} name={ICON_NAMES[name]} size={size * 0.92} />
    </View>
  );
}
