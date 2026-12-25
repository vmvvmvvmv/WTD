import { useEffect, useMemo, useState } from 'react';
import { Keyboard, Pressable, ScrollView, Text, View } from 'react-native';

import { getGuidePlaceList } from '../../api/dustEndpoints';
import { COPY } from '../../constants/copy';
import { hotPlaceEvent, openSlot, type PlaceInfo, placeOpenText } from '../../features/dashboard/hotPlaces';
import { ALL, filterPlaces, type ListPlace, type PlaceGroup, placeKinds, placeThemes, STAR_THEME, type StarredPlace } from '../../features/places/guideList';
import { formatDistanceKm, regionPicks } from '../../features/region/regionPlaceSearch';
import { useCachedStations } from '../../features/stations/useCachedStations';
import { loadPlaceStars, savePlaceStars } from '../../storage/appStorage';
import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import type { CalendarEvent } from '../../types/calendar';
import { haversineKm } from '../../utils/geo';
import { makeCalendarId, nextWholeHourDateTime } from '../calendar/calendarUtils';
import { PlaceDetail } from '../home/PlaceDetail';
import { useLoadPlaceInfos } from '../home/useHotPlaces';
import { RegionKeywordRows } from '../shared/RegionSearchRows';
import { PhotoBanner } from './PhotoBanner';
import { FilterChip, MoreRow, RegionRow, SearchRow, SIDO } from './RecommendFilters';

const FIRST_COUNT = 6;
const MORE_COUNT = 5;
// 받은 목록은 앱을 켜 둔 동안 기억(칸을 오가도 다시 안 받음)
let lists: Record<string, ListPlace[]> = {};

// 일정 추천의 관광지·맛집: 고른 시·도(처음엔 내 지역)의 사진 있는 곳. 칸을 바꿔도 고른 지역은 그대로
// center: 홈 지역의 위치. 거리와 오늘 날씨는 고른 시·도가 홈 지역일 때만 붙임
export function PlaceList({ center, city, group, onAdd, today, todayWeather }: { center: { lat: number; lng: number } | null; city?: string; group: PlaceGroup; onAdd: (event: CalendarEvent) => void; today: string; todayWeather: { temperature?: number; weatherLabel?: string } }) {
  const [sido, setSido] = useState(() => SIDO.find((name) => (city ?? '').startsWith(name)) ?? '서울');
  const [gu, setGu] = useState(ALL);
  const [query, setQuery] = useState('');
  // 테마·종류·펼친 수는 칸마다 따로
  const [picked, setPicked] = useState<{ count: number; group: PlaceGroup; kind: string; theme: string | null }>({ count: FIRST_COUNT, group, kind: ALL, theme: null });
  const { count, kind, theme } = picked.group === group ? picked : { count: FIRST_COUNT, kind: ALL, theme: null };
  const pick = (change: { count?: number; kind?: string; theme?: string | null }) => setPicked({ count: FIRST_COUNT, group, kind, theme, ...change });
  const [opened, setOpened] = useState<ListPlace | null>(null);
  const [infos, setInfos] = useState<Record<string, PlaceInfo>>({});
  // 찜한 곳(폰에 저장, 다른 시·도 것도 '# 찜'에 함께)
  const [stars, setStars] = useState<StarredPlace[]>([]);
  useEffect(() => { loadPlaceStars().then(setStars, () => {}); }, []);
  const toggleStar = (place: ListPlace) => {
    const next = stars.some((star) => star.id === place.id) ? stars.filter((star) => star.id !== place.id) : [...stars, { ...place, group }];
    setStars(next);
    savePlaceStars(next);
  };

  const key = `${sido}:${group}`;
  const [loaded, setLoaded] = useState(lists);
  const [failed, setFailed] = useState('');
  const [attempt, setAttempt] = useState(0);
  const all = loaded[key];
  useEffect(() => {
    if (all) return undefined;
    let alive = true;
    const fail = () => { if (alive) setFailed(key); };
    getGuidePlaceList(sido, group).then((data) => {
      if (!Array.isArray(data?.places)) return fail();
      lists = { ...lists, [key]: data.places };
      if (alive) { setLoaded(lists); setFailed(''); }
    }, fail);
    return () => { alive = false; };
  }, [all, attempt, group, key, sido]);

  const stations = useCachedStations();
  const regions = useMemo(() => regionPicks(stations, query, SIDO), [query, stations]);
  const pickSido = (name: string, district = ALL) => { setSido(name); setGu(district); setPicked({ count: FIRST_COUNT, group, kind: ALL, theme: null }); };
  const pickRegion = (region?: (typeof regions)[number]) => {
    if (!region) return;
    Keyboard.dismiss();
    pickSido(region.sido, region.gu);
    setQuery('');
  };

  const homeSido = (city ?? '').startsWith(sido);
  const near = homeSido ? center : null;
  const places = all ?? [];
  const guCounts = new Map<string, number>();
  for (const place of places) if (place.district_name) guCounts.set(place.district_name, (guCounts.get(place.district_name) ?? 0) + 1);
  const gus = [...guCounts].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  const myStars = stars.filter((star) => star.group === group);
  const themes = placeThemes(group, myStars.length > 0, !!near);
  const activeTheme = theme && themes.includes(theme) ? theme : null;
  const themed = activeTheme === STAR_THEME
    ? filterPlaces(myStars, { gu: ALL, kind: ALL, query, theme: null }, null)
    : filterPlaces(places, { gu, kind: ALL, query, theme: activeTheme }, near);
  const kinds = placeKinds(themed);
  const activeKind = kinds.includes(kind) ? kind : ALL;
  const shown = activeKind === ALL ? themed : themed.filter((place) => place.theme === activeKind);
  const visible = shown.slice(0, count);
  // 운영 시간은 보이는 카드만 차례로
  useLoadPlaceInfos(visible.map((place) => place.id).join(), setInfos);

  const slot = nextWholeHourDateTime(today);
  // 다른 시·도에서 찜한 곳은 홈 지역 날씨·거리가 맞지 않아 안 붙임
  const local = (place: ListPlace) => homeSido && places.some((each) => each.id === place.id);
  const kmOf = (place: ListPlace) => (near && local(place) ? haversineKm(near.lat, near.lng, place.lat, place.lng) : undefined);
  const { temperature, weatherLabel } = todayWeather;
  const badgeOf = (place: ListPlace) => [
    stars.some((star) => star.id === place.id) && '찜',
    place.theme,
    place.indoor ? '실내' : local(place) && weatherLabel && `오늘 ${weatherLabel}${typeof temperature === 'number' ? ` ${Math.round(temperature)}°` : ''}`,
  ].filter(Boolean).join(' · ');
  const metaOf = (place: ListPlace) => {
    const km = kmOf(place);
    return [km === undefined ? place.district_name : formatDistanceKm(km), placeOpenText(infos[place.id], slot.time)].filter(Boolean).join(' · ');
  };
  const name = group === 'food' ? '맛집' : '관광지';
  return (
    <View style={styles.festivalSection}>
      <SearchRow
        label={`${name} 검색`}
        onChange={(text) => { setQuery(text); pick({}); }}
        // 맞는 곳이 없을 때만 맨 위 지역으로(이름으로 찾은 결과를 치우지 않게)
        onSubmit={() => { if (shown.length === 0) pickRegion(regions[0]); }}
        placeholder={group === 'food' ? '식당·지역 검색' : '관광지·지역 검색'}
        value={query}
      />
      <RegionKeywordRows
        keywords={regions.map((region) => region.label)}
        onPick={(label) => pickRegion(regions.find((region) => region.label === label))}
        query={query}
      />
      <RegionRow gu={gu} gus={gus} onGu={(value) => { setGu(value); pick({}); }} onSido={(value) => pickSido(value)} sido={sido} />
      {themes.length > 0 && <Text style={styles.festivalFilterLabel}>테마</Text>}
      {themes.length > 0 && (
        <ScrollView contentContainerStyle={styles.festivalThemeRow} horizontal showsHorizontalScrollIndicator={false} style={styles.festivalThemeScroll}>
          {themes.map((value) => <FilterChip key={value} name={`# ${value}`} onPress={() => pick({ kind: ALL, theme: value === activeTheme ? null : value })} selected={value === activeTheme} />)}
        </ScrollView>
      )}
      {kinds.length > 2 && <Text style={styles.festivalFilterLabel}>종류</Text>}
      {kinds.length > 2 && (
        <ScrollView contentContainerStyle={styles.festivalThemeRow} horizontal showsHorizontalScrollIndicator={false} style={styles.festivalThemeScroll}>
          {kinds.map((value) => <FilterChip key={value} name={value} onPress={() => pick({ kind: value })} selected={value === activeKind} />)}
        </ScrollView>
      )}
      {!all && failed === key && activeTheme !== STAR_THEME ? (
        <Pressable accessibilityRole="button" onPress={() => { setFailed(''); setAttempt((value) => value + 1); }}>
          <Text style={styles.festivalEmpty}>지금 불러오지 못했어요 · <Text style={{ color: accentTone, fontWeight: '700' }}>{COPY.retry} ›</Text></Text>
        </Pressable>
      ) : !!all && shown.length === 0 && regions.length === 0 && (
        <Pressable accessibilityRole={gu === ALL ? 'text' : 'button'} disabled={gu === ALL} onPress={() => { setGu(ALL); pick({}); }}>
          <Text style={styles.festivalEmpty}>{query ? '조건에 맞는 곳이 없어요' : '이 지역에서 찾지 못했어요'}{gu !== ALL && <Text style={{ color: accentTone, fontWeight: '700' }}> · {sido} 전체 보기 ›</Text>}</Text>
        </Pressable>
      )}
      {visible.map((place) => (
        <PhotoBanner
          accessibilityLabel={`${place.title}, ${badgeOf(place)}, ${metaOf(place)}. 누르면 자세히 봐요`}
          badge={badgeOf(place)}
          image={place.image}
          key={place.id}
          meta={metaOf(place)}
          noImageIcon="location-sharp"
          onPress={() => setOpened(place)}
          title={place.title}
        />
      ))}
      <MoreRow count={count} first={FIRST_COUNT} label={name} onPress={() => pick({ count: count >= shown.length ? FIRST_COUNT : count + MORE_COUNT })} total={shown.length} unit="곳" />
      {shown.length > 0 && <Text style={styles.recommendSource}>한국관광공사 · 티맵 방문 기준</Text>}
      <PlaceDetail
        onAdd={() => {
          if (opened) onAdd(hotPlaceEvent({ ...opened, label: opened.title }, openSlot(infos[opened.id], slot), !opened.indoor, makeCalendarId()));
          setOpened(null);
        }}
        onClose={() => setOpened(null)}
        onToggleStar={() => opened && toggleStar(opened)}
        place={opened && { address: opened.address, category: group === 'food' ? opened.theme : opened.kind, distanceKm: kmOf(opened), id: opened.id, image: opened.image, indoor: opened.indoor, info: infos[opened.id], label: opened.title, lat: opened.lat, lng: opened.lng }}
        starred={!!opened && stars.some((star) => star.id === opened.id)}
      />
    </View>
  );
}
