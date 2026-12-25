import { requireOptionalNativeModule } from 'expo';
import { PermissionsAndroid, Platform } from 'react-native';

// 걸음 읽기(modules/step-log). 걸음과 거리는 휴대폰 안에서만 쓰고 서버로 보내지 않는다. iOS·Expo Go에는 없다.
// start는 ms. minutes는 이 걸음이 나뉜 간격(보통 1분).
export type StepMinute = { start: number; minutes: number; steps: number; meters: number };

const StepLog = Platform.OS === 'android'
  ? requireOptionalNativeModule<{
    isAvailable(): boolean;
    read(from: number, to: number): Promise<StepMinute[]>;
    start(): Promise<void>;
    stop(): Promise<void>;
  }>('StepLog')
  : null;

// 안드로이드 9 이하, 걸음 센서가 없는 기기, 구글 플레이 서비스가 없거나 오래된 기기는 false
export const stepLogAvailable = () => StepLog?.isAvailable() ?? false;

export async function startStepLog() { await StepLog?.start(); }
export async function stopStepLog() { await StepLog?.stop(); }
// 1분 칸은 from부터 잘린다. 정각 분에 맞춰야 읽을 때마다 같은 값이 나오고 일정 시작·끝과도 맞는다.
export const readStepMinutes = async (from: number, to: number) => (await StepLog?.read(from - (from % 60_000), to)) ?? [];

const PERMISSION = PermissionsAndroid.PERMISSIONS.ACTIVITY_RECOGNITION;

export const stepPermission = () => PermissionsAndroid.check(PERMISSION);

// blocked: 휴대폰이 권한 창을 더 안 띄워 줘서 휴대폰 설정에서 켜야 하는 상태
export async function askStepPermission(): Promise<'granted' | 'denied' | 'blocked'> {
  const answer = await PermissionsAndroid.request(PERMISSION);
  if (answer === PermissionsAndroid.RESULTS.GRANTED) return 'granted';
  return answer === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ? 'blocked' : 'denied';
}
