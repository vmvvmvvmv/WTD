import { useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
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
import type { NaverPlace } from '../../features/places/naverPlaces';
import type { HotPlace, HotPlaceGroup } from './useHotPlaces';
import { formatDistanceKm } from '../../features/region/regionPlaceSearch';
import { PlaceDetail } from './PlaceDetail';

// 홈 '활동 가이드' 탭: 오늘 일정마다 날씨 판단을 보여 주고, 일정이 없으면 추천 가이드(동네 핫플, 못 찾으면 오늘 날씨 안내)를 보여 줍니다.
export function HomeActivityGuideList({
  activityGuideRows,
  defaultActivityGuides,
  hidden,
  hotGroups = [],
  hotExpanded,
  hotKind,
  onAddHotPlace,
  onChangeHotKind,
  onToggleHot,
  onDeleteCalendarEvent,
  onDeleteFollowingCalendarEvents,
  onMoveCalendarEvent,
  onAddToday,
  onOpenCalendar,
  todayCalendarEvents,
}: {
  activityGuideRows: ReturnType<typeof buildHomeActivityGuideItems>;
  defaultActivityGuides: ReturnType<typeof buildDefaultActivityGuides>;
  hidden: boolean;
  // 오늘의 종류(칩)마다 리뷰 많은 순 장소
  hotGroups?: HotPlaceGroup[];
  hotKind?: string;
  onChangeHotKind?: (kind: string) => void;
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
  todayCalendarEvents: CalendarEvent[];
}) {
  const hasSchedule = activityGuideRows.length > 0;
  const hotReady = hotGroups.length > 0 && !!onAddHotPlace;
  const showHotPlaces = !hasSchedule && hotReady;
  const openGroup = hotGroups.find((group) => group.kind === hotKind) ?? hotGroups[0];
  // 한 묶음 3곳, 옆으로 넘김. 몇 번째 묶음인지는 목록 아래 점으로 보여 줌.
  const [listWidth, setListWidth] = useState(0);
  const [page, setPage] = useState(0);
  // 놀 곳을 누르면 바로 일정이 아니라 정보 창부터(거기서 '일정 만들러 가기')
  const [openedPlace, setOpenedPlace] = useState<HotPlace | null>(null);
  const pages = chunk(openGroup?.places ?? [], 3);
  const hotList = (
        <View onLayout={(event) => setListWidth(event.nativeEvent.layout.width)}>
          {/* 오늘의 종류 칩: 누르면 그 종류의 리뷰 많은 순으로 */}
          <View style={styles.hotPlaceChipRow}>
            {hotGroups.map((group) => {
              const selected = group === openGroup;
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  hitSlop={4}
                  key={group.kind}
                  onPress={() => { setPage(0); onChangeHotKind?.(group.kind); }}
                  style={[styles.hotPlaceChip, selected && { borderColor: accentTone }]}
                >
                  <Text style={[styles.hotPlaceChipText, selected && { color: accentTone }]}>{group.kind}</Text>
                </Pressable>
              );
            })}
          </View>
          {listWidth > 0 && (
            <ScrollView
              horizontal
              key={openGroup?.kind}
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={(event) => setPage(Math.round(event.nativeEvent.contentOffset.x / listWidth))}
              pagingEnabled
            >
              {pages.map((pagePlaces, pageIndex) => (
                <View key={pageIndex} style={[styles.activityGuideList, { width: listWidth }]}>
                  {pagePlaces.map((place, index) => {
                    const rank = pageIndex * 3 + index + 1;
                    return (
                      <Pressable
                        accessibilityLabel={`${rank}위 ${place.label}, ${placeKind(place)}. 누르면 자세히 봐요`}
                        accessibilityRole="button"
                        key={`${place.label}|${place.lat}`}
                        onPress={() => setOpenedPlace(place)}
                        style={({ pressed }) => [styles.activityGuideRow, styles.hotPlaceRow, pressed && styles.pressedFeedback]}
                      >
                        {/* 장소 사진(없으면 어떤 곳에나 맞는 손그림 위치 핀, 사진 칸 크기 그대로) */}
                        {place.image
                          ? <Image accessibilityIgnoresInvertColors source={{ uri: place.image }} style={styles.hotPlacePhoto} />
                          : <View style={styles.hotPlaceIconBox}><DoodleIcon name="location-sharp" size={40} /></View>}
                        <View style={styles.activityGuideTextGroup}>
                          <Text numberOfLines={1} style={styles.activityGuideRowTitle}>
                            <Text style={[styles.hotPlaceRank, { color: accentTone }]}>{rank}  </Text>{place.label}
                          </Text>
                          <Text numberOfLines={1} style={styles.hotPlaceMeta}>
                            {[placeKind(place), place.distanceKm !== undefined ? formatDistanceKm(place.distanceKm) : ''].filter(Boolean).join(' · ')}
                          </Text>
                          {/* 블로그 글 요약 한 줄(실제 방문 후기라는 보장은 없음) */}
                          {!!place.review && <Text numberOfLines={2} style={styles.hotPlaceReview}>“{place.review.replace(/\s*[.…]+$/, '')}”</Text>}
                        </View>
                        <DoodleIcon name="chevron-forward" size={16} />
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </ScrollView>
          )}
          {/* 묶음 점: 지금 묶음만 강조색 */}
          {pages.length > 1 && (
            <View accessibilityLabel={`${pages.length}묶음 중 ${page + 1}번째`} style={styles.hotPlaceDots}>
              {pages.map((_, index) => <View key={index} style={[styles.hotPlaceDot, index === page && { backgroundColor: accentTone }]} />)}
            </View>
          )}
        </View>
  );
  return (
    <View style={hidden && styles.homeSectionHidden}>
      {/* 일정이 없을 때는 추천 가이드라는 것을 먼저 알립니다. 동네 핫플을 찾았으면 그걸, 못 찾았으면 오늘 날씨 안내를 보여 줌. */}
      {activityGuideRows.length === 0 && (
        <View accessibilityLabel={`추천 가이드. 오늘 등록된 일정이 없어서 ${showHotPlaces ? '요즘 인기 있는 놀 곳을 추천해요. 누르면 일정에 넣어요' : '오늘 날씨로 만든 가이드를 보여 드려요'}`} accessible style={styles.defaultGuideSourceRow}>
          <DoodleIcon name="compass-outline" size={17} />
          <Text style={styles.defaultGuideSourceTitle}>추천 가이드</Text>
          <Text numberOfLines={1} style={styles.defaultGuideSourceHint}>{showHotPlaces ? '리뷰 많은 순' : '일정을 넣으면 맞춤 가이드로 바뀌어요'}</Text>
        </View>
      )}
      {showHotPlaces && hotList}
      {!showHotPlaces && defaultActivityGuides.length > 0 && (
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
          <Pressable
            accessibilityLabel={`추천 가이드, 리뷰 많은 놀 곳. 누르면 ${hotExpanded ? '접어요' : '펼쳐요'}`}
            accessibilityRole="button"
            accessibilityState={{ expanded: !!hotExpanded }}
            onPress={onToggleHot}
            style={({ pressed }) => [styles.defaultGuideSourceRow, styles.hotPlaceToggle, pressed && styles.pressedFeedback]}
          >
            <DoodleIcon name="compass-outline" size={17} />
            <Text style={styles.defaultGuideSourceTitle}>추천 가이드</Text>
            <Text numberOfLines={1} style={styles.defaultGuideSourceHint}>{hotExpanded ? '리뷰 많은 순' : '리뷰 많은 놀 곳 보기'}</Text>
            <DoodleIcon name={hotExpanded ? 'chevron-up' : 'chevron-down'} size={16} />
          </Pressable>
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
        <Text style={[styles.activityGuideAddScheduleText, { color: accentTone }]}>{COPY.addEvent}</Text>
        {/* 화살표도 아이콘과 같은 폭 칸에 넣어 글자가 줄 가운데에 오게 */}
        <View style={[styles.activityGuideAddScheduleIcon, { alignItems: 'flex-end' }]}>
          <DoodleIcon name="chevron-forward" size={16} />
        </View>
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

// 네이버 업종 '음식점>카페,디저트'의 마지막 칸만
const placeKind = (place: NaverPlace) => place.category?.split('>').pop()?.trim() ?? '';
const chunk = <T,>(items: T[], size: number) => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, i * size + size));
