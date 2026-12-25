import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { WalkRow } from '../../features/walk/walkViews';
import { styles } from '../../styles/appStyles';
import { textColors } from '../../theme/bauhaus';
import { sceneInk, WEATHER_SCENE_COLORS, weatherScene } from '../../theme/weatherTheme';
import { formatSelectedDateTitle } from '../calendar/calendarUtils';
import { HOME_BANNER_BACKGROUNDS } from '../home/HomeWeatherScene';
import { weatherIconKind } from '../shared/WeatherIcon';
import { kcalText, stepText } from './WalkWeek';

// 일정 하나의 기록: 그때 날씨 장면 위에 걸음·칼로리, 아래에 거리·걸은 시간·날씨·지난번과의 차이. 없는 값은 칸을 뺀다.
export function WalkDetailSheet({ onClose, previous, row }: { onClose: () => void; previous?: WalkRow; row: WalkRow | null }) {
  const insets = useSafeAreaInsets();
  if (!row) return null;
  const { meters, start, steps, walkMinutes, weather } = row.record;
  const scene = weatherScene(weatherIconKind(weather?.label), new Date(start).getHours());
  const ink = sceneInk(scene);
  const gap = previous && steps - previous.record.steps;
  const cells = [
    ['거리', meters >= 50 && `${(meters / 1000).toFixed(1)}km`],
    ['걸은 시간', walkMinutes > 0 && `${walkMinutes}분`],
    ['날씨', weather && [weather.label, weather.temperature !== undefined && `${Math.round(weather.temperature)}°`].filter(Boolean).join(' ')],
    [previous ? `지난번 ${formatSelectedDateTitle(previous.date)}` : '', gap !== undefined && (gap === 0 ? '같음' : `${stepText(Math.abs(gap))} ${gap > 0 ? '더' : '덜'}`)],
  ].filter((cell): cell is [string, string] => !!cell[1]);
  return (
    <Modal animationType="slide" onRequestClose={onClose} statusBarTranslucent transparent visible>
      <View style={local.root}>
        <Pressable accessibilityLabel="닫기" onPress={onClose} style={StyleSheet.absoluteFill} />
        <View accessibilityViewIsModal style={local.sheet}>
          <View style={[local.scene, { backgroundColor: WEATHER_SCENE_COLORS[scene] }]}>
            <Image accessibilityIgnoresInvertColors resizeMode="cover" source={HOME_BANNER_BACKGROUNDS[scene]} style={local.sceneImage} />
            <Text accessibilityRole="header" numberOfLines={2} style={[local.title, { color: ink.main }]}>{row.title}</Text>
            <Text numberOfLines={2} style={[local.meta, { color: ink.main }]}>{[`${formatSelectedDateTitle(row.date)} ${row.timeLabel}`, row.place].filter(Boolean).join(' · ')}</Text>
            <View style={local.numbers}>
              <Text style={[local.number, { color: ink.main }]}>{stepText(steps)}</Text>
              {row.kcal !== undefined && <Text style={[local.number, { color: ink.main }]}>{kcalText(row.kcal)}</Text>}
            </View>
          </View>
          <View style={local.cells}>
            {cells.map(([label, value]) => (
              <View accessible key={label} style={local.cell}>
                <Text style={local.cellLabel}>{label}</Text>
                <Text style={local.cellValue}>{value}</Text>
              </View>
            ))}
          </View>
          <Pressable accessibilityRole="button" onPress={onClose} style={({ pressed }) => [local.close, { marginBottom: insets.bottom + 8 }, pressed && styles.pressedFeedback]}>
            <Text style={local.closeText}>닫기</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const local = StyleSheet.create({
  cell: { borderBottomColor: '#ECECEF', borderBottomWidth: 1, paddingVertical: 12, width: '50%' },
  cellLabel: { color: textColors.secondary, fontSize: 13, fontWeight: '500', lineHeight: 18 },
  cellValue: { color: textColors.primary, fontSize: 17, fontWeight: '700', lineHeight: 24 },
  cells: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 20, paddingVertical: 6 },
  close: { alignItems: 'center', justifyContent: 'center', minHeight: 52 },
  closeText: { color: textColors.secondary, fontSize: 15, fontWeight: '600' },
  meta: { fontSize: 14, fontWeight: '500', lineHeight: 20, marginTop: 2 },
  number: { fontSize: 28, fontWeight: '700', lineHeight: 40 },
  numbers: { columnGap: 22, flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 },
  root: { backgroundColor: 'rgba(15, 20, 30, 0.45)', flex: 1, justifyContent: 'flex-end' },
  // 그림 위쪽은 바탕색과 같아 글자 뒤가 비고, 구름·언덕은 아래에만 보인다.
  scene: { minHeight: 214, overflow: 'hidden', paddingBottom: 70, paddingHorizontal: 20, paddingTop: 24 },
  sceneImage: { bottom: -96, height: 206, left: 0, position: 'absolute', width: '100%' },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 26, borderTopRightRadius: 26, overflow: 'hidden' },
  title: { fontSize: 20, fontWeight: '700', lineHeight: 28 },
});
