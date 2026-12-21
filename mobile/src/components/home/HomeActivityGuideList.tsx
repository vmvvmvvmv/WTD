import { useEffect, useRef, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, type ScrollViewInstance, Text, View } from 'react-native';
import { DoodleIcon } from '../shared/DoodleIcon';

import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import type { CalendarEvent } from '../../types/calendar';
import { ACTIVITY_WEATHER_ICONS, activityForecastColor } from '../../features/dashboard/activityWeatherIcons';
import type { buildDefaultActivityGuides } from '../../features/dashboard/defaultActivityGuides';
import type { buildHomeActivityGuideItems } from '../../features/dashboard/homeActivityGuidePresenter';
import { confirmCalendarEventMove, suggestionRangeText } from '../calendar/confirmCalendarEventMove';
import { rainFreeSuggestionText } from '../calendar/calendarRiskEvaluator';
import { confirmCalendarEventRemoval } from '../calendar/confirmCalendarEventRemoval';
import { AppActionIcon } from '../shared/AppActionIcon';
import { WeatherIcon } from '../shared/WeatherIcon';
import { COPY } from '../../constants/copy';
import { formatDistanceKm } from '../../features/region/regionPlaceSearch';
import { type HotPlace, type HotTheme, naverMoreUrl, placeInfoLine } from '../../features/dashboard/hotPlaces';
import { PlaceDetail } from './PlaceDetail';

// 홈 '활동 가이드' 탭: 오늘 일정마다 날씨 판단을 보여 주고, 일정이 없으면 추천 가이드(동네 핫플, 못 찾으면 오늘 날씨 안내)를 보여 줍니다.
export function HomeActivityGuideList({
  activityGuideRows,
  defaultActivityGuides,
  hidden,
  hotGroups = [],
  hotExpanded,
  hotLoading,
  hotKey,
  hotPage = 0,
  hotRegion,
  onAddHotPlace,
  onChangeHotPage,
  onToggleHot,
  onDeleteCalendarEvent,
  onDeleteFollowingCalendarEvents,
  onMoveCalendarEvent,
  onAddToday,
  onOpenCalendar,
  rainNote,
  todayCalendarEvents,
}: {
  activityGuideRows: ReturnType<typeof buildHomeActivityGuideItems>;
  defaultActivityGuides: ReturnType<typeof buildDefaultActivityGuides>;
  hidden: boolean;
  // 테마(칩)마다 그날의 3곳. hotPage는 지금 보는 테마
  hotGroups?: HotTheme[];
  hotPage?: number;
  // 지역·테마 묶음. 바뀌면 옆으로 넘기는 목록을 첫 장부터 새로 그림
  hotKey?: string;
  // 장소 목록을 처음 받는 중
  hotLoading?: boolean;
  // '네이버에서 더 보기' 검색에 넣을 지역
  hotRegion?: { city?: string; name?: string; region?: string };
  onChangeHotPage?: (page: number) => void;
  // 오늘 일정이 있는 날: 일정 아래 접힌 '추천 가이드' 한 줄을 펼침/접음
  hotExpanded?: boolean;
  onToggleHot?: () => void;
  // 핫플을 누르면 들어갈 시간(예: '오늘 15~17시')
  onAddHotPlace?: (place: HotPlace) => void;
  onDeleteCalendarEvent?: (eventId: string) => void;
  onDeleteFollowingCalendarEvents?: (event: CalendarEvent) => void;
  onMoveCalendarEvent?: (event: CalendarEvent) => void;
  // 오늘 일정 입력 창을 바로 엶(없으면 캘린더로 이동)
  onAddToday?: () => void;
  onOpenCalendar?: () => void;
  // 지금 비가 오면 '비는 아침 8시쯤 그쳐요'. 있으면 목록은 실내만(guideThemes)
  rainNote?: string;
  todayCalendarEvents: CalendarEvent[];
}) {
  const hasSchedule = activityGuideRows.length > 0;
  const hotReady = hotGroups.length > 0 && !!onAddHotPlace;
  const showHotPlaces = !hasSchedule && hotReady;
  // 놀 곳을 누르면 바로 일정이 아니라 정보 창부터(거기서 '일정 만들러 가기')
  const [openedPlace, setOpenedPlace] = useState<HotPlace | null>(null);
  // 테마 목록은 옆으로 넘기는 장(한 장 = 테마 하나). 칩을 누르면 그 장으로 넘김
  const [pageWidth, setPageWidth] = useState(0);
  const pager = useRef<ScrollViewInstance>(null);
  const chipRow = useRef<ScrollViewInstance>(null);
  const chipX = useRef<number[]>([]);
  // 옆으로 넘기는 칸은 가장 긴 장 높이로 늘어나서, 지금 장의 높이만큼만 보이게 함(짧은 테마 아래 빈 공간 없앰)
  const [pageHeights, setPageHeights] = useState<number[]>([]);
  // 고른 칩이 칩 줄 밖에 있으면 보이게 밀어 줌
  useEffect(() => { chipRow.current?.scrollTo({ animated: true, x: Math.max(0, (chipX.current[hotPage] ?? 0) - 16) }); }, [hotPage]);
  const goTo = (page: number) => {
    onChangeHotPage?.(page);
    pager.current?.scrollTo({ animated: true, x: page * pageWidth });
  };
  // '추천 가이드' 오른쪽 짧은 안내: '비는 아침 8시쯤 그쳐요' → '아침 8시 비 그침 · 실내 우선'
  const rainInfo = rainNote && `${rainNote.replace(/^(\S+?)[은는] (.+?)쯤 그쳐요$/, '$2 $1 그침').replace(/^(.+?) (\S+?)[이가] 계속 와요$/, '$1 $2')} · 실내 위주`;
  const rainHint = (
    <View accessibilityLabel={`${rainNote}. 실내 위주로 보여 드려요`} accessible style={styles.hotPlaceRainNote}>
      <WeatherIcon kind="rain" size={15} />
      <Text numberOfLines={1} style={[styles.hotPlaceRainNoteText, { color: accentTone }]}>{rainInfo}</Text>
    </View>
  );
  // 제목 오른쪽 끝. 비 안내가 같이 뜨는 날은 자리가 좁아 짧게
  const moreKind = hotGroups[hotPage]?.kind;
  const moreLink = moreKind && (
    <Pressable
      accessibilityLabel={`${moreKind} 네이버 지도에서 더 보기`}
      accessibilityRole="link"
      hitSlop={12}
      onPress={() => Linking.openURL(naverMoreUrl(moreKind, hotRegion)).catch(() => {})}
      style={({ pressed }) => [styles.hotNaverLink, pressed && styles.pressedFeedback]}
    >
      <Text style={[styles.hotNaverLinkText, { color: accentTone }]}>{rainNote ? '네이버' : '네이버에서 더 보기'}</Text>
      <DoodleIcon name="chevron-forward" size={13} />
    </Pressable>
  );
  const hotList = (
        <View onLayout={(event) => setPageWidth(event.nativeEvent.layout.width)}>
          {/* 테마 칩: 누르면 그 테마로(아래 목록을 옆으로 넘겨도 바뀜). 칩이 많아 칩 줄도 옆으로 밀어 봄 */}
          <ScrollView contentContainerStyle={styles.hotPlaceChipRow} horizontal ref={chipRow} showsHorizontalScrollIndicator={false}>
            {hotGroups.map((group, index) => {
              const selected = index === hotPage;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  hitSlop={4}
                  key={group.kind}
                  onLayout={(event) => { chipX.current[index] = event.nativeEvent.layout.x; }}
                  onPress={() => goTo(index)}
                  style={[styles.hotPlaceChip, selected && { borderColor: accentTone }]}
                >
                  <Text style={[styles.hotPlaceChipText, selected && { color: accentTone }]}>{`# ${group.kind}`}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          {pageWidth > 0 && (
            <ScrollView
              contentContainerStyle={{ alignItems: 'flex-start' }}
              horizontal
              onMomentumScrollEnd={(event) => {
                const page = Math.round(event.nativeEvent.contentOffset.x / pageWidth);
                if (page !== hotPage) onChangeHotPage?.(page);
              }}
              pagingEnabled
              key={hotKey}
              ref={pager}
              showsHorizontalScrollIndicator={false}
              style={pageHeights[hotPage] ? { height: pageHeights[hotPage] } : undefined}
            >
              {hotGroups.map((group, index) => {
                return (
                  <View accessibilityLabel={`테마 ${group.kind}`} key={group.kind} onLayout={(event) => { const height = event.nativeEvent.layout.height; setPageHeights((prev) => (prev[index] === height ? prev : Object.assign([...prev], { [index]: height }))); }} style={{ width: pageWidth }}>
                    <View style={styles.activityGuideList}>{group.places.map((place, index) => placeRow(place, index + 1))}</View>
                  </View>
                );
              })}
            </ScrollView>
          )}
          <View style={styles.hotThemeDots}>
            {hotGroups.map((group, index) => <View key={group.kind} style={[styles.hotThemeDot, index === hotPage && { backgroundColor: accentTone, width: 14 }]} />)}
          </View>
        </View>
  );
  function placeRow(place: HotPlace, rank: number) {
                    const infoLine = placeInfoLine(place.info);
                    return (
                      <Pressable
                        accessibilityLabel={`${rank}번 ${place.label}, ${place.category}. 누르면 자세히 봐요`}
                        accessibilityRole="button"
                        key={place.id}
                        onPress={() => setOpenedPlace(place)}
                        style={({ pressed }) => [styles.activityGuideRow, styles.hotPlaceRow, pressed && styles.pressedFeedback]}
                      >
                        {/* 장소 사진(서버가 사진 있는 곳만 줌) */}
                        <Image accessibilityIgnoresInvertColors source={{ uri: place.image }} style={styles.hotPlacePhoto} />
                        <View style={styles.activityGuideTextGroup}>
                          <Text numberOfLines={1} style={styles.activityGuideRowTitle}>
                            <Text style={[styles.hotPlaceRank, { color: accentTone }]}>{rank}  </Text>{place.label}
                          </Text>
                          <Text numberOfLines={1} style={styles.hotPlaceMeta}>
                            {[place.category, formatDistanceKm(place.distanceKm)].filter(Boolean).join(' · ')}
                          </Text>
                          {/* 관광공사 이용 정보 한 줄(운영 시간·휴무·입장료/대표 메뉴). 없으면 소개 글 */}
                          {infoLine && <Text numberOfLines={1} style={[styles.hotPlaceMeta, { color: accentTone }]}>{infoLine}</Text>}
                          {!infoLine && !!place.info?.overview && <Text numberOfLines={2} style={styles.hotPlaceReview}>{place.info.overview}</Text>}
                        </View>
                        <DoodleIcon name="chevron-forward" size={16} />
                      </Pressable>
                    );
  }
  return (
    <View style={hidden && styles.homeSectionHidden}>
      {/* 일정이 없을 때는 추천 가이드라는 것을 먼저 알립니다. 동네 핫플을 찾았으면 그걸, 못 찾았으면 오늘 날씨 안내를 보여 줌. */}
      {activityGuideRows.length === 0 && (
        <View style={styles.defaultGuideSourceRow}>
        <View accessibilityLabel={`추천 가이드. 오늘 등록된 일정이 없어서 ${showHotPlaces ? '많이 찾는 놀 곳을 추천해요. 누르면 자세히 봐요' : '오늘 날씨로 만든 가이드를 보여 드려요'}`} accessible style={styles.hotPlaceTitle}>
          <DoodleIcon name="compass-outline" size={17} />
          <Text style={styles.defaultGuideSourceTitle}>추천 가이드</Text>
          {showHotPlaces && rainNote ? rainHint : (!showHotPlaces && <Text numberOfLines={1} style={styles.defaultGuideSourceHint}>일정을 넣으면 맞춤 가이드로 바뀌어요</Text>)}
        </View>
        {showHotPlaces && moreLink}
        </View>
      )}
      {showHotPlaces && hotList}
      {!hasSchedule && hotLoading && <Text style={styles.hotThemeEmpty}>찾는 중…</Text>}
      {!showHotPlaces && !hotLoading && defaultActivityGuides.length > 0 && (
        <View style={styles.activityGuideList}>
          {defaultActivityGuides.map((guide) => (
            <View
              accessibilityLabel={`추천 가이드, ${guide.title}. ${guide.detail}`}
              key={guide.key}
              style={styles.activityGuideRow}
            >
              <View style={styles.activityGuideIconBox}>
                <AppActionIcon name={guide.icon} size={30} />
              </View>
              <View style={styles.activityGuideTextGroup}>
                <Text numberOfLines={1} style={styles.activityGuideRowTitle}>{guide.title}</Text>
                <Text numberOfLines={3} style={styles.activityGuideRowDesc}>{guide.detail}</Text>
              </View>
            </View>
          ))}
        </View>
      )}
      {activityGuideRows.length > 0 && <View style={styles.activityGuideList}>
        {activityGuideRows.map((item) => {
          const completed = item.isCompleted;
          return (
            <View key={item.id} style={styles.activityGuideItemGroup}>
              <View
                accessibilityLabel={`${item.title}${completed ? ', 완료한 일정' : ''}`}
                style={[styles.activityGuideRow, completed && styles.activityGuideRowCompleted]}
              >
                <View
                  accessibilityLabel={item.forecastLabel || undefined}
                  style={styles.activityGuideIconBox}
                >
                  <WeatherIcon kind={ACTIVITY_WEATHER_ICONS[item.weatherKind].kind} size={29} style={completed ? { opacity: 0.45 } : undefined} />
                </View>
                <View style={styles.activityGuideTextGroup}>
                  <View style={styles.activityGuideTitleRow}>
                    <Text numberOfLines={1} style={[styles.activityGuideRowTitle, completed && styles.activityGuideRowTitleCompleted]}>{item.title}</Text>
                    {completed ? (
                      <View style={styles.activityGuideCompletedBadge}>
                        <DoodleIcon color="#63748A" name="checkmark" size={11} />
                        <Text style={styles.activityGuideCompletedBadgeText}>완료</Text>
                      </View>
                    ) : (
                      <View style={[styles.activityGuideRiskBadge, { backgroundColor: item.riskSoftTone, borderColor: item.riskBorderTone }]}>
                        <View style={[styles.activityGuideRiskDot, { backgroundColor: item.riskTone }]} />
                        <Text style={[styles.activityGuideRiskBadgeText, { color: item.riskTone }]}>{item.riskLabel}</Text>
                      </View>
                    )}
                  </View>
                  <View style={styles.activityGuideMetaRow}>
                    <Text style={[styles.activityGuideTimeText, completed && styles.activityGuideMetaCompleted]}>{item.timeLabel}</Text>
                    {!!item.locationLabel && <><View style={styles.activityGuideMetaDivider} /><Text numberOfLines={1} style={[styles.activityGuideRowLocation, completed && styles.activityGuideMetaCompleted]}>{item.locationLabel}</Text></>}
                  </View>
                  {!completed && !!item.forecastLabel && (
                    <Text
                      numberOfLines={1}
                      style={[styles.activityGuideForecast, { color: activityForecastColor(item.weatherKind) }]}
                    >
                      {item.forecastLabel}
                    </Text>
                  )}
                  {/* 옮길 시간이 있으면 안내와 '옮기기'를 한 줄에(시간은 확인 창에서) */}
                  <View style={styles.activityGuideAdviceRow}>
                  <Text numberOfLines={3} style={[styles.activityGuideRowDesc, styles.activityGuideAdviceText, completed && styles.activityGuideMetaCompleted]}>
                    {completed ? '완료한 일정이에요.' : item.moveSuggestion && onMoveCalendarEvent && item.advice === rainFreeSuggestionText(item.moveSuggestion) ? rainFreeSuggestionText(item.moveSuggestion, false) : item.advice}
                  </Text>
                  {!completed && !!item.moveSuggestion && !!onMoveCalendarEvent && (
                    <Pressable
                      accessibilityLabel={`${item.title} 일정을 ${suggestionRangeText(item.moveSuggestion)}로 옮기기`}
                      accessibilityRole="button"
                      hitSlop={6}
                      onPress={() => {
                        const calendarEvent = todayCalendarEvents.find((event) => event.id === item.id);
                        if (calendarEvent && item.moveSuggestion) confirmCalendarEventMove(calendarEvent, item.moveSuggestion, onMoveCalendarEvent);
                      }}
                      style={({ pressed }) => [styles.activityGuideMoveButton, pressed && styles.pressedFeedback]}
                    >
                      <DoodleIcon name="time-outline" size={16} />
                      <Text style={[styles.activityGuideMoveText, { color: accentTone }]}>옮기기</Text>
                    </Pressable>
                  )}
                  </View>
                </View>
                <Pressable
                  accessibilityLabel={`${item.title} 일정 삭제`}
                  hitSlop={8}
                  onPress={(pressEvent) => {
                    pressEvent.stopPropagation();
                    const calendarEvent = todayCalendarEvents.find((event) => event.id === item.id);
                    if (!calendarEvent) return;
                    confirmCalendarEventRemoval(calendarEvent, {
                      removeFollowing: () => onDeleteFollowingCalendarEvents?.(calendarEvent),
                      removeOne: () => onDeleteCalendarEvent?.(item.id),
                    });
                  }}
                  style={({ pressed }) => [styles.activityGuideDeleteButton, pressed && styles.pressedFeedback]}
                >
                  <AppActionIcon name="delete" size={22} />
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>}
      {/* 일정이 있는 날: 접힌 '추천 가이드' 한 줄, 누르면 칩·장소 목록이 펼쳐짐 */}
      {hasSchedule && !!onAddHotPlace && !!onToggleHot && (
        <>
          <View style={[styles.defaultGuideSourceRow, styles.hotPlaceToggle]}>
          <Pressable
            accessibilityLabel={`추천 가이드, 많이 찾는 놀 곳. 누르면 ${hotExpanded ? '접어요' : '펼쳐요'}`}
            accessibilityRole="button"
            accessibilityState={{ expanded: !!hotExpanded }}
            onPress={onToggleHot}
            style={({ pressed }) => [styles.hotPlaceTitle, pressed && styles.pressedFeedback]}
          >
            <DoodleIcon name="compass-outline" size={17} />
            <Text style={styles.defaultGuideSourceTitle}>추천 가이드</Text>
            {hotExpanded && rainNote ? rainHint : (!hotExpanded && <Text numberOfLines={1} style={styles.defaultGuideSourceHint}>놀 곳 보기</Text>)}
          </Pressable>
          {hotExpanded && hotReady && moreLink}
          {/* 화살표도 눌러 접고 폄(화면 읽기는 앞의 제목 버튼이 맡음) */}
          <Pressable accessibilityElementsHidden hitSlop={12} importantForAccessibility="no-hide-descendants" onPress={onToggleHot}>
            <DoodleIcon name={hotExpanded ? 'chevron-up' : 'chevron-down'} size={16} />
          </Pressable>
          </View>
          {hotExpanded && hotLoading && <Text style={styles.hotThemeEmpty}>찾는 중…</Text>}
          {hotExpanded && hotReady && hotList}
        </>
      )}
      {/* 일정이 있든 없든 목록 아래에 같은 '일정 추가' 버튼을 둡니다(다른 '+ 일정 추가'처럼 오늘 입력 창을 바로 엶). */}
      <Pressable
        accessibilityLabel={onAddToday ? `오늘 ${COPY.addEvent}` : `${COPY.addEvent}, 캘린더로 이동`}
        onPress={onAddToday ?? onOpenCalendar}
        style={({ pressed }) => [styles.activityGuideAddScheduleButton, pressed && styles.pressedFeedback]}
      >
        <View style={styles.activityGuideAddScheduleIcon}>
          <AppActionIcon name="schedule" size={27} />
        </View>
        {/* 아이콘 바로 옆에 글자(왼쪽 정렬) */}
        <Text style={[styles.activityGuideAddScheduleText, { color: accentTone }]}>{COPY.addEvent}</Text>
      </Pressable>
      <PlaceDetail
        onAdd={() => {
          if (openedPlace) onAddHotPlace?.(openedPlace);
          setOpenedPlace(null);
        }}
        onClose={() => setOpenedPlace(null)}
        place={openedPlace}
      />
    </View>
  );
}
