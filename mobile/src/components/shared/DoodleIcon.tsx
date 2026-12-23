import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { type StyleProp, View, type ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { doodleGlyphSvg } from './flatIcons';

type IoniconName = ComponentProps<typeof Ionicons>['name'];
// 'wind'는 Ionicons에 없고 flatIcons에만 있는 그림
export type DoodleIconName = IoniconName | 'wind';

// Ionicons 자리에 그대로 끼우는 손그림 아이콘. 그림이 없는 이름은 Ionicons로 그린다.
// color를 빼면 기본 남색·파랑으로 그린다. 파란 강조색을 넘기면 파란 면과 겹쳐 흐려지니 빼고 쓴다.
export function DoodleIcon({ accessibilityLabel, color, name, noSpark, size = 20, solid, style }: { accessibilityLabel?: string; color?: string; noSpark?: boolean; solid?: boolean; name: DoodleIconName; size?: number; style?: StyleProp<ViewStyle> }) {
  // noSpark: 귀퉁이 반짝이를 빼 그림이 칸 가운데에 오게 한다(탭 바처럼 가운데 정렬이 눈에 띄는 곳).
  const raw = doodleGlyphSvg(name, color, solid);
  const xml = raw && noSpark ? raw.replace(/<path d="M[\d.]+ [\d.]+Q[^"]*Z" fill="[^"]*"\/>/g, '') : raw;
  if (!xml) return <Ionicons color={color ?? '#1C1C22'} name={name as IoniconName} size={size} style={style} accessibilityLabel={accessibilityLabel} />;
  return <View accessibilityLabel={accessibilityLabel} accessible={!!accessibilityLabel} style={style}><SvgXml height={size} width={size} xml={xml} /></View>;
}
