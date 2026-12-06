import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { type StyleProp, View, type ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { doodleGlyphSvg } from './flatIcons';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

// Ionicons 자리에 그대로 끼우는 손그림 아이콘. 그림이 없는 이름은 Ionicons로 그린다.
// color를 빼면 기본 남색·파랑으로 그린다. 파란 강조색을 넘기면 파란 면과 겹쳐 흐려지니 빼고 쓴다.
export function DoodleIcon({ accessibilityLabel, color, name, size = 20, style }: { accessibilityLabel?: string; color?: string; name: IoniconName; size?: number; style?: StyleProp<ViewStyle> }) {
  const xml = doodleGlyphSvg(name, color);
  if (!xml) return <Ionicons color={color ?? '#1E2350'} name={name} size={size} style={style} accessibilityLabel={accessibilityLabel} />;
  return <View accessibilityLabel={accessibilityLabel} accessible={!!accessibilityLabel} style={style}><SvgXml height={size} width={size} xml={xml} /></View>;
}
