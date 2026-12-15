import { useSyncExternalStore } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { styles as appStyles } from '../../styles/appStyles';
import { accentTone, onAccentChange, recolorStyles } from '../../theme/appTheme';
import { bauhausColors, textColors } from '../../theme/bauhaus';
import { semanticColors } from '../../theme/semanticColors';

// 안드로이드 기본 알림창(Alert.alert) 대신 쓰는 확인 시트. 부르는 법은 Alert.alert와 같고, 화면은 앱에 하나 둔 ConfirmHost가 그린다.
// 모양: AI 일정 등록 시트처럼 아래서 올라오는 흰 시트. 취소는 왼쪽 흰 버튼, 고를 일은 오른쪽 칠한 버튼(지우는 일은 빨강).
// 고를 일이 둘 이상이면 위아래로 쌓고 취소를 맨 아래에 둔다. 바깥·뒤로가기는 취소와 같다.
export type ConfirmButton = { onPress?: () => void; style?: 'cancel' | 'default' | 'destructive'; text: string };
type Ask = { buttons: ConfirmButton[]; message?: string; title: string };

let current: Ask | null = null;
const listeners = new Set<() => void>();
const set = (next: Ask | null) => { current = next; listeners.forEach((listener) => listener()); };

export function askConfirm(title: string, message: string | undefined, buttons: ConfirmButton[]) {
  set({ buttons, message, title });
}

export function ConfirmHost() {
  const ask = useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => current);
  const insets = useSafeAreaInsets();
  const cancel = ask?.buttons.find((button) => button.style === 'cancel');
  const actions = ask?.buttons.filter((button) => button !== cancel) ?? [];
  const press = (button?: ConfirmButton) => { set(null); button?.onPress?.(); };
  const stacked = actions.length > 1;
  const cancelButton = (
    <Pressable accessibilityRole="button" onPress={() => press(cancel)} style={({ pressed }) => [local.secondary, !stacked && local.flex, pressed && appStyles.pressedFeedback]}>
      <Text style={local.secondaryText}>{cancel?.text ?? '취소'}</Text>
    </Pressable>
  );
  return (
    <Modal animationType="fade" onRequestClose={() => press(cancel)} statusBarTranslucent transparent visible={!!ask}>
      <View style={local.root}>
        <Pressable accessibilityLabel={cancel?.text ?? '취소'} onPress={() => press(cancel)} style={local.backdrop} />
        <View accessibilityViewIsModal style={[local.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={local.handle} />
          <Text accessibilityRole="header" style={local.title}>{ask?.title}</Text>
          {!!ask?.message && <Text style={local.message}>{ask.message}</Text>}
          <View style={stacked ? local.stack : local.row}>
            {!stacked && cancelButton}
            {actions.map((button) => (
              <Pressable
                accessibilityRole="button"
                key={button.text}
                onPress={() => press(button)}
                style={({ pressed }) => [local.primary, !stacked && local.flex, button.style === 'destructive' && local.danger, pressed && appStyles.pressedFeedback]}
              >
                <Text style={local.primaryText}>{button.text}</Text>
              </Pressable>
            ))}
            {stacked && cancelButton}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const baseLocal = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(15, 20, 30, 0.45)', flex: 1 },
  danger: { backgroundColor: semanticColors.weather.danger.tone },
  flex: { flex: 1 },
  handle: { alignSelf: 'center', backgroundColor: bauhausColors.border, borderRadius: 3, height: 5, marginBottom: 16, width: 38 },
  message: { color: textColors.secondary, fontSize: 14, fontWeight: '500', lineHeight: 20, marginTop: 6 },
  primary: { alignItems: 'center', backgroundColor: accentTone, borderRadius: 999, justifyContent: 'center', minHeight: 52, paddingHorizontal: 18 },
  primaryText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  root: { flex: 1, justifyContent: 'flex-end' },
  row: { flexDirection: 'row', gap: 10, marginTop: 22 },
  secondary: { alignItems: 'center', backgroundColor: bauhausColors.white, borderColor: bauhausColors.border, borderRadius: 999, borderWidth: 1, justifyContent: 'center', minHeight: 52, paddingHorizontal: 18 },
  secondaryText: { color: textColors.secondary, fontSize: 15, fontWeight: '600' },
  sheet: { backgroundColor: bauhausColors.white, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 20, paddingTop: 10 },
  stack: { gap: 10, marginTop: 22 },
  title: { color: textColors.heading, fontSize: 18, fontWeight: '700' },
});
// 장면 색이 바뀌면 강조색만 바꾼 스타일로 갈아 끼운다.
let local = baseLocal;
onAccentChange(() => {
  local = recolorStyles(baseLocal);
});
