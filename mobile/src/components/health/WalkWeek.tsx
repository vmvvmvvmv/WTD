import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { WalkRow, weekOf } from '../../features/walk/walkViews';
import { styles } from '../../styles/appStyles';
import { textColors } from '../../theme/bauhaus';
import { useSceneInk } from '../../theme/weatherTheme';
import { addDays, buildWeekCells, formatSelectedDateTitle, weekdayLabels, weekLabel } from '../calendar/calendarUtils';
import { DoodleIcon } from '../shared/DoodleIcon';
import { WeatherIcon, weatherIconKind } from '../shared/WeatherIcon';

export const STEP_COLOR = '#1F62B0';
export const KCAL_COLOR = '#B4530F';
export const stepText = (steps: number) => `${steps.toLocaleString('ko-KR')}걸음`;
export const kcalText = (kcal: number) => `약 ${kcal.toLocaleString('ko-KR')}kcal`;

const weekName = (sunday: string, thisWeek: string) => {
  if (sunday === thisWeek) return '이번 주';
  return sunday === addDays(thisWeek, -7) ? '지난주' : weekLabel(sunday).replace(/^\d+년 /, '');
};

// 건강 탭의 한 주(9안): 날짜 줄과 점 → 한 주 합계 → 날짜별 묶음. 켜기 창의 휴대폰 그림도 이것을 그대로 줄여 보여 준다.
export function WalkWeek({ firstWeek, headColor, onMove, onOpenRow, sunday, today, week }: {
  // 첫 기록이 있는 주(일요일)
  firstWeek: string;
  headColor: string;
  onMove?: (sunday: string) => void;
  onOpenRow?: (row: WalkRow) => void;
  sunday: string;
  today: string;
  week: ReturnType<typeof weekOf>;
}) {
  const ink = useSceneInk();
  const thisWeek = addDays(today, -new Date(`${today}T00:00:00`).getDay());
  const arrow = (days: number, label: string, disabled: boolean) => (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => onMove?.(addDays(sunday, days))}
      style={({ pressed }) => [local.arrow, disabled && local.dim, pressed && styles.pressedFeedback]}
    >
      <DoodleIcon color={ink.main} name={days < 0 ? 'chevron-back' : 'chevron-forward'} noSpark size={22} />
    </Pressable>
  );
  return (
    <>
      <View style={[local.head, { backgroundColor: headColor }]}>
        <View style={local.weekRow}>
          {arrow(-7, '이전 주', sunday <= firstWeek)}
          <Text accessibilityLiveRegion="polite" numberOfLines={1} style={[local.weekName, { color: ink.main }]}>{weekName(sunday, thisWeek)}</Text>
          {arrow(7, '다음 주', sunday >= thisWeek)}
        </View>
        <View style={local.days}>
          {buildWeekCells(sunday).map(({ date, day }, index) => {
            const walked = week.walked.includes(date);
            const isToday = date === today;
            return (
              <View accessibilityLabel={`${day}일 ${weekdayLabels[index]}요일${isToday ? ', 오늘' : ''}${walked ? ', 걸은 날' : ''}`} accessible key={date} style={[local.day, date > today && local.dim]}>
                <Text style={[local.dayName, { color: ink.main }]}>{weekdayLabels[index]}</Text>
                <View style={[local.dayCircle, isToday && local.today]}>
                  <Text style={[local.dayNumber, { color: isToday ? textColors.primary : ink.main }]}>{day}</Text>
                </View>
                <View style={[local.dot, walked && { backgroundColor: ink.main }]} />
              </View>
            );
          })}
        </View>
      </View>
      <View style={local.section}>
        {week.count === 0 ? (
          <View accessible style={local.empty}>
            <Text style={local.emptyTitle}>기록된 걸음이 없어요</Text>
            <Text style={local.quiet}>실외 일정이 끝나면 여기에 표시돼요</Text>
          </View>
        ) : (
          <>
            <View accessible style={local.total}>
              <Text style={[local.totalSteps, { color: STEP_COLOR }]}>{stepText(week.steps)}</Text>
              <Text style={local.totalSide}>
                {`${week.count}번`}
                {week.kcal !== undefined && <Text>{' · '}<Text style={{ color: KCAL_COLOR }}>{kcalText(week.kcal)}</Text></Text>}
              </Text>
            </View>
            {week.days.map(({ date, rows }, dayIndex) => (
              <View key={date}>
                <View style={local.dateRow}>
                  <Text style={local.dateText}>{formatSelectedDateTitle(date)}</Text>
                  {rows.length > 1 && (
                    <Text style={local.dateText}>
                      {[stepText(rows.reduce((sum, row) => sum + row.record.steps, 0)), rows[0].kcal !== undefined && kcalText(rows.reduce((sum, row) => sum + (row.kcal ?? 0), 0))].filter(Boolean).join(' · ')}
                    </Text>
                  )}
                </View>
                {rows.map((row, index) => {
                  const weather = row.record.weather?.label;
                  const last = dayIndex === week.days.length - 1 && index === rows.length - 1;
                  return (
                    <Pressable
                      accessibilityHint="자세히 봐요"
                      accessibilityLabel={[row.title, row.timeLabel, weather, stepText(row.record.steps), row.kcal !== undefined && kcalText(row.kcal)].filter(Boolean).join(', ')}
                      accessibilityRole="button"
                      key={row.record.id}
                      onPress={() => onOpenRow?.(row)}
                      style={({ pressed }) => [local.row, !last && local.rowLine, pressed && styles.pressedFeedback]}
                    >
                      {weather ? <WeatherIcon kind={weatherIconKind(weather)} size={32} /> : <View style={local.noIcon} />}
                      <View style={local.rowText}>
                        <Text numberOfLines={1} style={local.rowTitle}>{row.title}</Text>
                        <Text numberOfLines={1} style={local.quiet}>{row.timeLabel}</Text>
                      </View>
                      <View style={local.rowNumbers}>
                        <Text style={[local.rowNumber, { color: STEP_COLOR }]}>{stepText(row.record.steps)}</Text>
                        {row.kcal !== undefined && <Text style={[local.rowNumber, { color: KCAL_COLOR }]}>{kcalText(row.kcal)}</Text>}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </>
        )}
      </View>
    </>
  );
}

const local = StyleSheet.create({
  arrow: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  dateRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingTop: 13 },
  dateText: { color: textColors.secondary, fontSize: 13, fontWeight: '600', lineHeight: 18 },
  day: { alignItems: 'center', flex: 1 },
  dayCircle: { alignItems: 'center', borderRadius: 16, height: 32, justifyContent: 'center', marginTop: 1, width: 32 },
  dayName: { fontSize: 13, fontWeight: '500', lineHeight: 20 },
  dayNumber: { fontSize: 16, fontWeight: '600' },
  days: { flexDirection: 'row', marginHorizontal: -8 },
  dim: { opacity: 0.45 },
  dot: { borderRadius: 4, height: 7, marginTop: 3, width: 7 },
  empty: { gap: 4, paddingVertical: 18 },
  emptyTitle: { color: textColors.primary, fontSize: 16, fontWeight: '600', lineHeight: 24 },
  head: { paddingBottom: 14, paddingHorizontal: 20 },
  noIcon: { width: 32 },
  quiet: { color: textColors.secondary, fontSize: 13, fontWeight: '500', lineHeight: 18 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 60, paddingVertical: 6 },
  rowLine: { borderBottomColor: '#F0F0F2', borderBottomWidth: 1 },
  rowNumber: { fontSize: 16, fontWeight: '700', lineHeight: 22, textAlign: 'right' },
  rowNumbers: { flexShrink: 0 },
  rowText: { flex: 1 },
  rowTitle: { color: textColors.primary, fontSize: 16, fontWeight: '600', lineHeight: 22 },
  section: { backgroundColor: '#FFFFFF', paddingBottom: 10, paddingHorizontal: 20, paddingTop: 16 },
  today: { backgroundColor: '#FFFFFF' },
  total: { alignItems: 'baseline', borderBottomColor: '#ECECEF', borderBottomWidth: 1, columnGap: 12, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingBottom: 12 },
  totalSide: { color: textColors.secondary, fontSize: 15, fontWeight: '600' },
  totalSteps: { fontSize: 27, fontWeight: '700', lineHeight: 36 },
  weekName: { flex: 1, fontSize: 18, fontWeight: '700', textAlign: 'center' },
  weekRow: { alignItems: 'center', flexDirection: 'row', marginHorizontal: -12 },
});
