import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { getWeatherNews, type WeatherNewsItem } from '../../api/dustEndpoints';
import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import { bauhausColors, textColors } from '../../theme/bauhaus';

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
export function HomeNewsList({ active }: { active: boolean }) {
  const [items, setItems] = useState<WeatherNewsItem[] | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'failed'>('idle');
  const load = useCallback(() => {
    setStatus('loading');
    getWeatherNews()
      .then((data) => {
        setItems(data.items ?? []);
        setStatus('idle');
      })
      .catch(() => setStatus('failed'));
  }, []);
  useEffect(() => {
    if (active && items === null && status === 'idle') load();
  }, [active, items, load, status]);

  if (!active) return null;
  if (status === 'loading' && !items) {
    return (
      <View style={styles.loadingRow}>
        <ActivityIndicator color={accentTone} />
        <Text style={styles.mutedText}>뉴스를 불러오는 중입니다.</Text>
      </View>
    );
  }
  if (status === 'failed' && !items) {
    return (
      <Pressable accessibilityRole="button" onPress={load} style={({ pressed }) => [local.message, pressed && styles.pressedFeedback]}>
        <Text style={styles.mutedText}>
          뉴스를 불러오지 못했어요. <Text style={[local.retry, { color: accentTone }]}>다시 시도 ›</Text>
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
          onPress={() => Linking.openURL(item.link)}
          style={({ pressed }) => [local.row, index > 0 && local.divider, pressed && styles.pressedFeedback]}
        >
          <Text numberOfLines={2} style={local.title}>{item.title}</Text>
          <Text numberOfLines={1} style={local.meta}>{[item.source, newsTimeLabel(item.publishedAt)].filter(Boolean).join(' · ')}</Text>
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
  meta: { color: textColors.muted, fontSize: 11, fontWeight: '600', marginTop: 4 },
  retry: { fontWeight: '700' },
  row: { paddingVertical: 12 },
  title: { color: textColors.primary, fontSize: 14, fontWeight: '700', lineHeight: 20 },
});
