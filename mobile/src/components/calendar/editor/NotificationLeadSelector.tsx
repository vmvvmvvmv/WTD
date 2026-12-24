import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { addRecentLead, alertClock, leadLabel, leadMinutes, MAX_LEADS, normalizeLeads, PRESET_LEADS } from '../../../features/calendar/notificationLeads';
import { askExactAlarmIfNeeded } from '../../../notifications/exactAlarm';
import { loadCalendarRecentLeads, saveCalendarRecentLeads } from '../../../storage/appStorage';
import { styles } from '../../../styles/appStyles';
import { accentTone } from '../../../theme/appTheme';
import { textColors } from '../../../theme/bauhaus';
import { AppActionIcon } from '../../shared/AppActionIcon';
import { DoodleIcon } from '../../shared/DoodleIcon';
import { TimeWheelColumn } from './TimeWheelPicker';

// hours: 한 칸이 몇 시간인지.
const UNITS = [
  { hours: 1 / 60, label: '분 전', max: 59 },
  { hours: 1, label: '시간 전', max: 23 },
  { hours: 24, label: '일 전', max: 7 },
];

const row = { alignItems: 'center', borderBottomColor: '#EEF0F4', borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', minHeight: 56 } as const;
const rowText = { color: textColors.primary, fontSize: 17, fontWeight: '600' } as const;
const caption = { color: textColors.secondary, fontSize: 13, fontWeight: '600', marginBottom: 10, marginTop: 24 } as const;

// 타임라인의 동그라미와 점선(홈 일정 가이드와 같은 모양).
const node = { alignItems: 'center', borderRadius: 22, height: 44, justifyContent: 'center', width: 44 } as const;
const connector = { borderColor: '#D5D9E2', borderLeftWidth: 1.5, borderStyle: 'dashed', flex: 1, marginVertical: 4 } as const;

// 칩은 한 줄에 3개.
const chip = { flexBasis: '31%', minHeight: 40 } as const;

export function NotificationLeadSelector({ leads, onChangeLeads, startAt }: {
  // 일정 시작(ms). 알림이 울릴 시각을 보여 줄 때 씀.
  startAt: number;
  leads: number[];
  onChangeLeads: (leads: number[]) => void;
}) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [wheelOpen, setWheelOpen] = useState(false);
  const [amount, setAmount] = useState(20);
  const [unitIndex, setUnitIndex] = useState(0);
  const [recent, setRecent] = useState<number[]>([]);

  useEffect(() => {
    if (open) void loadCalendarRecentLeads().then(setRecent);
  }, [open]);

  const unit = UNITS[unitIndex];
  const [now, setNow] = useState(() => Date.now());
  // 먼저 울리는 것부터(위에서 아래로 시간 순).
  const alerts = [...leads].reverse().map((lead) => {
    const time = startAt - leadMinutes(lead) * 60_000;
    return { clock: alertClock(time, startAt), lead, passed: time <= now };
  });
  const allPassed = alerts.length > 0 && alerts.every((alert) => alert.passed);
  const has = (hours: number) => leads.some((lead) => leadMinutes(lead) === leadMinutes(hours));
  const add = (hours: number) => {
    onChangeLeads(normalizeLeads([...leads, hours]));
    askExactAlarmIfNeeded();
  };
  const addCustom = () => {
    const hours = amount * unit.hours;
    add(hours);
    const next = addRecentLead(recent, hours);
    setRecent(next);
    void saveCalendarRecentLeads(next);
    setWheelOpen(false);
  };

  return (
    <View style={{ flex: 1 }}>
      <Pressable accessibilityLabel="알림 시간 고르기" accessibilityRole="button" onPress={() => { setNow(Date.now()); setOpen(true); }} style={({ pressed }) => [styles.calendarSheetRowAction, { paddingVertical: 8 }, pressed && styles.pressedFeedback]}>
        <View style={{ flex: 1, gap: 8 }}>
          {!alerts.length && <Text style={rowText}>알림 없음</Text>}
          {alerts.map(({ clock, lead, passed }) => (
            <View key={leadMinutes(lead)} style={{ alignItems: 'baseline', flexDirection: 'row', gap: 10 }}>
              <Text style={[rowText, passed && { color: textColors.muted }]}>{leadLabel(lead)}</Text>
              <Text style={{ color: textColors.muted, fontSize: 13, fontWeight: '600' }}>{passed ? (allPassed && startAt > now && lead === leads[0] ? `지남 · ${alertClock(startAt, startAt)}에 알려요` : '지남') : clock}</Text>
            </View>
          ))}
        </View>
        <DoodleIcon name="chevron-forward" size={20} />
      </Pressable>
      <Modal animationType="slide" visible={open} onRequestClose={() => setOpen(false)}>
        <View style={{ backgroundColor: '#ffffff', flex: 1, paddingBottom: insets.bottom }}>
          <View style={[styles.calendarEditorHeader, { minHeight: 64 + insets.top, paddingTop: Math.max(12, insets.top) }]}>
            <Pressable accessibilityLabel="일정 입력으로 돌아가기" onPress={() => setOpen(false)} style={({ pressed }) => [styles.calendarEditorHeaderButton, pressed && styles.pressedFeedback]}>
              <DoodleIcon name="chevron-back" size={26} />
            </Pressable>
            <Text style={styles.calendarEditorHeaderTitle}>알림</Text>
            <View style={styles.calendarEditorHeaderButton} />
          </View>
          <ScrollView contentContainerStyle={{ paddingBottom: 24, paddingHorizontal: 22 }}>
            <Text style={[caption, { marginTop: 6 }]}>{alerts.length ? `알림 ${alerts.length}개` : '알림이 없어요'}</Text>
            {alerts.map(({ clock, lead, passed }) => (
              <View key={leadMinutes(lead)} style={{ flexDirection: 'row', gap: 14 }}>
                <View style={{ alignItems: 'center', width: 44 }}>
                  <View style={[node, { backgroundColor: passed ? '#F0F1F4' : '#E7EDF7', opacity: passed ? 0.6 : 1 }]}>
                    <AppActionIcon name="notification" size={24} />
                  </View>
                  <View style={connector} />
                </View>
                <View style={{ flex: 1, minHeight: 68, paddingTop: 2 }}>
                  <Text style={[rowText, { fontSize: 19 }, passed && { color: textColors.muted }]}>{clock}</Text>
                  <Text style={{ color: textColors.muted, fontSize: 13, fontWeight: '600', marginTop: 2 }}>{leadLabel(lead)}{passed ? ' · 지남' : ''}</Text>
                </View>
                <Pressable accessibilityLabel={`${leadLabel(lead)} 알림 지우기`} hitSlop={14} onPress={() => onChangeLeads(leads.filter((value) => value !== lead))} style={({ pressed }) => [{ paddingTop: 12 }, pressed && styles.pressedFeedback]}>
                  <DoodleIcon name="close" size={18} />
                </Pressable>
              </View>
            ))}
            {alerts.length > 0 && (
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 14 }}>
                <View style={{ alignItems: 'center', width: 44 }}>
                  <View style={{ backgroundColor: accentTone, borderRadius: 7, height: 14, width: 14 }} />
                </View>
                <Text style={{ color: accentTone, fontSize: 15, fontWeight: '700' }}>{alertClock(startAt, startAt)} 일정 시작</Text>
              </View>
            )}
            {allPassed && startAt > now && <Text style={[caption, { marginTop: 10 }]}>일정이 시작할 때 알려요</Text>}
            {leads.length >= MAX_LEADS ? (
              <Text style={caption}>알림은 {MAX_LEADS}개까지 넣을 수 있어요</Text>
            ) : (
              <>
                <Text style={caption}>알림 추가</Text>
                {[PRESET_LEADS, recent].map((group, index) => {
                  const shown = group.filter((hours) => !has(hours));
                  if (!shown.length) return null;
                  return (
                    <View key={index}>
                      {index === 1 && <Text style={[caption, { marginTop: 12 }]}>최근 직접 설정</Text>}
                      <View style={styles.calendarDurationRow}>
                        {shown.map((hours) => (
                          <Pressable key={leadMinutes(hours)} accessibilityLabel={`${leadLabel(hours)} 알림 추가`} onPress={() => add(hours)} style={({ pressed }) => [styles.calendarDurationChip, chip, pressed && styles.pressedFeedback]}>
                            <Text style={[styles.calendarDurationChipText, { fontSize: 14 }]}>{leadLabel(hours)}</Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  );
                })}
                <Pressable accessibilityState={{ expanded: wheelOpen }} onPress={() => setWheelOpen(!wheelOpen)} style={({ pressed }) => [row, { borderBottomWidth: 0, marginTop: 6 }, pressed && styles.pressedFeedback]}>
                  <Text style={[rowText, { color: accentTone }]}>＋ 직접 설정</Text>
                  <DoodleIcon name={wheelOpen ? 'chevron-up' : 'chevron-down'} size={18} />
                </Pressable>
                {wheelOpen && (
                  <>
                    <View style={styles.calendarTimeWheelViewport}>
                      <View pointerEvents="none" style={[styles.calendarTimeWheelSelection, { borderColor: accentTone }]} />
                      <TimeWheelColumn labels={Array.from({ length: unit.max }, (_, i) => String(i + 1))} selectedIndex={amount - 1} onSelect={(i) => setAmount(i + 1)} />
                      <TimeWheelColumn
                        labels={UNITS.map((item) => item.label)}
                        selectedIndex={unitIndex}
                        onSelect={(i) => { setUnitIndex(i); setAmount((value) => Math.min(value, UNITS[i].max)); }}
                      />
                      <View pointerEvents="none" style={styles.calendarTimeWheelFadeTop} />
                      <View pointerEvents="none" style={styles.calendarTimeWheelFadeBottom} />
                    </View>
                    <Pressable onPress={addCustom} style={({ pressed }) => [{ alignSelf: 'center', backgroundColor: accentTone, borderRadius: 999, marginTop: 10, paddingHorizontal: 34, paddingVertical: 11 }, pressed && styles.pressedFeedback]}>
                      <Text style={{ color: '#ffffff', fontSize: 15, fontWeight: '700' }}>추가</Text>
                    </Pressable>
                  </>
                )}
              </>
            )}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}
