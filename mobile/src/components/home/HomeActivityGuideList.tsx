import { useRef, useState } from 'react';
import { FlatList, Image, Pressable, Text, useWindowDimensions, View } from 'react-native';

import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import { semanticColors } from '../../theme/semanticColors';
import type { CalendarEvent } from '../../types/calendar';
import { eventWeatherIcon } from '../../features/dashboard/activityWeatherIcons';
import { type BestOutingWindow, dustGradeLabel, type OutingHour } from '../../features/dashboard/bestOutingWindow';
import { capsuleHeight, eventHours, worstDust } from '../../features/dashboard/dayCapsules';
import type { buildDefaultActivityGuides } from '../../features/dashboard/defaultActivityGuides';
import type { buildHomeActivityGuideItems } from '../../features/dashboard/homeActivityGuidePresenter';
import { type HotPlace, type HotTheme, naverMoreUrl, placeInfoLine, placeOpenText } from '../../features/dashboard/hotPlaces';
import { formatDistanceKm } from '../../features/region/regionPlaceSearch';
import { confirmCalendarEventMove, suggestionRangeText } from '../calendar/confirmCalendarEventMove';
import { rainFreeSuggestionText } from '../calendar/calendarRiskEvaluator';
import { eventTone } from '../calendar/calendarUtils';
import { AppActionIcon } from '../shared/AppActionIcon';
import { askConfirm } from '../shared/ConfirmSheet';
import { DoodleIcon } from '../shared/DoodleIcon';
import { WeatherIcon } from '../shared/WeatherIcon';
import { COPY } from '../../constants/copy';
import { DayFrame } from './DayFrame';
import { PlaceDetail } from './PlaceDetail';

const showSource = () => askConfirm('방문해볼만한 곳', '한국관광공사 관광정보와 방문 데이터 기준이에요.\n운영 시간은 현지 사정에 따라 다를 수 있어요.', [{ style: 'cancel', text: '확인' }]);

// 끝난 일정의 캡슐. 남은 일정은 캘린더와 같은 종류 색(날씨는 안의 그림이 말해 줌)
const DONE_COLOR = '#E9EBEF';

// 홈 '일정 가이드' 탭: 나쁜 날씨 한 줄(있을 때만) → 기상·수면과 그 사이 일정마다 캡슐 하나(누르면 캘린더의 오늘 창에서 고치기·지우기), 일정이 없으면 점선 캡슐 '일정 추가' → 추천 일정.
// 산책하기 좋은 시간도 추천 장소도 일정도 없으면 오늘 날씨 안내.

export function HomeActivityGuideList({
  activityGuideRows,
  badTime,
  bestOutingWindow,
  dayHours,
  defaultActivityGuides,
  hidden,
  hotGroups = [],
  hotLoading,
  hotRegion,
  onAddHotPlace,
  onMoreHotPlaces,
  onMoveCalendarEvent,
  onAddToday,
  onOpenCalendar,
  onOpenPlaces,
  placesStart = 0,
  placeTime,
  rainNote,
  suggestWalk,
  todayCalendarEvents,
  todayDateLabel,
  tomorrow,
  whoDust,
}: {
  activityGuideRows: ReturnType<typeof buildHomeActivityGuideItems>;
  // 오늘 시간별 날씨
  dayHours: OutingHour[];
  // '19시부터 비'
  badTime?: string;
  bestOutingWindow: BestOutingWindow | null;
  defaultActivityGuides: ReturnType<typeof buildDefaultActivityGuides>;
  hidden: boolean;
  // 한 칸에 한 곳. 테마를 돌아가며 이어짐
  hotGroups?: HotTheme[];
  // 장소 목록이나 운영 시간을 받는 중
  hotLoading?: boolean;
  // '네이버에서 더 보기' 검색에 넣을 지역
  hotRegion?: { city?: string; name?: string; region?: string };
  onAddHotPlace?: (place: HotPlace) => void;
  // 장소를 끝까지 넘겼을 때
  onMoreHotPlaces?: () => void;
  onMoveCalendarEvent?: (event: CalendarEvent) => void;
  // 캘린더의 오늘 창을 엶(없으면 캘린더로 이동)
  onAddToday?: () => void;
  onOpenCalendar?: () => void;
  // '더 보기'(일정 추천). x는 넘기던 가로 자리, placesStart는 돌아왔을 때 이어 보여 줄 자리
  onOpenPlaces: (x: number) => void;
  placesStart?: number;
  // 추천 장소에 갈 시각 '14:00'
  placeTime: string;
  // 지금 비가 오면 '비는 아침 8시쯤 그쳐요'. 있으면 추천은 실내만(guideThemes)
  rainNote?: string;
  // 아직 넣은 일정이 하나도 없으면 산책하기 좋은 시간을 하루 틀에 보여 줌
  suggestWalk?: boolean;
  todayCalendarEvents: CalendarEvent[];
  todayDateLabel: string;
  // 자정을 넘긴 수면 시각의 날씨
  tomorrow: { date: string; hours: OutingHour[] };
  whoDust?: boolean;
}) {
  // 놀 곳을 누르면 바로 일정이 아니라 정보 창부터(거기서 '일정 만들러 가기')
  const [opened, setOpened] = useState<{ place: HotPlace; theme: string } | null>(null);
  // 오늘 일정에 이미 넣은 곳은 다시 권하지 않음
  const groups = onAddHotPlace ? hotGroups.filter((group) => !todayCalendarEvents.some((event) => event.title === group.places[0].label)) : [];
  const { width: windowWidth } = useWindowDimensions();
  const placeListRef = useRef<FlatList<HotTheme>>(null);
  const placeX = useRef(placesStart);
  // 장소가 차례로 다시 채워지므로 넘기던 자리만큼 길어질 때까지 따라감
  const returnX = useRef(placesStart);
  const hasEvents = activityGuideRows.length > 0;
  // 시간 순서. 어제부터 이어지는 일정은 0시부터라 맨 앞
  const mine = todayCalendarEvents
    .flatMap((event) => {
      const item = activityGuideRows.find((row) => row.id === event.id);
      return item ? [{ event, hours: eventHours(event, todayDateLabel), item }] : [];
    })
    .sort((a, b) => a.hours.start - b.hours.start || a.hours.end - b.hours.end);
  const headNote = [badTime, rainNote].filter(Boolean).join(' · ');

  // 장소가 하나도 없는 날에도 일정 추천으로 갈 길은 남긴다.
  const moreCell = (
    <Pressable
      accessibilityLabel="더 보기, 관광지·맛집·행사"
      accessibilityRole="button"
      onPress={() => onOpenPlaces(placeX.current)}
      style={({ pressed }) => [styles.dayFlowPlace, styles.dayFlowMore, pressed && styles.pressedFeedback]}
    >
      <View style={styles.dayFlowMoreRoom}>
        <View style={styles.dayFlowMoreCircle}><DoodleIcon name="add" noSpark size={30} /></View>
      </View>
      <Text style={styles.dayFlowPlaceTitle}>더 보기</Text>
      <Text style={[styles.dayFlowMeta, { textAlign: 'center' }]}>관광지 · 맛집 · 행사</Text>
    </Pressable>
  );
  const places = groups.length > 0 ? (
    <FlatList
      ListFooterComponent={moreCell}
      contentContainerStyle={styles.dayFlowPlaceStripContent}
      data={groups}
      horizontal
      // 많아야 12곳(useHotPlaces). 한 번에 다 그려야 더 보기에서 돌아올 때 넘기던 자리까지 감
      initialNumToRender={12}
      // 지역이 바뀌면 처음부터
      key={groups[0].places[0].id}
      keyExtractor={(group) => group.places[0].id}
      onContentSizeChange={(contentWidth) => {
        if (returnX.current <= 0) return;
        placeListRef.current?.scrollToOffset({ animated: false, offset: returnX.current });
        if (contentWidth >= returnX.current + windowWidth) returnX.current = 0;
      }}
      onEndReached={onMoreHotPlaces}
      onEndReachedThreshold={1}
      onScroll={({ nativeEvent }) => { placeX.current = nativeEvent.contentOffset.x; }}
      onScrollBeginDrag={() => { returnX.current = 0; }}
      ref={placeListRef}
      renderItem={({ item: { kind, places: [place] } }) => {
        const openText = placeOpenText(place.info, placeTime);
        return (
          <View style={styles.dayFlowPlace}>
            <Pressable
              accessibilityLabel={[place.label, kind, formatDistanceKm(place.distanceKm), placeInfoLine(place.info)].filter(Boolean).join(', ')}
              accessibilityHint="자세히 봐요"
              accessibilityRole="button"
              onPress={() => setOpened({ place, theme: kind })}
              style={({ pressed }) => pressed && styles.pressedFeedback}
            >
              {/* 장소 사진(서버가 사진 있는 곳만 줌) */}
              <Image accessibilityIgnoresInvertColors source={{ uri: place.image }} style={styles.dayFlowPlacePhoto} />
              <Text numberOfLines={1} style={styles.dayFlowPlaceTitle}>{place.label}</Text>
              <Text numberOfLines={1} style={styles.dayFlowMeta}>{[kind, formatDistanceKm(place.distanceKm)].filter(Boolean).join(' · ')}</Text>
            </Pressable>
            <View style={styles.dayFlowPlaceFoot}>
              {/* 이용 정보는 몇 시까지 여는지만. 나머지는 정보 창에서 */}
              <Text numberOfLines={1} style={styles.dayFlowPlaceOpen}>{openText}</Text>
              <Pressable
                accessibilityLabel={`${place.label} 일정에 넣기`}
                accessibilityRole="button"
                hitSlop={{ bottom: 14, left: 14, right: 7, top: 8 }}
                onPress={() => onAddHotPlace?.(place)}
                style={({ pressed }) => pressed && styles.pressedFeedback}
              >
                <Text style={[styles.dayFlowPlaceAdd, { color: accentTone }]}>넣기</Text>
              </Pressable>
            </View>
          </View>
        );
      }}
      showsHorizontalScrollIndicator={false}
      style={styles.dayFlowPlaceStrip}
    />
  ) : (
    <>
      {hotLoading && <Text style={styles.dayFlowMeta}>찾는 중…</Text>}
      <View style={{ alignItems: 'flex-start', marginTop: 12 }}>{moreCell}</View>
    </>
  );

  const eventRow = ({ event, hours, item }: (typeof mine)[number]) => {
    const completed = item.isCompleted;
    const canMove = !completed && !!item.moveSuggestion && !!onMoveCalendarEvent;
    const askMove = () => {
      if (item.moveSuggestion && onMoveCalendarEvent) confirmCalendarEventMove(event, item.moveSuggestion, onMoveCalendarEvent);
    };
    const temperature = item.temperature === undefined ? '' : `${Math.round(item.temperature)}°`;
    // 기온은 오른쪽에 따로 있고, 예보가 없으면 아래 안내가 말해 줌
    const forecast = completed || item.weatherKind === 'unknown' ? '' : item.forecastLabel.replace(`${item.timeLabel} `, '').replace('일정 중 ', '').replace(` · ${temperature}`, '');
    // 시간별 자료는 홈 지역 것이라 다른 곳 일정에는 미세먼지를 적지 않음
    const dust = completed || item.locationLabel ? undefined : dustGradeLabel(worstDust(dayHours, hours), whoDust);
    const weather = [forecast, dust && `미세먼지 ${dust}`].filter(Boolean).join(' · ');
    const calm = item.riskTone === semanticColors.outing.fit.tone;
    const advice = completed || calm ? '' : canMove && item.moveSuggestion && item.advice === rainFreeSuggestionText(item.moveSuggestion) ? rainFreeSuggestionText(item.moveSuggestion, false) : item.advice;
    const meta = [weather, item.locationLabel].filter(Boolean).join(' · ');
    const icon = eventWeatherIcon(item.weatherKind, event, todayDateLabel);
    const color = completed ? DONE_COLOR : eventTone(event);
    // 줄 안의 '옮기기'는 화면 읽기에서 따로 안 잡혀 동작으로도 둠
    return (
      <Pressable
        accessibilityActions={canMove ? [{ label: '옮기기', name: 'move' }] : undefined}
        accessibilityHint="캘린더에서 고치거나 지워요"
        accessibilityLabel={[item.title, completed ? '완료한 일정' : item.riskLabel, item.timeLabel, meta, !completed && temperature, advice].filter(Boolean).join(', ')}
        accessibilityRole="button"
        onAccessibilityAction={({ nativeEvent }) => { if (nativeEvent.actionName === 'move') askMove(); }}
        onPress={onAddToday ?? onOpenCalendar}
        style={({ pressed }) => [styles.dayCapsuleRow, pressed && styles.pressedFeedback]}
      >
        <View style={[styles.dayCapsule, { backgroundColor: color, minHeight: capsuleHeight(hours) }]}>
          <WeatherIcon kind={icon} size={30} style={completed && styles.dayCapsuleDone} />
        </View>
        <View style={styles.dayCapsuleBody}>
          <Text style={[styles.dayCapsuleTime, !completed && styles.dayCapsuleTimeMine, !completed && { color: accentTone }]}>{item.timeLabel}</Text>
          {/* 글자 장식 취소선은 안드로이드에서 머리카락처럼 가늘어 선을 따로 그음(그래서 한 줄) */}
          {completed ? (
            <View style={styles.dayCapsuleTitleDone}>
              <Text numberOfLines={1} style={[styles.dayCapsuleTitle, styles.dayCapsuleTextQuiet]}>{item.title}</Text>
              <View style={styles.dayCapsuleStrike} />
            </View>
          ) : <Text numberOfLines={2} style={[styles.dayCapsuleTitle, styles.dayCapsuleTitleMine]}>{item.title}</Text>}
          {!!meta && <Text numberOfLines={2} style={styles.dayCapsuleMeta}>{meta}</Text>}
          {/* 옮길 시간이 있으면 안내 바로 뒤에 '옮기기'(시간은 확인 창에서). 안 들어가면 다음 줄로 */}
          {!!advice && (
            <View style={styles.activityGuideAdviceRow}>
              <Text numberOfLines={3} style={styles.activityGuideAdviceText}>{advice}</Text>
              {canMove && item.moveSuggestion && (
                <Pressable
                  accessibilityLabel={`${item.title} 일정을 ${suggestionRangeText(item.moveSuggestion)}로 옮기기`}
                  accessibilityRole="button"
                  hitSlop={{ bottom: 14, left: 4, right: 14, top: 12 }}
                  onPress={askMove}
                  style={({ pressed }) => pressed && styles.pressedFeedback}
                >
                  <Text style={[styles.activityGuideAdviceText, styles.activityGuideMoveText, { color: accentTone }]}>옮기기</Text>
                </Pressable>
              )}
            </View>
          )}
        </View>
        {!completed && !!temperature && <View style={styles.dayCapsuleSide}><Text style={styles.dayCapsuleTemp}>{temperature}</Text></View>}
      </Pressable>
    );
  };

  return (
    <View style={[styles.dayFlow, hidden && styles.homeSectionHidden]}>
      {!!headNote && <Text style={styles.dayGuideNote}>{headNote}</Text>}
      <DayFrame events={mine.map((row) => ({ ...row.hours, id: row.event.id, node: eventRow(row) }))} onAdd={onAddToday ?? onOpenCalendar} walk={suggestWalk ? bestOutingWindow : null} today={{ date: todayDateLabel, hours: dayHours }} tomorrow={tomorrow} whoDust={whoDust} />
      {!hasEvents && groups.length === 0 && !hotLoading && !bestOutingWindow && defaultActivityGuides.map((guide) => (
        <View accessibilityLabel={`${guide.title}. ${guide.detail}`} accessible key={guide.key} style={styles.dayGuideDefault}>
          <View style={styles.dayFlowTitleRow}>
            <AppActionIcon name={guide.icon} size={26} />
            <Text numberOfLines={1} style={styles.dayFlowTitle}>{guide.title}</Text>
          </View>
          <Text numberOfLines={3} style={styles.dayFlowMeta}>{guide.detail}</Text>
        </View>
      ))}
      {hasEvents && (
        <Pressable
          accessibilityLabel={`오늘 ${COPY.addEvent}`}
          accessibilityRole="button"
          hitSlop={{ bottom: 14, left: 10, right: 20, top: 12 }}
          onPress={onAddToday ?? onOpenCalendar}
          style={({ pressed }) => [styles.dayCapsuleAdd, pressed && styles.pressedFeedback]}
        >
          <Text style={[styles.dayFlowAction, { color: accentTone }]}>{COPY.addEvent}</Text>
        </Pressable>
      )}
      <View style={styles.dayFlowPlaces}>
        <View style={styles.dayFlowTitleRow}>
          <Text style={styles.dayFlowTitle}>{rainNote || (groups.length > 0 && groups.every((group) => group.places[0].indoor)) ? '방문해볼만한 실내 장소' : '방문해볼만한 곳'}</Text>
          {/* 고른 기준은 눌렀을 때만 */}
          <Pressable accessibilityLabel="방문해볼만한 곳을 고른 기준 보기" accessibilityRole="button" hitSlop={14} onPress={showSource} style={({ pressed }) => pressed && styles.pressedFeedback}>
            <DoodleIcon name="information-circle" noSpark size={15} />
          </Pressable>
        </View>
        {places}
      </View>
      <PlaceDetail
        more={opened && { label: `네이버에서 ${opened.theme} 더 보기`, url: naverMoreUrl(opened.theme, hotRegion) }}
        onAdd={() => {
          if (opened) onAddHotPlace?.(opened.place);
          setOpened(null);
        }}
        onClose={() => setOpened(null)}
        place={opened?.place ?? null}
      />
    </View>
  );
}
