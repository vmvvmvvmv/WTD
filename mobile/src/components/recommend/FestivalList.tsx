import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { getFestivals, type FestivalItem } from '../../api/dustEndpoints';
import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import type { CalendarEvent } from '../../types/calendar';
import { DoodleIcon } from '../shared/DoodleIcon';
import { FestivalDetail, type FestivalDay } from './FestivalDetail';
import { addDays } from '../calendar/calendarUtils';
import { FESTIVAL_THEMES, festivalEvent, inFestivalTheme, placeArea } from '../../features/dashboard/hotPlaces';

// 일정 추천 탭 '다가오는 행사': 고른 시·도(처음엔 내 지역)에서 2주 안에 열려 있는 축제·공연·전시(관광공사·문화정보원).
// 검색(제목·장소·주소 글자), 시·도와 구·군 필터, 종류 칩으로 좁힘.
// weatherOn: 내 지역(홈) 날짜별 예보. 고른 시·도가 내 지역일 때만 행사 날 날씨를 붙임
export function FestivalList({ city, nowHour, onAdd, today, weatherOn }: { city?: string; nowHour: number; onAdd: (event: Omit<CalendarEvent, 'id'>) => void; today: string; weatherOn: (day: string) => { temperature?: number; weatherLabel?: string } }) {
  const [sido, setSido] = useState(() => SIDO.find((name) => (city ?? '').startsWith(name)) ?? '서울');
  // 받아 온 목록을 시·도와 함께 둠(시·도를 바꾸면 예전 목록이 섞이지 않게)
  const [data, setData] = useState<{ items: FestivalItem[]; sido: string; spots: FestivalItem[] } | null>(null);
  // 처음엔 3건만, '더 보기'로 나머지
  // 배너마다 사진 2장·그라데이션이라 한 번에 다 그리면 버벅임 → 누를 때마다 5건씩
  const [count, setCount] = useState(FIRST_COUNT);
  // 종류 칩(있는 종류만). 처음엔 전체
  const [kind, setKind] = useState(ALL);
  const [gu, setGu] = useState(ALL);
  // 자동 테마(이번 주말·비 와도 OK 등). 다시 누르면 해제
  const [theme, setTheme] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [regionOpen, setRegionOpen] = useState(false);
  const [opened, setOpened] = useState<FestivalItem | null>(null);
  const bannerWidth = useWindowDimensions().width - 40;
  useEffect(() => {
    let alive = true;
    getFestivals(sido)
      .then((result) => result ?? {}, () => ({}) as { items?: FestivalItem[]; spots?: FestivalItem[] })
      .then((result) => { if (alive) setData({ items: result.items ?? [], sido, spots: result.spots ?? [] }); });
    return () => { alive = false; };
  }, [sido]);
  const loaded = data?.sido === sido;
  const items = loaded ? data.items : [];
  const guOf = (item: FestivalItem) => placeArea(item.address)?.region ?? '';
  // 구·군은 행사가 많은 순
  const gus = [...new Set(items.map(guOf).filter(Boolean))].sort((a, b) => items.filter((item) => guOf(item) === b).length - items.filter((item) => guOf(item) === a).length);
  const words = query.replace(/\s+/g, '').toLowerCase();
  const hit = (item: FestivalItem) => !words || `${item.title}${item.place ?? ''}${item.address}`.replace(/\s+/g, '').toLowerCase().includes(words);
  const filtered = items.filter((item) => (gu === ALL || guOf(item) === gu) && hit(item));
  // 겨울 스키장·눈썰매장은 전국(내 시·도 먼저, 서버 순서)이라 구·군 필터는 안 씀
  const spots = loaded ? data.spots.filter(hit) : [];
  // 지금 거른 행사에 하나라도 있는 테마만 보임. 스키·눈썰매는 이번 주말 다음
  const eventThemes: string[] = FESTIVAL_THEMES.filter((name) => filtered.some((item) => inFestivalTheme(name, item, today)));
  const themes = spots.length ? [...eventThemes.slice(0, 1), SPOT_THEME, ...eventThemes.slice(1)] : eventThemes;
  const themed = theme === SPOT_THEME && spots.length ? spots
    : theme && eventThemes.includes(theme) ? filtered.filter((item) => inFestivalTheme(theme, item, today)) : filtered;
  const kinds = [ALL, ...KINDS.filter((name) => themed.some((item) => item.kind === name))];
  const resetPage = () => setCount(FIRST_COUNT);
  const homeSido = (city ?? '').startsWith(sido);
  // 행사 날 = 이미 열려 있으면 오늘, 아니면 시작일(일정 만들 때와 같은 날)
  const weatherOnDay = (day: string): FestivalDay | null => {
    if (!homeSido) return null;
    const { temperature, weatherLabel } = weatherOn(day);
    if (!weatherLabel) return null;
    const when = day === today ? '오늘' : day === addDays(today, 1) ? '내일' : shortDate(day);
    const temp = typeof temperature === 'number' ? ` ${Math.round(temperature)}°` : '';
    return { day, label: `${weatherLabel}${temp}`, rainy: /비|눈|소나기/.test(weatherLabel), temperature, text: `${when} ${weatherLabel}${temp}`, when };
  };
  // 스키장 등 날짜 없는 장소는 내 지역 날씨가 맞지 않아 안 붙임
  const weatherOf = (item: FestivalItem) => (item.start ? weatherOnDay(item.start > today ? item.start : today) : null);
  // 상세 '가기 좋은 날': 행사 기간 중 예보가 있는 날(오늘부터 10일 안)
  const daysOf = (item: FestivalItem) => {
    const days: FestivalDay[] = [];
    for (let day = item.start > today ? item.start : today; day <= item.end && day <= addDays(today, 9); day = addDays(day, 1)) {
      const entry = weatherOnDay(day);
      if (entry) days.push(entry);
    }
    return days;
  };
  // 이번 주(7일 안)에 시작하거나 끝나는 것을 먼저, 나머지는 서버 순서(진행 중·시작일, 장기 행사는 뒤) 그대로
  const weekEnd = addDays(today, 7);
  const thisWeek = (item: FestivalItem) => (item.start >= today && item.start <= weekEnd) || item.end <= weekEnd;
  const shown = (kind === ALL ? themed : themed.filter((item) => item.kind === kind))
    .map((item, index) => ({ item, index }))
    .sort((a, b) => Number(thisWeek(b.item)) - Number(thisWeek(a.item)) || a.index - b.index)
    .map(({ item }) => item);
  const chip = (name: string, selected: boolean, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      hitSlop={4}
      key={name}
      onPress={() => { onPress(); resetPage(); }}
      style={[styles.hotPlaceChip, selected && { borderColor: accentTone }]}
    >
      <Text style={[styles.hotPlaceChipText, selected && { color: accentTone }]}>{name}</Text>
    </Pressable>
  );
  return (
    <View style={styles.festivalSection}>
      <View style={styles.defaultGuideSourceRow}>
        <DoodleIcon name="flag-outline" size={17} />
        <Text style={styles.defaultGuideSourceTitle}>다가오는 행사</Text>
        <Text numberOfLines={1} style={styles.defaultGuideSourceHint}>2주 안 · 한국관광공사·문화정보원</Text>
      </View>
      {/* 검색: 제목·장소·주소 글자 */}
      <View style={styles.festivalSearchRow}>
        <DoodleIcon name="search" size={18} />
        <TextInput
          accessibilityLabel="행사 검색"
          onChangeText={(text) => { setQuery(text); resetPage(); }}
          placeholder="행사·장소 검색"
          placeholderTextColor="#9A9AA3"
          returnKeyType="search"
          style={styles.festivalSearchInput}
          value={query}
        />
        {!!query && (
          <Pressable accessibilityLabel="검색어 지우기" hitSlop={8} onPress={() => { setQuery(''); resetPage(); }}>
            <DoodleIcon color="#9A9AA3" name="close" size={16} />
          </Pressable>
        )}
      </View>
      {/* 지역: 누르면 시·도와 구·군 칩이 펼쳐짐 */}
      <Pressable
        accessibilityLabel={`지역 ${sido} ${gu === ALL ? '전체' : gu}. 누르면 ${regionOpen ? '접어요' : '바꿀 수 있어요'}`}
        accessibilityRole="button"
        onPress={() => setRegionOpen((value) => !value)}
        style={({ pressed }) => [styles.festivalRegionRow, pressed && styles.pressedFeedback]}
      >
        <DoodleIcon name="location-sharp" size={17} />
        <Text style={[styles.festivalRegionText, { color: accentTone }]}>{sido}{gu === ALL ? '' : ` · ${gu}`}</Text>
        <DoodleIcon name={regionOpen ? 'chevron-up' : 'chevron-down'} size={14} />
      </Pressable>
      {regionOpen && (
        <View style={styles.festivalRegionPanel}>
          <Text style={styles.festivalRegionLabel}>시·도</Text>
          <View style={styles.festivalChipWrap}>{SIDO.map((name) => chip(name, name === sido, () => { setSido(name); setGu(ALL); setKind(ALL); }))}</View>
          {gus.length > 1 && (
            <>
              <Text style={styles.festivalRegionLabel}>구·군</Text>
              <View style={styles.festivalChipWrap}>{[ALL, ...gus].map((name) => chip(name, name === gu, () => setGu(name)))}</View>
            </>
          )}
        </View>
      )}
      {themes.length > 0 && (
        <ScrollView contentContainerStyle={styles.festivalThemeRow} horizontal showsHorizontalScrollIndicator={false} style={styles.festivalThemeScroll}>
          {themes.map((name) => chip(`# ${name}`, name === theme, () => { setTheme((value) => (value === name ? null : name)); setKind(ALL); }))}
        </ScrollView>
      )}
      {kinds.length > 2 && <View style={styles.hotPlaceChipRow}>{kinds.map((name) => chip(name, name === kind, () => setKind(name)))}</View>}
      {shown.some((item) => item.kind === '축제' && weatherOf(item)?.rainy) && (
        <Text style={styles.festivalRainHint}>비 소식이 있는 축제가 있어요. 실내 공연·전시도 둘러보세요.</Text>
      )}
      {loaded && shown.length === 0 && (
        <Text style={styles.festivalEmpty}>{items.length === 0 ? `${sido}에서 2주 안에 열리는 행사를 찾지 못했어요.` : '조건에 맞는 행사가 없어요.'}</Text>
      )}
      {/* 행사마다 화면 폭 큰 사진, 아래쪽을 어둡게 흐려 그 위에 흰 글씨(사진 없으면 강조색 바탕) */}
      {shown.slice(0, count).map((item) => (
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
              {/* 흐린 배경은 1/8 크기로 읽어 흐리게 한 뒤 8배로 키움(흐림 계산이 약 1/64, 여러 장 그려도 덜 버벅임) */}
              <Image
                blurRadius={3}
                resizeMethod="resize"
                resizeMode="cover"
                source={{ uri: item.image }}
                style={{ height: 190 / BLUR_SHRINK, left: 0, position: 'absolute', top: 0, transform: [{ scale: BLUR_SHRINK }], transformOrigin: 'top left', width: bannerWidth / BLUR_SHRINK }}
              />
              <Image accessibilityIgnoresInvertColors resizeMethod="resize" resizeMode="contain" source={{ uri: item.image }} style={StyleSheet.absoluteFill} />
            </>
            // resize: 원본(포스터는 수천 px)이 아니라 배너 크기로 줄여 읽어 메모리·디코딩을 아낌
            : <Image accessibilityIgnoresInvertColors resizeMethod="resize" resizeMode="cover" source={{ uri: item.image }} style={StyleSheet.absoluteFill} />)}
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
            {((!!item.start && item.start <= today) || !!weatherOf(item)) && (
              <Text style={styles.festivalBannerBadge}>{[!!item.start && item.start <= today && '진행 중', weatherOf(item)?.text].filter(Boolean).join(' · ')}</Text>
            )}
            <Text numberOfLines={2} style={styles.festivalBannerTitle}>{item.title}</Text>
            {/* 한 줄 소개(서버가 상세 소개 첫 문장을 붙임, 공연·전시는 없는 경우가 많음) */}
            {!!item.summary && <Text numberOfLines={1} style={styles.festivalBannerSummary}>{item.summary}</Text>}
            <View style={styles.festivalBannerMetaRow}>
              <Text numberOfLines={1} style={styles.festivalBannerMeta}>{[periodText(item), item.place || (item.start ? placeArea(item.address)?.region : item.address.split(' ').slice(0, 2).join(' '))].filter(Boolean).join(' · ')}</Text>
              <DoodleIcon color="#FFFFFF" name="chevron-forward" noSpark size={18} />
            </View>
          </View>
        </Pressable>
      ))}
      {shown.length > FIRST_COUNT && (
        <Pressable
          accessibilityLabel={count >= shown.length ? '행사 접기' : `행사 더 보기, ${shown.length - count}건 남음`}
          accessibilityRole="button"
          hitSlop={6}
          onPress={() => setCount((value) => (value >= shown.length ? FIRST_COUNT : value + MORE_COUNT))}
          style={({ pressed }) => [styles.festivalMoreButton, pressed && styles.pressedFeedback]}
        >
          <Text style={[styles.festivalMoreText, { color: accentTone }]}>{count >= shown.length ? '접기' : `더 보기 · ${shown.length - count}건 남음`}</Text>
          <DoodleIcon name={count >= shown.length ? 'chevron-up' : 'chevron-down'} size={14} />
        </Pressable>
      )}
      <FestivalDetail
        item={opened}
        days={opened ? daysOf(opened) : []}
        onAdd={(detail, day) => {
          if (opened) onAdd(festivalEvent(opened, today, nowHour, detail?.time, day ?? undefined));
          setOpened(null);
        }}
        onClose={() => setOpened(null)}
        periodText={opened ? periodText(opened) : ''}
        weatherText={opened ? weatherOf(opened)?.text : undefined}
      />
    </View>
  );
}

const FIRST_COUNT = 3;
const MORE_COUNT = 5;
const BLUR_SHRINK = 8;
const isPoster = (item: FestivalItem) => item.kind === '공연' || item.kind === '전시';
const ALL = '전체';
const KINDS = ['축제', '공연', '전시'];
const SPOT_THEME = '스키·눈썰매';
const SIDO = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];

const shortDate = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
const periodText = (item: FestivalItem) => (!item.start ? `${item.kind ?? ''} · 겨울 시즌` : item.start === item.end ? shortDate(item.start) : `${shortDate(item.start)}~${shortDate(item.end)}`);
