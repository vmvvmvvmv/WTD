import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { styles } from '../../styles/appStyles';

// 아직 기준 지역이 없을 때 보여주는 화면. 앱을 켤 때 저장값을 읽는 동안에도 잠깐 뜨므로, 위치 얘기는 할 말(message)이 있을 때만 한다.
export function LocationGate({ isLocating, message, onRetry }: { isLocating: boolean; message: string; onRetry: () => void }) {
  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <View style={styles.locationGate}>
        <ActivityIndicator color="#2fbf71" size="large" />
        <Text style={styles.locationGateTitle}>{message ? '현재 위치를 확인하고 있어요' : '불러오는 중'}</Text>
        {!!message && (
          <>
            <Text style={styles.locationGateText}>{message}</Text>
            <Pressable disabled={isLocating} onPress={onRetry} style={({ pressed }) => [styles.locationGateButton, pressed && styles.pressedFeedback]}>
              <Text style={styles.locationGateButtonText}>{isLocating ? '확인 중' : '위치 권한 다시 요청'}</Text>
            </Pressable>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}
