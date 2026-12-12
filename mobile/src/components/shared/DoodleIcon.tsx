import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';

import { textColors } from '../../theme/bauhaus';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

// 앱 전체 아이콘은 한 가지 스타일(Ionicons 선 아이콘, 한 가지 색)로 그린다. 손그림·여러 색 아이콘은 쓰지 않는다.
// 이름에 -outline 짝이 있으면 선 아이콘으로 바꾼다. solid: 색 바탕 위 '선택됨' 표시용으로 꽉 찬 아이콘을 그린다.
// noSpark는 예전 손그림 아이콘의 반짝이를 빼던 옵션이라 지금은 아무 일도 하지 않는다(부르는 곳을 그대로 두려고 남김).
export function lineIconName(name: IoniconName, solid = false): IoniconName {
  const base = name.replace(/-(outline|sharp)$/, '') as IoniconName;
  if (solid) return base in Ionicons.glyphMap ? base : name;
  const outline = `${base}-outline` as IoniconName;
  return outline in Ionicons.glyphMap ? outline : name;
}

export function DoodleIcon({ accessibilityLabel, color, name, size = 20, solid, style }: { accessibilityLabel?: string; color?: string; noSpark?: boolean; solid?: boolean; name: IoniconName; size?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <Ionicons
      accessibilityLabel={accessibilityLabel}
      color={color ?? (solid ? '#FFFFFF' : textColors.primary)}
      name={lineIconName(name, solid)}
      size={size}
      style={style as StyleProp<TextStyle>}
    />
  );
}
