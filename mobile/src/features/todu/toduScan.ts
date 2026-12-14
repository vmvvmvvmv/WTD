import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

// 토두 뒤 땅 위 띠에 글·그림이 있는지 칸(COL_DP)마다 잰 값(modules/todu-scan). iOS·Expo Go에선 없음 → null.
const ToduScan = Platform.OS === 'android'
  ? requireOptionalNativeModule<{ scan(tag: number, stripDp: number, colDp: number): Promise<number[] | null> }>('ToduScan')
  : null;

export const scanBehind = (tag: number, stripDp: number, colDp: number) =>
  ToduScan ? ToduScan.scan(tag, stripDp, colDp).catch(() => null) : Promise.resolve(null);
