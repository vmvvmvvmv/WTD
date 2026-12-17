import { useEffect, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';

import { getFestivals, type FestivalItem } from '../../api/dustEndpoints';
import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import type { CalendarEvent } from '../../types/calendar';
import { DoodleIcon } from '../shared/DoodleIcon';
import { festivalEvent, placeArea } from '../../features/dashboard/hotPlaces';

// 추천 탭 맨 위 '다가오는 행사': 그 시·도에서 2주 안에 열려 있는 축제·공연(한국관광공사). 없거나 실패하면 통째로 숨김.
export function FestivalList({ city, nowHour, onAdd, today }: { city?: string; nowHour: number; onAdd: (event: Omit<CalendarEvent, 'id'>) => void; today: string }) {
  const [items, setItems] = useState<FestivalItem[]>([]);
  useEffect(() => {
    if (!city) return undefined;
    let alive = true;
    getFestivals(city).then((data) => { if (alive) setItems(data?.items ?? []); }).catch(() => {});
    return () => { alive = false; };
  }, [city]);
  if (items.length === 0) return null;
  return (
    <View style={styles.festivalSection}>
      <View style={styles.defaultGuideSourceRow}>
        <DoodleIcon name="flag-outline" size={17} />
        <Text style={styles.defaultGuideSourceTitle}>다가오는 행사</Text>
        <Text numberOfLines={1} style={styles.defaultGuideSourceHint}>2주 안 · 한국관광공사</Text>
      </View>
      <View style={styles.activityGuideList}>
        {items.map((item) => {
          const ongoing = item.start <= today;
          return (
            <Pressable
              accessibilityLabel={`${item.title}, ${periodText(item)}. 누르면 일정을 만들어요`}
              accessibilityRole="button"
              key={item.id}
              onPress={() => onAdd(festivalEvent(item, today, nowHour))}
              style={({ pressed }) => [styles.activityGuideRow, styles.hotPlaceRow, pressed && styles.pressedFeedback]}
            >
              {item.image
                ? <Image accessibilityIgnoresInvertColors source={{ uri: item.image }} style={styles.hotPlacePhoto} />
                : <View style={styles.hotPlaceIconBox}><DoodleIcon name="flag-outline" size={40} /></View>}
              <View style={styles.activityGuideTextGroup}>
                <Text numberOfLines={1} style={styles.activityGuideRowTitle}>{item.title}</Text>
                <Text numberOfLines={1} style={styles.hotPlaceMeta}>
                  {[periodText(item), placeArea(item.address)?.region].filter(Boolean).join(' · ')}
                </Text>
                {ongoing && <Text style={[styles.festivalBadge, { color: accentTone }]}>진행 중</Text>}
              </View>
              <Text style={[styles.homeTodayAddText, { color: accentTone }]}>+ 일정</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const shortDate = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
const periodText = (item: FestivalItem) => (item.start === item.end ? shortDate(item.start) : `${shortDate(item.start)}~${shortDate(item.end)}`);
