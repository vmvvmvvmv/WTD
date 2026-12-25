import { AppState, Linking } from 'react-native';

import { askConfirm } from '../shared/ConfirmSheet';

// 권한 창이 더 안 뜨는 상태라 휴대폰 설정으로 보낸다. onReturn은 설정에서 돌아왔을 때.
// onOff를 주면 '기록 끄기'도 보인다: 켜 둔 채 권한만 꺼져도 기록을 지울 수 있어야 한다.
export function askWalkPermissionSettings(onReturn: () => void, onOff?: () => void) {
  askConfirm('신체 활동 권한이 꺼져 있어요', '휴대폰 설정에서 켜면 걸음을 셀 수 있어요', [
    { style: 'cancel', text: '나중에' },
    {
      description: '휴대폰 설정 화면이 열려요',
      onPress: () => {
        const subscription = AppState.addEventListener('change', (state) => {
          if (state !== 'active') return;
          subscription.remove();
          onReturn();
        });
        void Linking.openSettings();
      },
      text: '권한 켜기',
    },
    ...(onOff ? [{ description: '지금까지의 기록과 몸무게가 지워져요', onPress: onOff, style: 'destructive' as const, text: '기록 끄기' }] : []),
  ]);
}
