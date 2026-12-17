import { Ionicons } from '@expo/vector-icons';
import { DoodleIcon } from '../shared/DoodleIcon';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Share, Text, TextInput, useWindowDimensions, View } from 'react-native';
import Reanimated, {
  cancelAnimation,
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { ACTIVITY_WEATHER_ICONS, activityForecastColor } from '../../features/dashboard/activityWeatherIcons';
import { activityForecastLabel, activityWeatherKind } from '../../features/dashboard/homeActivityGuidePresenter';
import { useHolidayNames } from '../../features/calendar/useHolidayNames';
import { styles } from '../../styles/appStyles';
import { bauhausColors, textColors } from '../../theme/bauhaus';
import { AppActionIcon } from '../shared/AppActionIcon';
import { WeatherIcon, weatherIconKind } from '../shared/WeatherIcon';
import type { CalendarEvent } from '../../types/calendar';
import type { OutfitFigure, OutfitSensitivity } from '../../types/outfit';
import { OutfitCardContainer, type OutfitFallbackLocation } from '../outfit/OutfitCard';
import { daysUntil, eventDateLabel, eventRangeLength, formatDateDisplay, formatSelectedDateTitle } from './calendarUtils';
import { isPastEvent, type CalendarRiskResult, type RainFreeSuggestion } from './calendarRiskEvaluator';
import type { CalendarWeatherRiskIndicator } from './calendarWeatherRisk';
import { suggestionRangeText } from './confirmCalendarEventMove';
import { useCalendarDaySheetDrag } from './useCalendarDaySheetDrag';
import { accentTone } from '../../theme/appTheme';
import { COPY } from '../../constants/copy';

const TEXT = {
  day: '일',
  emptyTitle: '이 날은 일정이 없어요',
  indoor: '실내',
  move: '이동',
  outdoor: '실외',
};

type Props = {
  onAddEvent?: () => void;
  events: CalendarEvent[];
  isExpanded?: boolean;
  onDismiss: () => void;
  onEditEvent?: (event: CalendarEvent) => void;
  // 비를 피하는 시간 제안이 있으면 그 시간으로 옮기는 버튼을 보여 줍니다.
  onMoveEvent?: (event: CalendarEvent, suggestion: RainFreeSuggestion) => void;
  onExpandStateChange?: (expanded: boolean) => void;
  // 좌우로 밀어 다른 날로
  onSwipeDate?: (direction: -1 | 1) => void;
  onRemoveEvent: (event: CalendarEvent) => void;
  // 맨 아래 한 줄로 빠른 추가('오후 3시 등산'). 실패 문구를 돌려주면 줄 아래에 보입니다.
  onQuickAdd?: (text: string) => Promise<string | undefined>;
  outfitEnabled: boolean;
  outfitFallbackLocation?: OutfitFallbackLocation;
  outfitFigure: OutfitFigure;
  outfitSensitivity: OutfitSensitivity;
  pm10?: number;
  riskByEvent?: Record<string, CalendarRiskResult>;
  selectedDate: string;
  style?: any;
  temperature?: number;
  todayDateLabel: string;
  weatherRisks?: CalendarWeatherRiskIndicator[];
  weatherLabel?: string;
};

function activityLabel(event: CalendarEvent) {
  if (event.activityType === 'indoor') return TEXT.indoor;
  if (event.activityType === 'transit') return TEXT.move;
  return TEXT.outdoor;
}

function impactLabel(event: CalendarEvent) {
  if (event.sensitive && event.activityType === 'outdoor') return COPY.riskLabel.adjust;
  return COPY.riskLabel.good;
}

function isLocationResolved(event: CalendarEvent) {
  return typeof event.locationLat === 'number' && typeof event.locationLng === 'number';
}

// 검색으로 고른 가게·건물은 그 이름을, 지도·측정소로 고른 곳은 동네 이름을. 빈 문자열이면 다음 값으로 넘어갑니다.
function eventLocationName(event: CalendarEvent) {
  if (!event.location) return '';
  if (!isLocationResolved(event)) return event.location;
  return (event.locationSource === 'naver_local' ? event.location : '') || event.locationRegion || event.locationCity || event.location;
}

function eventLocationMeta(event: CalendarEvent) {
  if (!event.location) return '';
  return isLocationResolved(event) ? `선택 장소: ${eventLocationName(event)} 기준` : `입력 장소: ${event.location} · 현재 지역 기준`;
}

function MetricChip({
  icon,
  label,
  tone,
  value,
  weatherKind,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  label: string;
  tone: string;
  value: string;
  weatherKind?: import('../shared/WeatherIcon').WeatherIconKind;
}) {
  return (
    <View accessibilityLabel={`${label} ${value}`} accessible style={styles.calendarMetricChip}>
      {weatherKind ? <WeatherIcon kind={weatherKind} size={18} /> : !!icon && <DoodleIcon name={icon} size={18} />}
      <Text numberOfLines={1} style={[styles.calendarMetricChipValue, { color: tone }]}>
        <Text style={styles.calendarMetricChipLabel}>{label} </Text>
        {value}
      </Text>
    </View>
  );
}

// 날씨 위험 칩(비·더위·강풍 등). 시트를 열거나 날짜를 바꾸면 차례로 펼쳐진 뒤 빛이 한 번 지나가서 먼저 눈에 들어오게 합니다.
function WeatherRiskPill({ index, risk }: { index: number; risk: CalendarWeatherRiskIndicator }) {
  const reduceMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const sweep = useSharedValue(0);
  const glow = useSharedValue(0);
  // 크기는 그대로 두고 빛만 낸다: 배경이 은은하게 밝아졌다 돌아오고, 반짝이는 띠가 가끔 지나간다(애니메이션 줄이기 설정이면 생략).
  useEffect(() => {
    if (reduceMotion || width === 0) return;
    glow.value = withDelay(index * 70, withRepeat(withTiming(1, { duration: 1300 }), -1, true));
    sweep.value = withDelay(260 + index * 70, withRepeat(withSequence(
      withTiming(1, { duration: 900 }),
      withTiming(1, { duration: 1800 }),
      withTiming(0, { duration: 0 }),
    ), -1));
    return () => {
      cancelAnimation(glow);
      cancelAnimation(sweep);
    };
  }, [glow, index, reduceMotion, sweep, width]);
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value * 0.22 }));
  const bandWidth = Math.max(18, width * 0.45);
  const sweepStyle = useAnimatedStyle(() => ({
    opacity: sweep.value > 0 && sweep.value < 1 ? 1 : 0,
    transform: [{ translateX: -bandWidth + sweep.value * (width + bandWidth) }],
  }));
  return (
    <Reanimated.View
      entering={FadeIn.delay(index * 70).duration(260).reduceMotion(ReduceMotion.System)}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[styles.calendarWeatherRiskPill, { backgroundColor: `${risk.tone}14`, borderColor: `${risk.tone}55`, overflow: 'hidden' }]}
    >
      {!reduceMotion && <Reanimated.View pointerEvents="none" style={[styles.calendarWeatherRiskGlow, { backgroundColor: risk.tone }, glowStyle]} />}
      {risk.imageKind ? <WeatherIcon kind={risk.imageKind} size={15} /> : <DoodleIcon color={risk.tone} name={risk.icon} size={13} />}
      <Text style={[styles.calendarWeatherRiskText, { color: risk.tone }]}>{risk.label}</Text>
      {width > 0 && !reduceMotion && (
        <Reanimated.View pointerEvents="none" style={[styles.calendarWeatherRiskSweep, { width: bandWidth }, sweepStyle]} />
      )}
    </Reanimated.View>
  );
}

export function CalendarDaySheet({
  events,
  isExpanded = false,
  onAddEvent,
  onDismiss,
  onEditEvent,
  onExpandStateChange,
  onMoveEvent,
  onRemoveEvent,
  onQuickAdd,
  onSwipeDate,
  outfitEnabled,
  outfitFallbackLocation,
  outfitFigure,
  outfitSensitivity,
  pm10,
  riskByEvent,
  selectedDate,
  style,
  temperature,
  todayDateLabel,
  weatherRisks = [],
  weatherLabel,
}: Props) {
  const { width } = useWindowDimensions();
  const isCompact = width < 430;
  const holidays = useHolidayNames(Number(selectedDate.slice(0, 4)));
  const dragHandlers = useCalendarDaySheetDrag({ isExpanded, onDismiss, onExpandStateChange, onSwipeDate });
  // 옷차림 카드는 기본으로 접어 두고, 펼친 일정만 추천을 불러옵니다(일정마다 요청이 가지 않게).
  const [openOutfitIds, setOpenOutfitIds] = useState<string[]>([]);
  const toggleOutfit = (eventId: string) => {
    setOpenOutfitIds((current) => (current.includes(eventId) ? current.filter((id) => id !== eventId) : [...current, eventId]));
  };
  // 일정 카드는 한 줄 조언만 보이고, 누르면 장소·모든 조언이 펼쳐집니다(카드가 길어 버튼이 밀리지 않게).
  const [openDetailIds, setOpenDetailIds] = useState<string[]>([]);
  const toggleDetail = (eventId: string) => {
    setOpenDetailIds((current) => (current.includes(eventId) ? current.filter((id) => id !== eventId) : [...current, eventId]));
  };

  const [quickText, setQuickText] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);
  // 실패 문구는 그 날짜에만 보입니다(밀어서 다른 날로 가면 사라짐).
  const [quickFailure, setQuickFailure] = useState({ date: '', text: '' });
  const quickMessage = quickFailure.date === selectedDate ? quickFailure.text : '';
  const setQuickMessage = (text: string) => setQuickFailure({ date: selectedDate, text });
  const submitQuickAdd = async () => {
    if (!onQuickAdd || !quickText.trim() || quickBusy) return;
    setQuickBusy(true);
    setQuickMessage('');
    const failure = await onQuickAdd(quickText);
    setQuickBusy(false);
    if (failure) setQuickMessage(failure);
    else setQuickText('');
  };

  return (
    <Reanimated.View style={[styles.calendarDaySheet, style]} {...dragHandlers}>
      <View style={styles.calendarDaySheetDragArea}>
        <View style={styles.calendarSelectionHandle} />
      </View>
      <View style={[styles.calendarSelectionTopRow, isCompact && styles.calendarSelectionTopRowCompact]}>
        <View style={styles.calendarSelectionTitleGroup}>
          {/* 시트가 열려 있을 때는 떠 있는 추가 버튼을 숨기고(날짜 칸을 가려서) 여기 날짜 옆 버튼으로 추가합니다. */}
          <View style={styles.calendarSelectionDateRow}>
            <Text style={[styles.calendarSelectionDateText, { color: selectedDate === todayDateLabel ? accentTone : textColors.primary }]}>
              {formatSelectedDateTitle(selectedDate)}
            </Text>
            {onAddEvent && (
              <Pressable
                accessibilityLabel="이 날짜에 일정 추가"
                accessibilityRole="button"
                onPress={onAddEvent}
                style={({ pressed }) => [styles.calendarEmptyAddButton, pressed && styles.pressedFeedback]}
              >
                <DoodleIcon name="add" size={17} />
                <Text style={[styles.calendarEmptyAddText, { color: accentTone }]}>{COPY.addEvent}</Text>
              </Pressable>
            )}
          </View>
          <Text style={styles.calendarSelectionSubText}>
            {formatDateDisplay(selectedDate)}
            {!!holidays[selectedDate] && <Text style={styles.calendarHolidayText}>{`  ${holidays[selectedDate]}`}</Text>}
          </Text>
        </View>
        <View style={[styles.calendarSelectionWeatherRow, isCompact && styles.calendarSelectionWeatherRowCompact]}>
          {typeof pm10 === 'number' && (
            <MetricChip icon="leaf" label="미세먼지" tone={accentTone} value={`${Math.round(pm10)}㎍/m³`} />
          )}
          {typeof temperature === 'number' && (
            <MetricChip icon="thermometer" label="기온" tone={bauhausColors.amber} value={`${Math.round(temperature)}°`} />
          )}
          {/* 날씨 아이콘은 일정 줄과 같은 채운 아이콘 세트를 씁니다.
              날씨가 없을 때: 지난 날짜는 숨기고, 오늘은 불러오는 중일 수 있어 '확인 중', 앞으로 올 날은 COPY.noForecastLabel. */}
          {(!!weatherLabel || selectedDate >= todayDateLabel) && (
            <MetricChip
              weatherKind={weatherIconKind(weatherLabel)}
              label="날씨"
              tone={weatherIconKind(weatherLabel) === 'clear' ? '#F3B43F' : bauhausColors.blue}
              value={weatherLabel || (selectedDate === todayDateLabel ? '확인 중' : COPY.noForecastLabel)}
            />
          )}
        </View>
      </View>
      {weatherRisks.length > 0 && (
        <View style={styles.calendarWeatherRiskRow}>
          {weatherRisks.map((risk, index) => (
            <WeatherRiskPill index={index} key={`${selectedDate}-${risk.key}`} risk={risk} />
          ))}
        </View>
      )}
      <View style={styles.calendarSelectionDivider} />

      <ScrollView
        style={[styles.calendarDaySheetList, isExpanded && styles.calendarDaySheetListExpanded]}
        contentContainerStyle={styles.calendarDaySheetListContent}
        nestedScrollEnabled
        showsVerticalScrollIndicator={events.length > 1}
      >
        {events.length === 0 ? (
          <View style={styles.calendarSelectionEmptyRow}>
            <View style={[styles.calendarSelectionEmptyBar, { backgroundColor: accentTone }]} />
            <View style={styles.calendarEventBody}>
              <Text style={styles.calendarSelectionEmptyTitle}>{TEXT.emptyTitle}</Text>
            </View>
          </View>
        ) : events.map((event, index) => {
          const risk = riskByEvent?.[event.id];
          const tone = risk?.tone ?? accentTone;
          // 홈 활동 가이드와 같은 기준: 아이콘은 그 일정 시간대 날씨, 예보는 한 줄로.
          const weatherKind = risk ? activityWeatherKind(risk) : 'unknown';
          const weatherIconStyle = ACTIVITY_WEATHER_ICONS[weatherKind];
          const forecastLabel = risk ? activityForecastLabel(risk) : '';
          const summary = risk ? (risk.summary ?? risk.desc.split('\n')[0]) : '';
          // 접었을 때 빠지는 내용(장소 전체 문구, 나머지 조언)이 있을 때만 펼칠 수 있게.
          const hasDetail = (!!risk?.desc && risk.desc.replace(/\n/g, ' ') !== summary) || !!eventLocationMeta(event);
          const detailOpen = hasDetail && openDetailIds.includes(event.id);
          return (
            // 날짜를 바꾸면 일정이 차례로 올라오며 나타나고, 지운 일정은 흐려지며 사라지면서 아래 일정이 그 자리로 올라옵니다.
            <Reanimated.View
              entering={FadeInDown.delay(Math.min(index, 5) * 50).duration(220).reduceMotion(ReduceMotion.System)}
              exiting={FadeOut.duration(160).reduceMotion(ReduceMotion.System)}
              layout={LinearTransition.duration(200).reduceMotion(ReduceMotion.System)}
              key={event.id}
              style={styles.calendarEventGroup}
            >
              <View style={[styles.calendarEventRow, isCompact && styles.calendarEventRowCompact, index === 0 && { borderTopWidth: 0 }]}>
                <View style={[styles.calendarEventMainRow, isCompact && styles.calendarEventMainRowCompact]}>
                  <View accessibilityLabel={forecastLabel || undefined} style={styles.calendarEventIcon}>
                    <WeatherIcon kind={weatherIconStyle.kind} size={30} />
                  </View>
                  <Pressable
                    accessibilityHint={hasDetail ? (detailOpen ? '자세한 날씨 조언을 접어요' : '자세한 날씨 조언을 펼쳐요') : undefined}
                    accessibilityRole={hasDetail ? 'button' : undefined}
                    accessibilityState={hasDetail ? { expanded: detailOpen } : undefined}
                    disabled={!hasDetail}
                    onPress={() => toggleDetail(event.id)}
                    style={styles.calendarEventBody}
                  >
                    <Text style={styles.calendarEventTitle}>{event.title}</Text>
                    <Text numberOfLines={detailOpen ? undefined : 1} style={styles.calendarEventMeta}>
                      {eventDateLabel(event)} {event.time}{event.endTime ? `~${event.endTime}` : ''} · {activityLabel(event)}
                      {!detailOpen && !!eventLocationName(event) && ` · ${eventLocationName(event)}`}
                    </Text>
                    {detailOpen && !!eventLocationMeta(event) && <Text style={styles.calendarEventMeta}>{eventLocationMeta(event)}</Text>}
                    {!!forecastLabel && <Text numberOfLines={1} style={[styles.calendarEventForecast, { color: activityForecastColor(weatherKind) }]}>{forecastLabel}</Text>}
                    {detailOpen
                      ? !!risk?.desc && <Text style={styles.calendarEventMemo}>{risk.desc}</Text>
                      : !!summary && <Text numberOfLines={1} style={styles.calendarEventMemo}>{summary}</Text>}
                    {hasDetail && (
                      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 2 }}>
                        <Text style={[styles.calendarEventMemo, { color: accentTone }]}>{detailOpen ? '접기' : '자세히'}</Text>
                        <DoodleIcon name={detailOpen ? 'chevron-up' : 'chevron-down'} size={13} />
                      </View>
                    )}
                    {!!event.memo && <Text style={styles.calendarEventMemo}>{event.memo}</Text>}
                  </Pressable>
                </View>
                <View style={[styles.calendarEventActions, isCompact && styles.calendarEventActionsCompact]}>
                  <View style={styles.calendarBadgeStack}>
                    {/* 앞으로 남은 날(삼성 캘린더 '7일 남음'처럼) */}
                    {daysUntil(todayDateLabel, event.date) > 0 && <Text style={[styles.calendarGuideBadge, { backgroundColor: bauhausColors.blueSoft, color: bauhausColors.blue }]}>{daysUntil(todayDateLabel, event.date) === 1 ? '내일' : `${daysUntil(todayDateLabel, event.date)}일 남음`}</Text>}
                    {eventRangeLength(event) > 1 && <Text style={[styles.calendarGuideBadge, { backgroundColor: bauhausColors.blueSoft, color: bauhausColors.blue }]}>{`${eventRangeLength(event)}${TEXT.day}`}</Text>}
                    <Text style={[styles.calendarGuideBadge, { backgroundColor: `${tone}14`, color: tone }]}>{risk?.badge ?? impactLabel(event)}</Text>
                  </View>
                  <Pressable
                    accessibilityLabel={`${event.title} 일정 편집`}
                    onPress={() => onEditEvent?.(event)}
                    style={({ pressed }) => [styles.calendarIconButton, pressed && styles.pressedFeedback]}
                  >
                    <AppActionIcon name="edit" size={24} />
                  </Pressable>
                  <Pressable
                    accessibilityLabel={`${event.title} 일정 삭제`}
                    onPress={() => onRemoveEvent(event)}
                    style={({ pressed }) => [styles.calendarIconButton, pressed && styles.pressedFeedback]}
                  >
                    <AppActionIcon name="delete" size={24} />
                  </Pressable>
                </View>
              </View>
              {!!onMoveEvent && !!risk?.rainFreeSuggestion && (
                <Pressable
                  accessibilityLabel={`${event.title} 일정을 ${suggestionRangeText(risk.rainFreeSuggestion)}로 옮기기`}
                  accessibilityRole="button"
                  onPress={() => onMoveEvent(event, risk.rainFreeSuggestion!)}
                  style={({ pressed }) => [styles.calendarOutfitToggle, pressed && styles.pressedFeedback]}
                >
                  <DoodleIcon name="time-outline" size={15} />
                  <Text style={[styles.calendarOutfitToggleText, { color: accentTone }]}>
                    {`${suggestionRangeText(risk.rainFreeSuggestion)}로 옮기기`}
                  </Text>
                </Pressable>
              )}
              {/* 휴대폰 기본 공유창(카톡 등): 제목·날짜·시간·장소 */}
              <Pressable
                accessibilityLabel={`${event.title} 친구에게 보내기`}
                accessibilityRole="button"
                onPress={() => Share.share({ message: [event.title, `${formatDateDisplay(event.date)} ${event.time}${event.endTime ? `~${event.endTime}` : ''}`, eventLocationName(event)].filter(Boolean).join('\n') }).catch(() => {})}
                style={({ pressed }) => [styles.calendarOutfitToggle, pressed && styles.pressedFeedback]}
              >
                <Text style={[styles.calendarOutfitToggleText, { color: accentTone }]}>친구에게 보내기</Text>
                <DoodleIcon name="paper-plane-outline" size={17} />
              </Pressable>
              {/* 이미 끝난 일정엔 옷차림이 소용없어 숨긴다 */}
              {outfitEnabled && !isPastEvent(event, todayDateLabel) && (
                <Pressable
                  accessibilityLabel={`${event.title} 옷차림 ${openOutfitIds.includes(event.id) ? '접기' : '보기'}`}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: openOutfitIds.includes(event.id) }}
                  onPress={() => toggleOutfit(event.id)}
                  style={({ pressed }) => [styles.calendarOutfitToggle, pressed && styles.pressedFeedback]}
                >
                  <Text style={[styles.calendarOutfitToggleText, { color: accentTone }]}>{openOutfitIds.includes(event.id) ? '옷차림 접기' : '옷차림 보기'}</Text>
                  <DoodleIcon name={openOutfitIds.includes(event.id) ? 'chevron-up' : 'chevron-down'} size={15} />
                </Pressable>
              )}
              {outfitEnabled && openOutfitIds.includes(event.id) && !isPastEvent(event, todayDateLabel) && (
                <Reanimated.View entering={FadeInDown.duration(200).reduceMotion(ReduceMotion.System)} exiting={FadeOut.duration(140).reduceMotion(ReduceMotion.System)}>
                  <OutfitCardContainer enabled={outfitEnabled} event={event} fallbackLocation={outfitFallbackLocation} figure={outfitFigure} sensitivity={outfitSensitivity} />
                </Reanimated.View>
              )}
            </Reanimated.View>
          );
        })}
      </ScrollView>
      {onQuickAdd && (
        <>
          <View style={styles.calendarQuickAddRow}>
            {/* 왼쪽 +는 위 '+ 일정 추가'와 같이 일정 창을 엽니다. */}
            <Pressable
              accessibilityLabel="이 날짜에 일정 추가"
              accessibilityRole="button"
              disabled={!onAddEvent}
              hitSlop={10}
              onPress={onAddEvent}
              style={({ pressed }) => pressed && styles.pressedFeedback}
            >
              <DoodleIcon name="add" size={21} />
            </Pressable>
            <TextInput
              accessibilityLabel={`${Number(selectedDate.slice(8))}일에 빠르게 일정 추가`}
              editable={!quickBusy}
              onChangeText={(value) => { setQuickText(value); if (quickMessage) setQuickMessage(''); }}
              onSubmitEditing={submitQuickAdd}
              placeholder={`${Number(selectedDate.slice(8))}일에 추가 · 오후 3시 등산`}
              placeholderTextColor={textColors.muted}
              returnKeyType="done"
              style={styles.calendarQuickAddInput}
              value={quickText}
            />
            {quickBusy ? <ActivityIndicator color={accentTone} size="small" /> : !!quickText.trim() && (
              <Pressable accessibilityRole="button" hitSlop={8} onPress={submitQuickAdd} style={({ pressed }) => pressed && styles.pressedFeedback}>
                <Text style={[styles.calendarQuickAddButtonText, { color: accentTone }]}>추가</Text>
              </Pressable>
            )}
          </View>
          {!!quickMessage && <Text style={styles.calendarQuickAddMessage}>{quickMessage}</Text>}
        </>
      )}
    </Reanimated.View>
  );
}
