import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { styles as appStyles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import { bauhausColors, textColors } from '../../theme/bauhaus';
import type { NotificationSettings } from '../../types/settings';
import { AppActionIcon } from './AppActionIcon';
import { DoodleIcon } from './DoodleIcon';
import { NotificationToggleRow } from './DustWidgets';

export type NotificationChoice = Pick<NotificationSettings, 'calendarReminders' | 'dustSpikeAlerts' | 'weatherMorningAlerts' | 'weatherWarningAlerts'>;

// 설정 > 알림의 줄과 같은 이름·설명
const ROWS: { description: string; key: keyof NotificationChoice; label: string }[] = [
  { description: '일정 전, 그 시간 날씨와 함께', key: 'calendarReminders', label: '일정 알림' },
  { description: '아침 7시 · 일정 날씨가 바뀔 때 · 일요일 저녁 주간 일정', key: 'weatherMorningAlerts', label: '아침 날씨 알림' },
  { description: '미세먼지 나쁜 날 하루 한 번', key: 'dustSpikeAlerts', label: '미세먼지 나쁨 알림' },
  { description: '비·눈·강풍 예보나 특보가 나올 때', key: 'weatherWarningAlerts', label: '비·눈·특보 알림' },
];

// 일정을 저장한 뒤 휴대폰 권한 창보다 먼저 뜨는 시트: 받을 알림을 고르고 '허용하기'를 누르면 권한 창이 뜬다.
// 모양은 확인 시트(ConfirmSheet)와 같고, 바깥·뒤로 가기는 '나중에'와 같다.
export function NotificationChoiceSheet({ initial, onAllow, onLater }: {
  initial: NotificationChoice;
  onAllow: (choice: NotificationChoice) => void;
  onLater: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [choice, setChoice] = useState(initial);
  const nothing = ROWS.every((row) => !choice[row.key]);
  return (
    <Modal animationType="fade" onRequestClose={onLater} statusBarTranslucent transparent visible>
      <View style={local.root}>
        <Pressable accessibilityLabel="나중에" onPress={onLater} style={local.backdrop} />
        <View accessibilityViewIsModal style={[local.sheet, { paddingBottom: insets.bottom + 6 }]}>
          <View style={local.handle} />
          <View style={local.header}>
            <AppActionIcon name="notification" size={24} />
            <Text accessibilityRole="header" style={local.title}>알림 받기</Text>
          </View>
          <View style={local.rows}>
            {ROWS.map((row) => (
              <NotificationToggleRow
                description={row.description}
                key={row.key}
                label={row.label}
                onValueChange={(value) => setChoice((current) => ({ ...current, [row.key]: value }))}
                value={choice[row.key]}
              />
            ))}
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: nothing }}
              disabled={nothing}
              onPress={() => onAllow(choice)}
              style={({ pressed }) => [appStyles.notificationRow, nothing && appStyles.notificationRowDisabled, pressed && appStyles.pressedFeedback]}
            >
              <Text style={[appStyles.notificationLabel, { color: accentTone }]}>허용하기</Text>
              <DoodleIcon name="chevron-forward" size={17} />
            </Pressable>
          </View>
          <Pressable accessibilityRole="button" hitSlop={8} onPress={onLater} style={({ pressed }) => [local.cancel, pressed && appStyles.pressedFeedback]}>
            <Text style={local.cancelText}>나중에</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const local = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(15, 20, 30, 0.45)', flex: 1 },
  cancel: { alignItems: 'center', justifyContent: 'center', minHeight: 52 },
  cancelText: { color: textColors.secondary, fontSize: 15, fontWeight: '600' },
  handle: { alignSelf: 'center', backgroundColor: bauhausColors.border, borderRadius: 3, height: 5, marginBottom: 16, width: 38 },
  header: { alignItems: 'center', flexDirection: 'row', gap: 9 },
  root: { flex: 1, justifyContent: 'flex-end' },
  rows: { borderTopColor: '#ECECEF', borderTopWidth: 1, marginTop: 18 },
  sheet: { backgroundColor: bauhausColors.white, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 20, paddingTop: 10 },
  title: { color: textColors.heading, fontSize: 18, fontWeight: '700' },
});
