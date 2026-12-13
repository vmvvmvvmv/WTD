import { NativeModules, Platform } from 'react-native';

// 홈 화면 위젯 목록(갤럭시 위젯 고르기·추가 창)의 미리보기 그림을 지금 날씨 장면으로 바꾼다(안드로이드 15 이상).
// 네이티브(WidgetPreviewModule.kt)가 같은 장면이면 건너뛴다. 모듈이 없는 환경(Expo Go·iOS)은 조용히 넘어간다.
export function setWidgetPreviewScene(scene: string) {
  if (Platform.OS !== 'android') return;
  const module = NativeModules.WidgetPreview as { setScene?: (scene: string) => Promise<boolean> } | undefined;
  module?.setScene?.(scene).catch(() => undefined);
}
