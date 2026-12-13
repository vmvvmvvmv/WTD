import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { getWeatherNews, type WeatherNewsItem } from '../../api/dustEndpoints';
import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import { bauhausColors, textColors } from '../../theme/bauhaus';
import { COPY } from '../../constants/copy';

const NEWS_REFRESH_MS = 10 * 60 * 1000;

// '3분 전', '2시간 전', 하루가 넘으면 '12월 5일'.
export function newsTimeLabel(iso: string, now = Date.now()) {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return '';
  const minutes = Math.max(0, Math.floor((now - time) / 60000));
  if (minutes < 60) return `${Math.max(1, minutes)}분 전`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}시간 전`;
  const date = new Date(time);
  return `${date.getMonth() + 1}월 ${date.getDate()}일`;
}

// 홈 '날씨 뉴스' 탭: 처음 열 때 한 번 불러온다. 기사를 누르면 브라우저로 원문을 연다.
export function HomeNewsList({ active, city }: { active: boolean; city?: string }) {
  const [items, setItems] = useState<WeatherNewsItem[] | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'failed'>('idle');
  const loadedAt = useRef(0);
  const loadedCity = useRef<string | undefined>(undefined);
  const load = useCallback(() => {
    setStatus('loading');
    getWeatherNews(city)
      .then((data) => {
        loadedAt.current = Date.now();
        loadedCity.current = city;
        setItems(data.items ?? []);
        setStatus('idle');
      })
      .catch(() => setStatus('failed'));
  }, [city]);
  // 탭을 열 때마다, 마지막으로 받은 지 10분이 지났거나 지역(시·도)이 바뀌었으면 새로 받는다(서버도 15분마다 새로 모은다).
  useEffect(() => {
    if (active && status !== 'loading' && (Date.now() - loadedAt.current > NEWS_REFRESH_MS || loadedCity.current !== city)) load();
    // status는 일부러 뺐다: 실패한 뒤 저절로 계속 다시 부르지 않게.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, load]);

  if (!active) return null;
  if (status === 'loading' && !items) {
    return (
      <View style={styles.loadingRow}>
        <ActivityIndicator color={accentTone} />
        <Text style={styles.mutedText}>뉴스를 불러오고 있어요.</Text>
      </View>
    );
  }
  if (status === 'failed' && !items) {
    return (
      <Pressable accessibilityRole="button" onPress={load} style={({ pressed }) => [local.message, pressed && styles.pressedFeedback]}>
        <Text style={styles.mutedText}>
          뉴스를 불러오지 못했어요. <Text style={[local.retry, { color: accentTone }]}>{COPY.retry} ›</Text>
        </Text>
      </Pressable>
    );
  }
  if (!items?.length) return <Text style={[styles.mutedText, local.message]}>지금 보여 줄 날씨 뉴스가 없어요.</Text>;
  return (
    <View>
      {items.map((item, index) => (
        <Pressable
          accessibilityRole="link"
          key={item.link}
          onPress={() => Linking.openURL(item.link).catch(() => undefined)}
          style={({ pressed }) => [local.row, index > 0 && local.divider, pressed && styles.pressedFeedback]}
        >
          <View style={local.text}>
            <Text numberOfLines={2} style={local.title}>{item.title}</Text>
            <Text numberOfLines={1} style={local.meta}>{[item.source, newsTimeLabel(item.publishedAt)].filter(Boolean).join(' · ')}</Text>
          </View>
          {!!item.imageUrl && <Image accessibilityIgnoresInvertColors source={{ uri: item.imageUrl }} style={local.photo} />}
        </Pressable>
      ))}
      <Text style={local.credit}>네이버 뉴스 검색 결과</Text>
    </View>
  );
}

const local = StyleSheet.create({
  credit: { color: textColors.muted, fontSize: 10, marginTop: 10 },
  divider: { borderTopColor: bauhausColors.border, borderTopWidth: StyleSheet.hairlineWidth },
  message: { alignItems: 'center', flexDirection: 'row', paddingVertical: 14 },
  meta: { color: textColors.muted, fontSize: 11, fontWeight: '500', marginTop: 4 },
  retry: { fontWeight: '700' },
  photo: { backgroundColor: bauhausColors.muted, borderRadius: 6, height: 60, width: 84 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingVertical: 12 },
  text: { flex: 1 },
  title: { color: textColors.primary, fontSize: 14, fontWeight: '600', lineHeight: 20 },
});
