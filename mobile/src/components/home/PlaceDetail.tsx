import { Image, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { tidyInfo } from '../../features/dashboard/hotPlaces';
import { formatDistanceKm } from '../../features/region/regionPlaceSearch';
import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import { DoodleIcon } from '../shared/DoodleIcon';
import type { HotPlace } from './useHotPlaces';

// 홈 추천 가이드의 놀 곳을 누르면 뜨는 정보 창(일정 추천 행사 상세와 같은 모양): 사진·종류·소개·거리·주소·이용 정보·블로그 한 줄,
// 네이버 지도·사이트 링크, 맨 아래 '일정 만들러 가기'(시간은 정하지 않고 보통 새 일정처럼).
export function PlaceDetail({ onAdd, onClose, place }: { onAdd: () => void; onClose: () => void; place: HotPlace | null }) {
  const insets = useSafeAreaInsets();
  if (!place) return null;
  const kind = place.category?.split('>').pop()?.trim() ?? '';
  const rows = [
    ['거리', place.distanceKm !== undefined ? formatDistanceKm(place.distanceKm) : ''],
    ['주소', place.address ?? ''],
    // 관광공사 이용 정보(있는 곳만)
    ['운영', tidyInfo(place.info?.hours) ?? ''],
    ['휴무', tidyInfo(place.info?.rest) ?? ''],
    ['요금', tidyInfo(place.info?.fee) ?? ''],
    ['대표 메뉴', tidyInfo(place.info?.menu) ?? ''],
    ['문의', tidyInfo(place.info?.tel) ?? ''],
  ].filter((row): row is [string, string] => !!row[1]);
  const links = [
    ['네이버 지도에서 보기', `https://map.naver.com/p/search/${encodeURIComponent(`${place.label} ${place.address ?? ''}`.trim())}`],
    // 검색 결과 링크는 가게 홈페이지나 SNS일 때가 많음
    ['사이트', place.link?.startsWith('http') ? place.link : ''],
  ].filter((link): link is [string, string] => !!link[1]);
  return (
    <Modal animationType="slide" onRequestClose={onClose} visible>
      <View style={styles.festivalDetailScreen}>
        <ScrollView contentContainerStyle={{ paddingBottom: 110 + insets.bottom }}>
          <View style={styles.festivalDetailHero}>
            {place.image
              ? <Image accessibilityIgnoresInvertColors resizeMode="cover" source={{ uri: place.image }} style={StyleSheet.absoluteFill} />
              : <View style={styles.festivalBannerNoImage}><DoodleIcon color="#FFFFFF" name="location-sharp" noSpark size={64} /></View>}
            <Svg pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Defs>
                <LinearGradient id="placeDetailFade" x1="0" x2="0" y1="0" y2="1">
                  <Stop offset="0.6" stopColor="#FFFFFF" stopOpacity="0" />
                  <Stop offset="1" stopColor="#FFFFFF" stopOpacity="1" />
                </LinearGradient>
              </Defs>
              <Rect fill="url(#placeDetailFade)" height="100%" width="100%" />
            </Svg>
          </View>
          <View style={styles.festivalDetailBody}>
            {!!kind && <Text style={[styles.festivalDetailKind, { color: accentTone }]}>{kind}</Text>}
            <Text style={styles.festivalDetailTitle}>{place.label}</Text>
            {/* 관광공사 소개 한두 문장 */}
            {!!place.info?.overview && <Text style={styles.festivalDetailOverview}>{place.info.overview}</Text>}
            {rows.map(([label, value]) => (
              <View key={label} style={styles.festivalDetailRow}>
                <Text style={styles.festivalDetailLabel}>{label}</Text>
                <Text style={styles.festivalDetailValue}>{value}</Text>
              </View>
            ))}
            {/* 블로그 글 요약 한 줄(실제 방문 후기라는 보장은 없음) */}
            {!!place.review && <Text style={styles.festivalDetailOverview}>“{place.review.replace(/\s*[.…]+$/, '')}”</Text>}
            {links.map(([label, url]) => (
              <Pressable
                accessibilityLabel={`${label} 열기`}
                accessibilityRole="link"
                key={label}
                onPress={() => Linking.openURL(url).catch(() => {})}
                style={({ pressed }) => [styles.festivalDetailLink, pressed && styles.pressedFeedback]}
              >
                <Text style={[styles.festivalDetailLinkText, { color: accentTone }]}>{label}</Text>
                <DoodleIcon name="chevron-forward" size={16} />
              </Pressable>
            ))}
          </View>
        </ScrollView>
        <Pressable accessibilityLabel="닫기" accessibilityRole="button" hitSlop={10} onPress={onClose} style={[styles.festivalDetailClose, { top: insets.top + 10 }]}>
          <DoodleIcon color="#FFFFFF" name="close" noSpark size={22} />
        </Pressable>
        <View style={[styles.festivalDetailBar, { paddingBottom: Math.max(14, insets.bottom + 8) }]}>
          <Pressable
            accessibilityLabel={`${place.label} 일정 만들러 가기`}
            accessibilityRole="button"
            onPress={onAdd}
            style={({ pressed }) => [styles.festivalDetailAdd, { backgroundColor: accentTone }, pressed && styles.pressedFeedback]}
          >
            <Text style={styles.festivalDetailAddText}>일정 만들러 가기</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
