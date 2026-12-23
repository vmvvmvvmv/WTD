import { type ReactNode, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { styles } from '../../styles/appStyles';
import { DoodleIcon } from './DoodleIcon';

// 행사·장소 상세의 스크롤과 닫기 단추. 사진을 지나 내려가면 단추 뒤에 흰 띠를 깔아 글자와 겹치지 않게 한다.
export function DetailScroll({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const barHeight = insets.top + 60;
  const [pastPhoto, setPastPhoto] = useState(false);
  return (
    <>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 110 + insets.bottom }}
        onScroll={(event) => setPastPhoto(event.nativeEvent.contentOffset.y > styles.festivalDetailHero.height - barHeight - 40)}
        scrollEventThrottle={16}
      >
        {children}
      </ScrollView>
      {pastPhoto && <View pointerEvents="none" style={[styles.festivalDetailTopBar, { height: barHeight }]} />}
      <Pressable accessibilityLabel="닫기" accessibilityRole="button" hitSlop={10} onPress={onClose} style={[styles.festivalDetailClose, { top: insets.top + 10 }]}>
        <DoodleIcon color="#FFFFFF" name="close" noSpark size={22} />
      </Pressable>
    </>
  );
}
