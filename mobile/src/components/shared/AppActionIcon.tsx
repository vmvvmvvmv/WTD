import { type StyleProp, View, type ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { flatIconSvg } from './flatIcons';

// 앱 동작·활동 아이콘. 그림은 flatIcons.ts(홈 배너·위젯과 같은 납작한 스타일)에 있다.
export type AppActionIconName =
  | 'activityIndoor' | 'activityOutdoor' | 'activityTransit'
  | 'edit' | 'delete' | 'favorite' | 'location' | 'map' | 'news' | 'notification' | 'outfit' | 'schedule' | 'search';

export function AppActionIcon({
  name,
  size = 24,
  style,
}: {
  name: AppActionIconName;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ flexShrink: 0, height: size, width: size }, style]}>
      <SvgXml height={size} width={size} xml={flatIconSvg(name)} />
    </View>
  );
}
