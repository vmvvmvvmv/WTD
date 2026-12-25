import { type ReactNode, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { dustGradeLabel } from '../../features/dashboard/bestOutingWindow';
import type { WalkTip } from '../../features/walk/walkTip';
import { previousSame, weatherAverages, weekOf, type WalkRow } from '../../features/walk/walkViews';
import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import { textColors } from '../../theme/bauhaus';
import { useSceneInk } from '../../theme/weatherTheme';
import { startOfWeek } from '../calendar/calendarUtils';
import { WeatherIcon, weatherIconKind } from '../shared/WeatherIcon';
import { WalkDetailSheet } from './WalkDetailSheet';
import { WalkWeek } from './WalkWeek';

const KIND_NAME = { clear: '맑음', cloudy: '흐림', rain: '비', snow: '눈' } as const;
const hourText = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

// '건강' 탭: 끝난 실외 일정의 걸음·칼로리 → 날씨별 평균 걸음 → 걷기 좋은 시간.
export function HealthPanel({ available, blocked, enabled, headColor, onAddWalk, onTurnOn, rows, tip, today, whoDust }: {
  available: boolean;
  // 켜 두었는데 휴대폰 설정에서 권한이 꺼짐
  blocked: boolean;
  enabled: boolean;
  headColor: string;
  onAddWalk: (tip: WalkTip) => void;
  onTurnOn: () => void;
  rows: WalkRow[];
  tip: WalkTip | null;
  today: string;
  whoDust?: boolean;
}) {
  const ink = useSceneInk();
  const thisWeek = startOfWeek(today);
  // null이면 이번 주(자정을 넘겨도 따라감)
  const [moved, setMoved] = useState<string | null>(null);
  const [opened, setOpened] = useState<WalkRow | null>(null);
  const sunday = moved ?? thisWeek;
  const week = useMemo(() => weekOf(rows, sunday), [rows, sunday]);
  const averages = useMemo(() => weatherAverages(rows, today), [rows, today]);
  const most = Math.max(...averages.map((item) => item.steps));
  // rows는 최근 것부터
  const firstWeek = rows.length > 0 ? startOfWeek(rows[rows.length - 1].date) : thisWeek;

  const head = (text: string, action?: ReactNode) => (
    <View style={[local.notice, { backgroundColor: headColor }]}>
      <Text style={[local.noticeText, { color: ink.main }]}>{text}</Text>
      {action}
    </View>
  );
  const headAction = (label: string) => (
    <Pressable accessibilityRole="button" onPress={onTurnOn} style={({ pressed }) => [local.noticeAction, pressed && styles.pressedFeedback]}>
      <Text style={[local.noticeActionText, { color: ink.main }]}>{label}</Text>
    </Pressable>
  );
  return (
    <View>
      {!available ? head('이 휴대폰에서는 걸음을 셀 수 없어요') : !enabled ? head('마친 실외 일정의 걸음과 칼로리', headAction('기록 켜기')) : (
        <>
          {blocked && head('신체 활동 권한이 꺼져 기록이 멈췄어요', headAction('권한 켜기'))}
          <WalkWeek firstWeek={firstWeek} headColor={headColor} onMove={setMoved} onOpenRow={setOpened} sunday={sunday} today={today} week={week} />
          {averages.length > 0 && (
            <View style={local.section}>
              <Text accessibilityRole="header" style={local.title}>날씨별 평균 걸음 <Text style={local.titleNote}>최근 4주</Text></Text>
              {averages.map(({ kind, steps }) => (
                <View accessibilityLabel={`${KIND_NAME[kind]} ${steps.toLocaleString('ko-KR')}걸음`} accessible key={kind} style={local.barRow}>
                  <Text style={local.barName}>{KIND_NAME[kind]}</Text>
                  <View style={local.barRoom}>
                    <View style={[local.bar, { flex: steps / most }]} />
                    <Text style={local.barValue}>{steps.toLocaleString('ko-KR')}</Text>
                    <View style={{ flex: 1 - steps / most }} />
                  </View>
                </View>
              ))}
            </View>
          )}
        </>
      )}
      {tip && (
        <View style={local.section}>
          <Text accessibilityRole="header" style={[local.title, local.titleLine]}>걷기 좋은 시간</Text>
          <View style={local.tip}>
            <WeatherIcon kind={weatherIconKind(tip.label)} size={32} />
            <View style={local.tipText}>
              <Text style={local.tipTime}>{`${tip.date === today ? '오늘' : '내일'} ${hourText(tip.startHour)}~${hourText(tip.endHour)}`}</Text>
              <Text style={local.tipMeta}>
                {[[tip.label, tip.temperature !== undefined && `${Math.round(tip.temperature)}°`].filter(Boolean).join(' '), tip.pm10 !== undefined && `미세먼지 ${dustGradeLabel(tip.pm10, whoDust)}`].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Pressable accessibilityRole="button" hitSlop={12} onPress={() => onAddWalk(tip)} style={({ pressed }) => pressed && styles.pressedFeedback}>
              <Text style={[styles.dayFlowAction, { color: accentTone }]}>일정에 넣기</Text>
            </Pressable>
          </View>
        </View>
      )}
      <WalkDetailSheet onClose={() => setOpened(null)} previous={opened ? previousSame(rows, opened) : undefined} row={opened} />
    </View>
  );
}

const local = StyleSheet.create({
  bar: { backgroundColor: '#8FC1FF', borderBottomRightRadius: 4, borderTopRightRadius: 4, height: 9 },
  barName: { color: textColors.secondary, fontSize: 13, fontWeight: '500', minWidth: 44 },
  barRoom: { alignItems: 'center', flex: 1, flexDirection: 'row' },
  barRow: { alignItems: 'center', flexDirection: 'row', minHeight: 24 },
  barValue: { color: textColors.primary, fontSize: 13, fontWeight: '700', marginLeft: 8 },
  notice: { paddingBottom: 12, paddingHorizontal: 20, paddingTop: 4 },
  noticeAction: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 48, paddingRight: 24 },
  noticeActionText: { fontSize: 17, fontWeight: '700', textDecorationLine: 'underline' },
  noticeText: { fontSize: 20, fontWeight: '700', lineHeight: 29 },
  section: { backgroundColor: '#FFFFFF', borderTopColor: '#ECECEF', borderTopWidth: 1, marginTop: 8, paddingBottom: 12, paddingHorizontal: 20, paddingTop: 18 },
  tip: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 66 },
  tipMeta: { color: textColors.secondary, fontSize: 13, fontWeight: '500', lineHeight: 18 },
  tipText: { flex: 1 },
  tipTime: { color: textColors.primary, fontSize: 16, fontWeight: '600', lineHeight: 22 },
  title: { color: textColors.primary, fontSize: 19, fontWeight: '700', lineHeight: 28, paddingBottom: 6 },
  titleLine: { borderBottomColor: '#ECECEF', borderBottomWidth: 1, paddingBottom: 12 },
  titleNote: { color: textColors.secondary, fontSize: 12, fontWeight: '500' },
});
