import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { getFestivals, type FestivalItem } from '../../api/dustEndpoints';
import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import type { CalendarEvent } from '../../types/calendar';
import { DoodleIcon } from '../shared/DoodleIcon';
import { FestivalDetail } from './FestivalDetail';
import { addDays } from '../calendar/calendarUtils';
import { festivalEvent, placeArea } from '../../features/dashboard/hotPlaces';

// 추천 탭 '다가오는 행사': 그 시·도에서 2주 안에 열려 있는 축제·공연(한국관광공사). 없거나 실패하면 안내 한 줄.
export function FestivalList({ city, nowHour, onAdd, today }: { city?: string; nowHour: number; onAdd: (event: Omit<CalendarEvent, 'id'>) => void; today: string }) {
  const [items, setItems] = useState<FestivalItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  // 처음엔 3건만, '더 보기'로 나머지(아래 '놀 곳'이 너무 밀리지 않게)
  const [showAll, setShowAll] = useState(false);
  // 종류 칩(있는 종류만). 처음엔 전체
  const [kind, setKind] = useState(ALL);
  const [opened, setOpened] = useState<FestivalItem | null>(null);
  useEffect(() => {
    if (!city) return undefined;
    let alive = true;
    getFestivals(city).then((data) => { if (alive) setItems(data?.items ?? []); }).catch(() => {}).finally(() => { if (alive) setLoaded(true); });
    return () => { alive = false; };
  }, [city]);
  const kinds = [ALL, ...KINDS.filter((name) => items.some((item) => item.kind === name))];
  // 이번 주(7일 안)에 시작하거나 끝나는 것을 먼저, 나머지는 서버 순서(진행 중·시작일, 장기 행사는 뒤) 그대로
  const weekEnd = addDays(today, 7);
  const thisWeek = (item: FestivalItem) => (item.start >= today && item.start <= weekEnd) || item.end <= weekEnd;
  const shown = (kind === ALL ? items : items.filter((item) => item.kind === kind))
    .map((item, index) => ({ item, index }))
    .sort((a, b) => Number(thisWeek(b.item)) - Number(thisWeek(a.item)) || a.index - b.index)
    .map(({ item }) => item);
  if (items.length === 0) return loaded ? <Text style={styles.festivalEmpty}>2주 안에 열리는 행사를 찾지 못했어요.</Text> : null;
  return (
    <View style={styles.festivalSection}>
      <View style={styles.defaultGuideSourceRow}>
        <DoodleIcon name="flag-outline" size={17} />
        <Text style={styles.defaultGuideSourceTitle}>다가오는 행사</Text>
        <Text numberOfLines={1} style={styles.defaultGuideSourceHint}>2주 안 · 한국관광공사·문화정보원</Text>
      </View>
      {kinds.length > 2 && (
        <View style={styles.hotPlaceChipRow}>
          {kinds.map((name) => {
            const selected = name === kind;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected }}
                hitSlop={4}
                key={name}
                onPress={() => { setKind(name); setShowAll(false); }}
                style={[styles.hotPlaceChip, selected && { borderColor: accentTone }]}
              >
                <Text style={[styles.hotPlaceChipText, selected && { color: accentTone }]}>{name}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {/* 행사마다 화면 폭 큰 사진, 아래쪽을 어둡게 흐려 그 위에 흰 글씨(사진 없으면 강조색 바탕) */}
      {(showAll ? shown : shown.slice(0, FIRST_COUNT)).map((item) => (
        <Pressable
          accessibilityLabel={`${item.title}, ${periodText(item)}. 누르면 자세히 봐요`}
          accessibilityRole="button"
          key={item.id}
          onPress={() => setOpened(item)}
          style={({ pressed }) => [styles.festivalBanner, !item.image && { backgroundColor: accentTone }, pressed && styles.pressedFeedback]}
        >
          {/* 공연·전시 포스터는 세로라 통째로 보이게 가운데 두고, 양옆은 같은 그림을 흐리게 깔아 채움 */}
          {!!item.image && (isPoster(item)
            ? <>
              <Image blurRadius={18} resizeMode="cover" source={{ uri: item.image }} style={StyleSheet.absoluteFill} />
              <Image accessibilityIgnoresInvertColors resizeMode="contain" source={{ uri: item.image }} style={StyleSheet.absoluteFill} />
            </>
            : <Image accessibilityIgnoresInvertColors resizeMode="cover" source={{ uri: item.image }} style={StyleSheet.absoluteFill} />)}
          <Svg pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Defs>
              <LinearGradient id="festivalFade" x1="0" x2="0" y1="0" y2="1">
                <Stop offset="0.25" stopColor="#000000" stopOpacity="0" />
                <Stop offset="0.5" stopColor="#000000" stopOpacity="0.35" />
                <Stop offset="0.72" stopColor="#000000" stopOpacity="0.78" />
                <Stop offset="1" stopColor="#000000" stopOpacity="0.96" />
              </LinearGradient>
            </Defs>
            <Rect fill="url(#festivalFade)" height="100%" width="100%" />
          </Svg>
          <View style={styles.festivalBannerText}>
            {item.start <= today && <Text style={styles.festivalBannerBadge}>진행 중</Text>}
            <Text numberOfLines={2} style={styles.festivalBannerTitle}>{item.title}</Text>
            <View style={styles.festivalBannerMetaRow}>
              <Text numberOfLines={1} style={styles.festivalBannerMeta}>{[periodText(item), item.place || placeArea(item.address)?.region].filter(Boolean).join(' · ')}</Text>
              <DoodleIcon color="#FFFFFF" name="chevron-forward" noSpark size={18} />
            </View>
          </View>
        </Pressable>
      ))}
      {shown.length > FIRST_COUNT && (
        <Pressable
          accessibilityLabel={showAll ? '행사 접기' : `행사 ${shown.length - FIRST_COUNT}건 더 보기`}
          accessibilityRole="button"
          hitSlop={6}
          onPress={() => setShowAll((value) => !value)}
          style={({ pressed }) => [styles.festivalMoreButton, pressed && styles.pressedFeedback]}
        >
          <Text style={[styles.festivalMoreText, { color: accentTone }]}>{showAll ? '접기' : `${shown.length - FIRST_COUNT}건 더 보기`}</Text>
          <DoodleIcon name={showAll ? 'chevron-up' : 'chevron-down'} size={14} />
        </Pressable>
      )}
      <FestivalDetail
        item={opened}
        onAdd={(detail) => {
          if (opened) onAdd(festivalEvent(opened, today, nowHour, detail?.time));
          setOpened(null);
        }}
        onClose={() => setOpened(null)}
        periodText={opened ? periodText(opened) : ''}
      />
    </View>
  );
}

const FIRST_COUNT = 3;
const isPoster = (item: FestivalItem) => item.kind === '공연' || item.kind === '전시';
const ALL = '전체';
const KINDS = ['축제', '공연', '전시'];

const shortDate = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
const periodText = (item: FestivalItem) => (item.start === item.end ? shortDate(item.start) : `${shortDate(item.start)}~${shortDate(item.end)}`);
