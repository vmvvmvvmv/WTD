import { Fragment, type ReactNode, useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type BestOutingWindow, bestOutingWindowText, dustGradeLabel, type OutingHour } from '../../features/dashboard/bestOutingWindow';
import { dayOrder, walkTitle } from '../../features/dashboard/dayCapsules';
import { loadDayFrame, saveDayFrame } from '../../storage/appStorage';
import { DEFAULT_DAY_FRAME } from '../../storage/parseStoredValues';
import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import { bauhausColors, textColors } from '../../theme/bauhaus';
import { getWeatherVisualKind } from '../../utils/weather';
import { eventTone } from '../calendar/calendarUtils';
import { TimeWheelPicker } from '../calendar/editor/TimeWheelPicker';
import { WeatherIcon } from '../shared/WeatherIcon';
import { nightIconKind } from './hourGraph';

type Field = 'wake' | 'sleep';
const TITLES: Record<Field, string> = { sleep: '취침', wake: '기상' };

// 하루의 틀: 기상 → 내 일정(없으면 점선 캡슐 '일정 추가', 캘린더에 일정이 하나도 없으면 그 위에 오늘 산책하기 좋은 시간을 흐리게) → 수면, 시간 순서대로. 기상·수면은 일정이 아니라 화면에만 보이고, 누르면 시각을 바꿈
export function DayFrame({ events, onAdd, today, tomorrow, walk, whoDust }: {
  events: { end: number; id: string; node: ReactNode; start: number }[];
  onAdd?: () => void;
  today: { date: string; hours: OutingHour[] };
  tomorrow: { date: string; hours: OutingHour[] };
  // 오늘 남은 시간 중 산책하기 좋은 때. 없으면 추천 줄도 없음
  walk?: BestOutingWindow | null;
  whoDust?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [frame, setFrame] = useState(DEFAULT_DAY_FRAME);
  const [editing, setEditing] = useState<{ field: Field; time: string } | null>(null);
  useEffect(() => { void loadDayFrame().then(setFrame); }, []);

  const save = () => {
    if (!editing) return;
    const next = { ...frame, [editing.field]: editing.time };
    setFrame(next);
    void saveDayFrame(next);
    setEditing(null);
  };

  const now = new Date();
  const row = (field: Field) => {
    const time = frame[field];
    // 수면이 기상보다 이르면 자정을 넘긴 것이라 내일 날씨
    const nextDay = field === 'sleep' && time <= frame.wake;
    const day = nextDay ? tomorrow : today;
    const hour = Number(time.slice(0, 2));
    const at = day.hours.find((item) => item.hour === hour);
    const kind = at ? nightIconKind(getWeatherVisualKind(at.weatherLabel), day.date, hour) : 'unknown';
    const temperature = at?.temperature === undefined ? '' : `${Math.round(at.temperature)}°`;
    const dust = dustGradeLabel(at?.pm10, whoDust);
    const meta = [at?.weatherLabel, dust && `미세먼지 ${dust}`].filter(Boolean).join(' · ');
    const timeText = nextDay ? `내일 ${time}` : time;
    // 이미 지난 기상·수면은 지난 일정처럼 흐리게.
    const passed = !nextDay && new Date(`${today.date}T${time}:00`) < now;
    return (
      <Pressable
        accessibilityHint="시각을 바꿔요"
        accessibilityLabel={[TITLES[field], timeText, meta, temperature].filter(Boolean).join(', ')}
        accessibilityRole="button"
        onPress={() => setEditing({ field, time })}
        style={({ pressed }) => [styles.dayCapsuleRow, passed && styles.dayCapsuleDone, pressed && styles.pressedFeedback]}
      >
        <View style={[styles.dayCapsule, styles.dayCapsuleQuiet]}><WeatherIcon kind={kind} size={30} /></View>
        <View style={styles.dayCapsuleBody}>
          <Text style={styles.dayCapsuleTime}>{timeText}</Text>
          <Text style={[styles.dayCapsuleTitle, styles.dayCapsuleTitleQuiet]}>{TITLES[field]}</Text>
          {!!meta && <Text numberOfLines={2} style={[styles.dayCapsuleMeta, styles.dayCapsuleTextQuiet]}>{meta}</Text>}
        </View>
        {!!temperature && <View style={styles.dayCapsuleSide}><Text style={[styles.dayCapsuleTemp, styles.dayCapsuleTextQuiet]}>{temperature}</Text></View>}
      </Pressable>
    );
  };
  const hourText = (hour: number) => `${String(hour).padStart(2, '0')}:00`;
  const walkTime = walk ? `${hourText(walk.startHour)}~${hourText(walk.endHour)}` : '';
  const walkMeta = walk ? bestOutingWindowText(walk, whoDust).details : '';
  const link = (height: number, dashes = 1) => (
    <View style={[styles.dayCapsuleLink, { height }]}>{Array.from({ length: dashes }, (_, dash) => <View key={dash} style={styles.dayCapsuleDash} />)}</View>
  );

  return (
    <>
      {events.length > 0 && dayOrder(events, frame).map((item, index) => (
        <Fragment key={item.kind === 'event' ? item.event.id : item.kind}>
          {index > 0 && (item.free ? link(26, 3) : link(6))}
          {item.kind === 'event' ? item.event.node : row(item.kind)}
        </Fragment>
      ))}
      {events.length === 0 && <>
      {row('wake')}
      {link(12)}
      {walk && (
        <>
          <View accessibilityLabel={[walkTitle(walk.startHour), walkTime, walkMeta].filter(Boolean).join(', ')} accessible style={[styles.dayCapsuleRow, local.walk]}>
            <View style={[styles.dayCapsule, local.walkCapsule]}><WeatherIcon kind={nightIconKind(getWeatherVisualKind(walk.weatherLabel), today.date, walk.startHour)} size={30} /></View>
            <View style={styles.dayCapsuleBody}>
              <Text style={styles.dayCapsuleTime}>{walkTime}</Text>
              <Text style={styles.dayCapsuleTitle}>{walkTitle(walk.startHour)}</Text>
              {!!walkMeta && <Text style={styles.dayCapsuleMeta}>{walkMeta}</Text>}
            </View>
          </View>
          {link(12)}
        </>
      )}
      <Pressable accessibilityLabel="오늘 일정 추가" accessibilityRole="button" onPress={onAdd} style={({ pressed }) => [styles.dayCapsuleRow, pressed && styles.pressedFeedback]}>
        <View style={[styles.dayCapsule, styles.dayCapsuleEmpty]}><Text style={[styles.dayCapsulePlus, { color: accentTone }]}>+</Text></View>
        <View style={styles.dayCapsuleBody}><Text style={[styles.dayCapsuleTitle, { color: accentTone }]}>일정 추가</Text></View>
      </Pressable>
      {link(12)}
      {row('sleep')}
      </>}
      <Modal animationType="fade" onRequestClose={() => setEditing(null)} statusBarTranslucent transparent visible={!!editing}>
        <View style={local.root}>
          <Pressable accessibilityLabel="취소" onPress={() => setEditing(null)} style={local.backdrop} />
          {editing && (
            <View accessibilityViewIsModal style={[local.sheet, { paddingBottom: insets.bottom + 6 }]}>
              <View style={local.handle} />
              <Text accessibilityRole="header" style={local.title}>{`${TITLES[editing.field]} 시각`}</Text>
              <TimeWheelPicker onChange={(time) => setEditing((current) => current && { ...current, time })} value={editing.time} />
              <Pressable accessibilityRole="button" onPress={save} style={({ pressed }) => [styles.festivalDetailAdd, { backgroundColor: accentTone }, pressed && styles.pressedFeedback]}>
                <Text style={styles.festivalDetailAddText}>저장</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => setEditing(null)} style={({ pressed }) => [local.cancel, pressed && styles.pressedFeedback]}>
                <Text style={local.cancelText}>취소</Text>
              </Pressable>
            </View>
          )}
        </View>
      </Modal>
    </>
  );
}

// 확인 시트(ConfirmSheet)와 같은 모양
const local = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(15, 20, 30, 0.45)', flex: 1 },
  cancel: { alignItems: 'center', justifyContent: 'center', minHeight: 52 },
  cancelText: { color: textColors.secondary, fontSize: 15, fontWeight: '600' },
  // 진짜 일정과 헷갈리지 않게 흐리게
  walk: { opacity: 0.6 },
  walkCapsule: { backgroundColor: eventTone({ activityType: 'outdoor' }), minHeight: 72 },
  handle: { alignSelf: 'center', backgroundColor: bauhausColors.border, borderRadius: 3, height: 5, marginBottom: 16, width: 38 },
  root: { flex: 1, justifyContent: 'flex-end' },
  sheet: { backgroundColor: bauhausColors.white, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 20, paddingTop: 10 },
  title: { color: textColors.heading, fontSize: 18, fontWeight: '700', marginBottom: 12 },
});
