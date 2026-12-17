import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, Modal, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { getFestivalDetail, type FestivalDetailInfo, type FestivalItem } from '../../api/dustEndpoints';
import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import { bestOutingDay } from '../../features/dashboard/hotPlaces';
import { DoodleIcon } from '../shared/DoodleIcon';

// 추천 탭 행사를 누르면 뜨는 상세: 큰 사진, 기간·시간·장소·요금·전화, 소개, 홈페이지·예매 링크, 맨 아래 '일정 만들기'.
// 상세를 못 받아도 목록에 있던 정보(기간·장소)로 보여 줌.
export type FestivalDay = { day: string; label: string; rainy: boolean; temperature?: number; text: string; when: string };

// days: 행사 기간 중 예보 있는 날. '가기 좋은 날'로 보여 주고, 고른 날로 일정을 만듦(처음엔 비 없고 가장 따뜻한 날)
export function FestivalDetail({ days, item, onAdd, onClose, onToggleStar, periodText, starred, weatherText }: { days: FestivalDay[]; item: FestivalItem | null; onAdd: (detail: FestivalDetailInfo | null, day: string | null) => void; onClose: () => void; onToggleStar: () => void; periodText: string; starred: boolean; weatherText?: string }) {
  const [picked, setPicked] = useState<{ day: string; id: string } | null>(null);
  const insets = useSafeAreaInsets();
  // 받아 온 상세를 행사 id와 함께 둠(다른 행사를 열면 예전 상세가 보이지 않게)
  const [loaded, setLoaded] = useState<{ detail: FestivalDetailInfo | null; id: string } | null>(null);
  useEffect(() => {
    if (!item) return undefined;
    let alive = true;
    getFestivalDetail(item.id)
      .then((data) => data?.detail ?? null, () => null)
      .then((value) => { if (alive) setLoaded({ detail: value, id: item.id }); });
    return () => { alive = false; };
  }, [item]);
  if (!item) return null;
  const detail = loaded?.id === item.id ? loaded.detail : null;
  const loading = loaded?.id !== item.id;
  const best = bestOutingDay(days);
  const chosen = (picked?.id === item.id ? picked.day : null) ?? best;
  const poster = item.kind === '공연' || item.kind === '전시';
  const rows = [
    ['기간', periodText],
    ['날씨', weatherText],
    ['시간', detail?.time],
    ['장소', detail?.place || item.place],
    ['주소', detail?.address || item.address],
    ['요금', detail?.price],
    // '[홈페이지 참고]'처럼 번호가 없으면 전화 줄은 뺌
    ['전화', /\d{2,}/.test(detail?.tel ?? '') ? detail?.tel : ''],
  ].filter((row): row is [string, string] => !!row[1]);
  const links = [
    ['예매하기', detail?.booking],
    ['홈페이지', detail?.homepage],
  ].filter((link): link is [string, string] => !!link[1]);
  return (
    <Modal animationType="slide" onRequestClose={onClose} visible>
      <View style={styles.festivalDetailScreen}>
        <ScrollView contentContainerStyle={{ paddingBottom: 110 + insets.bottom }}>
          {/* 사진은 아래로 흰 바탕에 녹아들게 */}
          <View style={styles.festivalDetailHero}>
            {!!item.image && (poster
              ? <>
                <Image blurRadius={18} resizeMode="cover" source={{ uri: item.image }} style={StyleSheet.absoluteFill} />
                <Image accessibilityIgnoresInvertColors resizeMode="contain" source={{ uri: item.image }} style={StyleSheet.absoluteFill} />
              </>
              : <Image accessibilityIgnoresInvertColors resizeMode="cover" source={{ uri: item.image }} style={StyleSheet.absoluteFill} />)}
            <Svg pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Defs>
                <LinearGradient id="festivalDetailFade" x1="0" x2="0" y1="0" y2="1">
                  <Stop offset="0.6" stopColor="#FFFFFF" stopOpacity="0" />
                  <Stop offset="1" stopColor="#FFFFFF" stopOpacity="1" />
                </LinearGradient>
              </Defs>
              <Rect fill="url(#festivalDetailFade)" height="100%" width="100%" />
            </Svg>
          </View>
          <View style={styles.festivalDetailBody}>
            {!!item.kind && <Text style={[styles.festivalDetailKind, { color: accentTone }]}>{item.kind}</Text>}
            <Text style={styles.festivalDetailTitle}>{item.title}</Text>
            {rows.map(([label, value]) => (
              <View key={label} style={styles.festivalDetailRow}>
                <Text style={styles.festivalDetailLabel}>{label}</Text>
                <Text
                  onPress={label === '전화' ? () => Linking.openURL(`tel:${value.replace(/[^0-9+]/g, '')}`).catch(() => {}) : undefined}
                  style={[styles.festivalDetailValue, label === '전화' && { color: accentTone }]}
                >
                  {value}
                </Text>
              </View>
            ))}
            {days.length > 1 && (
              <View style={styles.festivalDaysSection}>
                <Text style={styles.festivalDaysTitle}>가기 좋은 날</Text>
                {days.map((entry) => {
                  const selected = entry.day === chosen;
                  return (
                    <Pressable
                      accessibilityLabel={`${entry.when} ${entry.label}${entry.day === best ? ', 추천' : ''}`}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      key={entry.day}
                      onPress={() => setPicked({ day: entry.day, id: item.id })}
                      style={({ pressed }) => [styles.festivalDayRow, pressed && styles.pressedFeedback]}
                    >
                      <Text style={[styles.festivalDayWhen, selected && { color: accentTone }]}>{entry.when} {weekday(entry.day)}</Text>
                      <Text style={[styles.festivalDayWeather, entry.rainy && styles.festivalDayRainy]}>{entry.label}</Text>
                      <Text style={[styles.festivalDayBest, { color: accentTone }]}>{entry.day === best ? '추천' : ''}</Text>
                      <View style={styles.festivalDayCheck}>{selected && <DoodleIcon color={accentTone} name="checkmark" noSpark size={18} />}</View>
                    </Pressable>
                  );
                })}
              </View>
            )}
            {loading && <ActivityIndicator color={accentTone} style={{ marginTop: 16 }} />}
            {!!detail?.overview && <Text style={styles.festivalDetailOverview}>{detail.overview}</Text>}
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
            {/* 찜: 일정 추천 '# 찜' 칩에 모임(폰에만 저장) */}
            <Pressable
              accessibilityLabel={starred ? `${item.title} 찜 해제` : `${item.title} 찜하기`}
              accessibilityRole="button"
              accessibilityState={{ selected: starred }}
              onPress={onToggleStar}
              style={({ pressed }) => [styles.festivalDetailLink, pressed && styles.pressedFeedback]}
            >
              <Text style={[styles.festivalDetailLinkText, { color: accentTone }]}>{starred ? '찜했어요' : '찜하기'}</Text>
              <DoodleIcon name={starred ? 'star' : 'star-outline'} size={18} />
            </Pressable>
            {/* 휴대폰 기본 공유창(카톡 등): 제목·기간·장소·사이트 */}
            <Pressable
              accessibilityLabel={`${item.title} 친구에게 보내기`}
              accessibilityRole="button"
              onPress={() => {
                const message = [item.title, [periodText, detail?.place || item.place || item.address].filter(Boolean).join(' · '), detail?.homepage || detail?.booking].filter(Boolean).join('\n');
                Share.share({ message }).catch(() => {});
              }}
              style={({ pressed }) => [styles.festivalDetailLink, { gap: 6, justifyContent: 'flex-start' }, pressed && styles.pressedFeedback]}
            >
              <DoodleIcon name="paper-plane-outline" size={18} />
              <Text style={[styles.festivalDetailLinkText, { color: accentTone }]}>친구에게 보내기</Text>
            </Pressable>
          </View>
        </ScrollView>
        <Pressable accessibilityLabel="닫기" accessibilityRole="button" hitSlop={10} onPress={onClose} style={[styles.festivalDetailClose, { top: insets.top + 10 }]}>
          <DoodleIcon color="#FFFFFF" name="close" noSpark size={22} />
        </Pressable>
        <View style={[styles.festivalDetailBar, { paddingBottom: Math.max(14, insets.bottom + 8) }]}>
          <Pressable
            accessibilityLabel={`${item.title} 일정 만들러 가기`}
            accessibilityRole="button"
            onPress={() => onAdd(detail, days.length > 1 ? chosen : null)}
            style={({ pressed }) => [styles.festivalDetailAdd, { backgroundColor: accentTone }, pressed && styles.pressedFeedback]}
          >
            <Text style={styles.festivalDetailAddText}>{days.length > 1 && chosen ? `${days.find((entry) => entry.day === chosen)?.when}로 일정 만들러 가기` : '일정 만들러 가기'}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const weekday = (day: string) => `(${'일월화수목금토'[new Date(`${day}T00:00:00`).getDay()]})`;
