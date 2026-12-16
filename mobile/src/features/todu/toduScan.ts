import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

// 토두 뒤 땅 위 띠에 글·그림이 있는지 칸(COL_DP)마다 잰 값(modules/todu-scan). iOS·Expo Go에선 없음 → null.
const ToduScan = Platform.OS === 'android'
  ? requireOptionalNativeModule<{ clickables(tag: number, stripDp: number): Promise<number[] | null>; scan(tag: number, stripDp: number, colDp: number): Promise<number[] | null> }>('ToduScan')
  : null;

export const scanBehind = (tag: number, stripDp: number, colDp: number) =>
  ToduScan ? ToduScan.scan(tag, stripDp, colDp).catch(() => null) : Promise.resolve(null);

// 토두 뒤 띠에 걸친 누를 수 있는 것의 가로 범위 [왼, 오른, …] dp. 없으면(iOS 등) null.
export const clickablesBehind = (tag: number, stripDp: number) =>
  ToduScan?.clickables ? ToduScan.clickables(tag, stripDp).catch(() => null) : Promise.resolve(null);
