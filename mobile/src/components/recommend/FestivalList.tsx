import { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, Text, View } from 'react-native';

import { getFestivals, getPlaceImage, type FestivalItem } from '../../api/dustEndpoints';
import { COPY } from '../../constants/copy';
import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import type { CalendarEvent } from '../../types/calendar';
import { DoodleIcon } from '../shared/DoodleIcon';
import { RegionKeywordRows } from '../shared/RegionSearchRows';
import { regionPicks } from '../../features/region/regionPlaceSearch';
import { useCachedStations } from '../../features/stations/useCachedStations';
import { FestivalDetail, type FestivalDay } from './FestivalDetail';
import { PhotoBanner } from './PhotoBanner';
import { FilterChip, MoreRow, RegionRow, SearchRow, SIDO } from './RecommendFilters';
import { ALL } from '../../features/places/guideList';
import { addDays } from '../calendar/calendarUtils';
import { haversineKm } from '../../utils/geo';
import { loadFestivalStars, saveFestivalStars } from '../../storage/appStorage';
import { FESTIVAL_THEMES, festivalEvent, inFestivalTheme, placeArea } from '../../features/dashboard/hotPlaces';

// 일정 추천 탭 '다가오는 행사': 고른 시·도(처음엔 내 지역)에서 2주 안에 열려 있는 축제·공연·전시(관광공사·문화정보원).
// 검색(제목·장소·주소 글자), 시·도와 구·군 필터, 종류 칩으로 좁힘.
// weatherOn: 내 지역(홈) 날짜별 예보. 고른 시·도가 내 지역일 때만 행사 날 날씨를 붙임
// weatherAt: 스키장처럼 내 지역이 아닌 곳의 오늘 날씨(좌표로)
type DayWeather = { temperature?: number; weatherLabel?: string };
type FestivalData = { failed?: boolean; items: FestivalItem[]; sido: string; spots: FestivalItem[] };
// 시·도마다 마지막으로 받은 목록. 다시 받다 실패하면 이걸 보여 준다(앱을 켜 둔 동안만).
const lastBySido: Record<string, FestivalData> = {};
export function FestivalList({ city, nowHour, onAdd, today, weatherAt, weatherOn }: { city?: string; nowHour: number; onAdd: (event: Omit<CalendarEvent, 'id'>) => void; today: string; weatherAt: (lat: number, lng: number) => Promise<DayWeather>; weatherOn: (day: string) => DayWeather }) {
  const [sido, setSido] = useState(() => SIDO.find((name) => (city ?? '').startsWith(name)) ?? '서울');
  // 받아 온 목록을 시·도와 함께 둠(시·도를 바꾸면 예전 목록이 섞이지 않게)
  const [data, setData] = useState<FestivalData | null>(null);
  const [attempt, setAttempt] = useState(0);
  // 처음엔 3건만, '더 보기'로 나머지
  // 배너마다 사진 2장·그라데이션이라 한 번에 다 그리면 버벅임 → 누를 때마다 5건씩
  const [count, setCount] = useState(FIRST_COUNT);
  // 종류 칩(있는 종류만). 처음엔 전체
  const [kind, setKind] = useState(ALL);
  const [gu, setGu] = useState(ALL);
  // 자동 테마(이번 주말·비 와도 OK 등). 다시 누르면 해제
  const [theme, setTheme] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const stations = useCachedStations();
  // 검색어가 지역 이름이면('강남구') 고를 수 있는 지역 줄
  const regions = useMemo(() => regionPicks(stations, query, SIDO), [query, stations]);
  const [opened, setOpened] = useState<FestivalItem | null>(null);
  // 찜한 행사(폰에 저장, 다른 시·도 것도 '# 찜'에 함께). 끝난 행사는 안 보임
  const [stars, setStars] = useState<FestivalItem[]>([]);
  useEffect(() => { loadFestivalStars().then(setStars, () => {}); }, []);
  const starIds = new Set(stars.map((item) => item.id));
  const toggleStar = (item: FestivalItem) => setStars((value) => {
    const next = value.some((star) => star.id === item.id) ? value.filter((star) => star.id !== item.id) : [...value, item];
    saveFestivalStars(next);
    return next;
  });
  // 자료에 사진이 없는 행사·장소는 이름으로 네이버 사진을 찾아 채움(못 찾으면 null → 손그림 아이콘)
  const [found, setFound] = useState<Record<string, string | null>>({});
  // 보이는 스키장·눈썰매장만 그곳 오늘 날씨를 받음(못 받으면 null → 날씨 없이)
  const [spotWeather, setSpotWeather] = useState<Record<string, DayWeather | null>>({});
  // 이미 요청한 사진·날씨(답이 하나 올 때마다 목록이 바뀌어도 같은 것을 또 요청하지 않게)
  const requested = useRef(new Set<string>());
  useEffect(() => {
    let alive = true;
    const fail = () => { if (alive) setData({ ...(lastBySido[sido] ?? { items: [], sido, spots: [] }), failed: true }); };
    getFestivals(sido).then((result) => {
      if (!result || result.unavailable) return fail();
      const fresh = { items: result.items ?? [], sido, spots: result.spots ?? [] };
      lastBySido[sido] = fresh;
      if (alive) setData(fresh);
    }, fail);
    return () => { alive = false; };
  }, [sido, attempt]);
  const loaded = data?.sido === sido;
  const items = loaded ? data.items : [];
  const guOf = (item: FestivalItem) => placeArea(item.address)?.region ?? '';
  // 구·군은 행사가 많은 순
  const gus = [...new Set(items.map(guOf).filter(Boolean))].sort((a, b) => items.filter((item) => guOf(item) === b).length - items.filter((item) => guOf(item) === a).length);
  const words = query.replace(/\s+/g, '').toLowerCase();
  const hit = (item: FestivalItem) => !words || `${item.title}${item.place ?? ''}${item.address}`.replace(/\s+/g, '').toLowerCase().includes(words);
  const filtered = items.filter((item) => (gu === ALL || guOf(item) === gu) && hit(item));
  // 겨울 스키장·눈썰매장은 전국(내 시·도 먼저, 서버 순서)이라 구·군 필터는 안 씀
  // 가까운 순: 기준점은 고른 시·도 행사 좌표의 평균(앱에 내 위치 좌표가 따로 없어서)
  // shortcut: 시·도 한가운데쯤이라 같은 시·도 안 거리는 대략, GPS 좌표를 들고 다니게 되면 그걸로 바꾸기
  const placed = items.filter((item) => typeof item.lat === 'number' && typeof item.lng === 'number');
  const origin = placed.length ? [placed.reduce((sum, item) => sum + (item.lat ?? 0), 0) / placed.length, placed.reduce((sum, item) => sum + (item.lng ?? 0), 0) / placed.length] : null;
  const distanceOf = (item: FestivalItem) => (origin && typeof item.lat === 'number' && typeof item.lng === 'number' ? haversineKm(origin[0], origin[1], item.lat, item.lng) : Infinity);
  const spots = loaded ? data.spots.filter(hit).sort((a, b) => distanceOf(a) - distanceOf(b)) : [];
  const liveStars = stars.filter((item) => (!item.end || item.end >= today) && hit(item));
  // 지금 거른 행사에 하나라도 있는 테마만 보임. 스키·눈썰매는 이번 주말 다음
  const eventThemes: string[] = FESTIVAL_THEMES.filter((name) => filtered.some((item) => inFestivalTheme(name, item, today)));
  const themes = [...(liveStars.length ? [STAR_THEME] : []), ...(spots.length ? [...eventThemes.slice(0, 1), SPOT_THEME, ...eventThemes.slice(1)] : eventThemes)];
  const themed = theme === STAR_THEME && liveStars.length ? liveStars
    : theme === SPOT_THEME && spots.length ? spots
    : theme && eventThemes.includes(theme) ? filtered.filter((item) => inFestivalTheme(theme, item, today)) : filtered;
  const kinds = [ALL, ...KINDS.filter((name) => themed.some((item) => item.kind === name))];
  const resetPage = () => setCount(FIRST_COUNT);
  const pickRegion = (region?: (typeof regions)[number]) => {
    if (!region) return;
    Keyboard.dismiss();
    setSido(region.sido);
    setGu(region.gu ?? ALL);
    setKind(ALL);
    setTheme(null);
    setQuery('');
    resetPage();
  };
  const homeSido = (city ?? '').startsWith(sido);
  // 행사 날 = 이미 열려 있으면 오늘, 아니면 시작일(일정 만들 때와 같은 날)
  const weatherOnDay = (day: string): FestivalDay | null => {
    if (!homeSido) return null;
    return dayEntry(day, weatherOn(day));
  };
  const dayEntry = (day: string, { temperature, weatherLabel }: DayWeather): FestivalDay | null => {
    if (!weatherLabel) return null;
    const when = day === today ? '오늘' : day === addDays(today, 1) ? '내일' : shortDate(day);
    const temp = typeof temperature === 'number' ? ` ${Math.round(temperature)}°` : '';
    return { day, label: `${weatherLabel}${temp}`, rainy: /비|눈|소나기/.test(weatherLabel), temperature, text: `${when} ${weatherLabel}${temp}`, when };
  };
  // 스키장 등 날짜 없는 장소, 다른 시·도에서 찜한 행사는 내 지역 날씨가 맞지 않아 안 붙임
  const local = (item: FestivalItem) => items.some((each) => each.id === item.id);
  const weatherOf = (item: FestivalItem) => (!item.start ? (spotWeather[item.id] ? dayEntry(today, spotWeather[item.id]!) : null)
    : local(item) ? weatherOnDay(item.start > today ? item.start : today) : null);
  // 상세 '날짜별 날씨': 행사 기간 중 예보가 있는 날(오늘부터 10일 안)
  const daysOf = (item: FestivalItem) => {
    const days: FestivalDay[] = [];
    if (!local(item)) return days;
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
  const visible = shown.slice(0, count).map((item) => (item.image || !found[item.id] ? item : { ...item, image: found[item.id] ?? '' }));
  const lookups = visible.filter((item) => !item.image && !(item.id in found)).map((item) => `${item.id}\t${item.title}\t${item.address.split(' ').slice(0, 2).join(' ')}`).join('\n');
  const spotLookups = visible.filter((item) => !item.start && typeof item.lat === 'number' && typeof item.lng === 'number' && !(item.id in spotWeather)).map((item) => `${item.id}\t${item.lat}\t${item.lng}`).join('\n');
  useEffect(() => {
    if (!spotLookups) return undefined;
    for (const line of spotLookups.split('\n')) {
      const [id, lat, lng] = line.split('\t');
      if (requested.current.has(`w${id}`)) continue;
      requested.current.add(`w${id}`);
      weatherAt(Number(lat), Number(lng))
        .then((value) => value, () => null)
        .then((value) => setSpotWeather((map) => ({ ...map, [id]: value })));
    }
    return undefined;
    // weatherAt은 렌더마다 새 함수라 빼고, 받을 목록(spotLookups)이 바뀔 때만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spotLookups]);
  useEffect(() => {
    if (!lookups) return undefined;
    for (const line of lookups.split('\n')) {
      const [id, title, area] = line.split('\t');
      if (requested.current.has(`i${id}`)) continue;
      requested.current.add(`i${id}`);
      getPlaceImage(`${area} ${title}`, title)
        .then((data) => (data?.url?.startsWith('http') ? data.url.replace('http://', 'https://') : null), () => null)
        .then((url) => setFound((value) => ({ ...value, [id]: url })));
    }
    return undefined;
  }, [lookups]);
  const chip = (name: string, selected: boolean, onPress: () => void) => <FilterChip key={name} name={name} onPress={() => { onPress(); resetPage(); }} selected={selected} />;
  return (
    <View style={styles.festivalSection}>
      <View style={styles.defaultGuideSourceRow}>
        <DoodleIcon name="flag-outline" size={17} />
        <Text style={styles.defaultGuideSourceTitle}>다가오는 행사</Text>
        <Text numberOfLines={1} style={styles.defaultGuideSourceHint}>2주 안 · 한국관광공사·문화정보원</Text>
      </View>
      {/* 검색: 제목·장소·주소 글자 */}
      <SearchRow
        label="행사 검색"
        onChange={(text) => { setQuery(text); resetPage(); }}
        // 맞는 행사가 없을 때만 맨 위 지역으로(행사 이름으로 찾은 결과를 치우지 않게)
        onSubmit={() => { if (shown.length === 0) pickRegion(regions[0]); }}
        placeholder="행사·장소·지역 검색"
        value={query}
      />
      <RegionKeywordRows
        keywords={regions.map((region) => region.label)}
        onPick={(label) => pickRegion(regions.find((region) => region.label === label))}
        query={query}
      />
      <RegionRow
        gu={gu}
        gus={gus}
        onGu={(name) => { setGu(name); resetPage(); }}
        onSido={(name) => { setSido(name); setGu(ALL); setKind(ALL); resetPage(); }}
        sido={sido}
      />
      {/* 칩 줄마다 무엇을 고르는지 작은 설명 한 줄 */}
      {themes.length > 0 && <Text style={styles.festivalFilterLabel}>테마</Text>}
      {themes.length > 0 && (
        <ScrollView contentContainerStyle={styles.festivalThemeRow} horizontal showsHorizontalScrollIndicator={false} style={styles.festivalThemeScroll}>
          {themes.map((name) => chip(`# ${name}`, name === theme, () => { setTheme((value) => (value === name ? null : name)); setKind(ALL); }))}
        </ScrollView>
      )}
      {kinds.length > 2 && <Text style={styles.festivalFilterLabel}>종류</Text>}
      {kinds.length > 2 && <View style={styles.hotPlaceChipRow}>{kinds.map((name) => chip(name, name === kind, () => setKind(name)))}</View>}
      {shown.some((item) => item.kind === '축제' && weatherOf(item)?.rainy) && (
        <Text style={styles.festivalRainHint}>비 소식이 있는 축제가 있어요. 실내 공연·전시도 둘러보세요.</Text>
      )}
      {loaded && data.failed && items.length === 0 ? (
        <Pressable accessibilityRole="button" onPress={() => { setData(null); setAttempt((value) => value + 1); }}>
          <Text style={styles.festivalEmpty}>행사 정보를 지금 불러오지 못했어요. <Text style={{ color: accentTone, fontWeight: '700' }}>{COPY.retry} ›</Text></Text>
        </Pressable>
      ) : loaded && shown.length === 0 && regions.length === 0 && (
        <Text style={styles.festivalEmpty}>{items.length === 0 || (gu !== ALL && !gus.includes(gu)) ? `${sido}${gu === ALL ? '' : ` ${gu}`}에서 2주 안에 열리는 행사를 찾지 못했어요.` : '조건에 맞는 행사가 없어요.'}</Text>
      )}
      {visible.map((item) => (
        <PhotoBanner
          accessibilityLabel={`${item.title}, ${periodText(item)}. 누르면 자세히 봐요`}
          badge={[starIds.has(item.id) && '찜', !!item.start && item.start <= today && '진행 중', weatherOf(item)?.text].filter(Boolean).join(' · ')}
          image={item.image}
          key={item.id}
          meta={[periodText(item), item.place || (item.start ? placeArea(item.address)?.region : item.address.split(' ').slice(0, 2).join(' ')), !item.start && distanceOf(item) < Infinity && `${Math.round(distanceOf(item))}km`].filter(Boolean).join(' · ')}
          noImageIcon={NO_IMAGE_ICONS[item.kind ?? ''] ?? 'flag-outline'}
          onPress={() => setOpened(item)}
          poster={isPoster(item)}
          // 한 줄 소개(서버가 상세 소개 첫 문장을 붙임, 공연·전시는 없는 경우가 많음)
          summary={item.summary}
          title={item.title}
        />
      ))}
      <MoreRow count={count} first={FIRST_COUNT} label="행사" onPress={() => setCount((value) => (value >= shown.length ? FIRST_COUNT : value + MORE_COUNT))} total={shown.length} unit="건" />
      <FestivalDetail
        item={opened}
        days={opened ? daysOf(opened) : []}
        onAdd={(detail, day) => {
          if (opened) onAdd(festivalEvent(opened, today, nowHour, detail?.time, day ?? undefined));
          setOpened(null);
        }}
        onClose={() => setOpened(null)}
        onToggleStar={() => opened && toggleStar(opened)}
        starred={!!opened && starIds.has(opened.id)}
        periodText={opened ? periodText(opened) : ''}
        weatherText={opened ? weatherOf(opened)?.text : undefined}
      />
    </View>
  );
}

const FIRST_COUNT = 3;
const MORE_COUNT = 5;
const isPoster = (item: FestivalItem) => item.kind === '공연' || item.kind === '전시';
const KINDS = ['축제', '공연', '전시'];
const SPOT_THEME = '스키·눈썰매';
const STAR_THEME = '찜';
// 손그림으로 그려지는 것만(snow-outline 등 날씨 이름은 입체 날씨 아이콘으로 그려져 어울리지 않음)
const NO_IMAGE_ICONS: Record<string, 'calendar-outline' | 'flag-outline' | 'location-sharp' | 'sparkles'> = { 공연: 'sparkles', 눈썰매장: 'location-sharp', 스키장: 'location-sharp', 전시: 'calendar-outline', 축제: 'flag-outline' };

const shortDate = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
const periodText = (item: FestivalItem) => (!item.start ? `${item.kind ?? ''} · 겨울 시즌` : item.start === item.end ? shortDate(item.start) : `${shortDate(item.start)}~${shortDate(item.end)}`);
