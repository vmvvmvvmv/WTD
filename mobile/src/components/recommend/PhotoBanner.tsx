import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import { DoodleIcon, type DoodleIconName } from '../shared/DoodleIcon';

const BLUR_SHRINK = 8;
const FADE = 'linear-gradient(to bottom, rgba(0,0,0,0) 25%, rgba(0,0,0,0.35) 50%, rgba(0,0,0,0.78) 72%, rgba(0,0,0,0.96) 100%)';

// 일정 추천의 카드: 화면 폭 큰 사진, 아래쪽을 어둡게 흐려 그 위에 흰 글씨(사진이 없거나 못 읽으면 강조색 바탕)
export function PhotoBanner({ accessibilityLabel, badge, image, meta, noImageIcon, onPress, poster, summary, title }: { accessibilityLabel: string; badge?: string; image?: string; meta: string; noImageIcon: DoodleIconName; onPress: () => void; poster?: boolean; summary?: string; title: string }) {
  const bannerWidth = useWindowDimensions().width - 40;
  const [broken, setBroken] = useState('');
  const uri = image && image !== broken ? image : '';
  const onError = () => setBroken(uri);
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.festivalBanner, !uri && { backgroundColor: accentTone }, pressed && styles.pressedFeedback]}
    >
      {/* 사진이 없으면 위쪽 가운데에 종류 손그림 아이콘(빈 바탕만 보이지 않게) */}
      {!uri && (
        <View pointerEvents="none" style={styles.festivalBannerNoImage}>
          <DoodleIcon color="#FFFFFF" name={noImageIcon} noSpark size={52} />
        </View>
      )}
      {/* 공연·전시 포스터는 세로라 통째로 보이게 가운데 두고, 양옆은 같은 그림을 흐리게 깔아 채움 */}
      {!!uri && (poster
        ? <>
          {/* 흐린 배경은 1/8 크기로 읽어 흐리게 한 뒤 8배로 키움(흐림 계산이 약 1/64, 여러 장 그려도 덜 버벅임) */}
          <Image
            blurRadius={3}
            resizeMethod="resize"
            resizeMode="cover"
            source={{ uri }}
            style={{ height: 190 / BLUR_SHRINK, left: 0, position: 'absolute', top: 0, transform: [{ scale: BLUR_SHRINK }], transformOrigin: 'top left', width: bannerWidth / BLUR_SHRINK }}
          />
          <Image accessibilityIgnoresInvertColors onError={onError} resizeMethod="resize" resizeMode="contain" source={{ uri }} style={StyleSheet.absoluteFill} />
        </>
        // resize: 원본(포스터는 수천 px)이 아니라 배너 크기로 줄여 읽어 메모리·디코딩을 아낌
        : <Image accessibilityIgnoresInvertColors onError={onError} resizeMethod="resize" resizeMode="cover" source={{ uri }} style={StyleSheet.absoluteFill} />)}
      {/* 아래로 짙어지는 그늘: SVG 대신 RN 기본 그라데이션(배너가 수십 장이어도 스크롤 때 다시 그리는 부담이 적음) */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundImage: FADE }]} />
      <View style={styles.festivalBannerText}>
        {!!badge && <Text style={styles.festivalBannerBadge}>{badge}</Text>}
        <Text numberOfLines={2} style={styles.festivalBannerTitle}>{title}</Text>
        {!!summary && <Text numberOfLines={1} style={styles.festivalBannerSummary}>{summary}</Text>}
        <View style={styles.festivalBannerMetaRow}>
          <Text numberOfLines={1} style={styles.festivalBannerMeta}>{meta}</Text>
          <DoodleIcon color="#FFFFFF" name="chevron-forward" noSpark size={18} />
        </View>
      </View>
    </Pressable>
  );
}
