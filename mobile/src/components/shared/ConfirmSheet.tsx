import { useSyncExternalStore } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { styles as appStyles } from '../../styles/appStyles';
import { bauhausColors, textColors } from '../../theme/bauhaus';
import { semanticColors } from '../../theme/semanticColors';
import { AppActionIcon, type AppActionIconName } from './AppActionIcon';
import { DoodleIcon } from './DoodleIcon';

// 안드로이드 기본 알림창(Alert.alert) 대신 쓰는 확인 시트. 부르는 법은 Alert.alert와 같고(+ 줄 설명, 제목 옆 그림), 화면은 앱에 하나 둔 ConfirmHost가 그린다.
// 모양은 설정 화면 줄과 같다: 손그림 아이콘 + 제목, 고를 일은 가는 선으로 나눈 줄(설명 + 화살표, 지우는 일은 빨간 글자), 취소는 맨 아래 글자.
// 바깥·뒤로가기는 취소와 같다.
export type ConfirmButton = { description?: string; onPress?: () => void; style?: 'cancel' | 'default' | 'destructive'; text: string };
type Ask = { buttons: ConfirmButton[]; icon?: AppActionIconName; message?: string; title: string };

let current: Ask | null = null;
const listeners = new Set<() => void>();
const set = (next: Ask | null) => { current = next; listeners.forEach((listener) => listener()); };

export function askConfirm(title: string, message: string | undefined, buttons: ConfirmButton[], icon?: AppActionIconName) {
  set({ buttons, icon, message, title });
}

export function ConfirmHost() {
  const ask = useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => current);
  const insets = useSafeAreaInsets();
  const cancel = ask?.buttons.find((button) => button.style === 'cancel');
  const actions = ask?.buttons.filter((button) => button !== cancel) ?? [];
  const press = (button?: ConfirmButton) => { set(null); button?.onPress?.(); };
  return (
    <Modal animationType="fade" onRequestClose={() => press(cancel)} statusBarTranslucent transparent visible={!!ask}>
      <View style={local.root}>
        <Pressable accessibilityLabel={cancel?.text ?? '취소'} onPress={() => press(cancel)} style={local.backdrop} />
        <View accessibilityViewIsModal style={[local.sheet, { paddingBottom: insets.bottom + 6 }]}>
          <View style={local.handle} />
          <View style={local.header}>
            {!!ask?.icon && <AppActionIcon name={ask.icon} size={24} />}
            <Text accessibilityRole="header" style={local.title}>{ask?.title}</Text>
          </View>
          {!!ask?.message && <Text style={local.message}>{ask.message}</Text>}
          <View style={local.rows}>
            {actions.map((button) => (
              <Pressable
                accessibilityHint={button.description}
                accessibilityRole="button"
                key={button.text}
                onPress={() => press(button)}
                style={({ pressed }) => [appStyles.notificationRow, local.row, pressed && appStyles.pressedFeedback]}
              >
                <View style={local.rowText}>
                  <Text style={[appStyles.notificationLabel, local.rowLabel, button.style === 'destructive' && local.danger]}>{button.text}</Text>
                  {!!button.description && <Text style={appStyles.notificationDescription}>{button.description}</Text>}
                </View>
                <DoodleIcon name="chevron-forward" size={17} />
              </Pressable>
            ))}
          </View>
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => press(cancel)} style={({ pressed }) => [local.cancel, pressed && appStyles.pressedFeedback]}>
            <Text style={local.cancelText}>{cancel?.text ?? '취소'}</Text>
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
  danger: { color: semanticColors.weather.danger.tone },
  handle: { alignSelf: 'center', backgroundColor: bauhausColors.border, borderRadius: 3, height: 5, marginBottom: 16, width: 38 },
  header: { alignItems: 'center', flexDirection: 'row', gap: 9 },
  message: { color: textColors.secondary, fontSize: 14, fontWeight: '500', lineHeight: 20, marginTop: 6 },
  root: { flex: 1, justifyContent: 'flex-end' },
  row: { gap: 8, paddingVertical: 10 },
  rowLabel: { fontSize: 15 },
  rowText: { flex: 1, gap: 2 },
  rows: { borderTopColor: '#ECECEF', borderTopWidth: 1, marginTop: 18 },
  sheet: { backgroundColor: bauhausColors.white, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 20, paddingTop: 10 },
  title: { color: textColors.heading, fontSize: 18, fontWeight: '700' },
});
