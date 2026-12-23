import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { buildOutfitWeatherAlert } from '../../features/outfit/outfitWeatherAlert';
import type { OutfitFeedbackValue } from '../../features/outfit/outfitFeedback';
import { recordOutfitFeedback, useOutfitFeedback } from '../../features/outfit/useOutfitFeedback';
import { useOutfitRecommendation } from '../../features/outfit/useOutfitRecommendation';
import type { CalendarEvent } from '../../types/calendar';
import { toIsoDate } from '../../utils/date';
import type { OutfitFigure, OutfitRecommendation, OutfitSensitivity } from '../../types/outfit';
import { MustHaveIcon, OutfitIcon } from './OutfitIcon';
import { OUTFIT_MOTION } from './motion';
import { outfitStyles } from './outfitStyles';
import { OutfitVisual } from './OutfitVisual';
import { WeatherIcon } from '../shared/WeatherIcon';

export type OutfitFallbackLocation = {
  city?: string;
  lat?: number;
  lng?: number;
  name?: string;
  region?: string;
};

function OutfitSkeleton() {
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(0.45);
  useEffect(() => {
    if (reduceMotion || !OUTFIT_MOTION.enabled) return;
    opacity.value = withRepeat(withTiming(0.9, { duration: 600 }), -1, true);
  }, [opacity, reduceMotion]);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View accessibilityLabel="옷차림 추천을 불러오는 중" style={[outfitStyles.skeleton, animated]}>
      <View style={[outfitStyles.skeletonLine, { width: '36%' }]} />
      <View style={[outfitStyles.skeletonLine, { height: 16, width: '78%' }]} />
      <View style={[outfitStyles.skeletonLine, { width: '92%' }]} />
    </Animated.View>
  );
}

// 체감온도 한 줄(그림 옆 머리줄 오른쪽). 최저·최고가 같으면 하나만.
function feelsText(minimum?: number | null, maximum?: number | null) {
  if (minimum == null || maximum == null) return null;
  const low = Math.round(minimum), high = Math.round(maximum);
  return low === high ? `체감 ${low}°` : `체감 ${low}~${high}°`;
}

function MustHaveChip({ item, index }: { item: OutfitRecommendation['must_have'][number]; index: number }) {
  const reduceMotion = useReducedMotion();
  const motion = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion || !OUTFIT_MOTION.enabled) return;
    if (item.type === 'umbrella' && item.level === 'required') {
      motion.value = withRepeat(withSequence(withTiming(-4, { duration: 1200 }), withTiming(4, { duration: 1200 })), -1, true);
    } else if (item.type === 'mask' && item.level === 'required') {
      motion.value = withSequence(withTiming(1, { duration: 300 }), withTiming(0, { duration: 300 }));
    }
  }, [item.level, item.type, motion, reduceMotion]);
  const iconMotion = useAnimatedStyle(() => item.type === 'umbrella'
    ? { transform: [{ rotate: `${motion.value}deg` }] }
    : { opacity: 1 - motion.value * 0.25, transform: [{ scale: 1 + motion.value * 0.08 }] });
  return (
    <Animated.View entering={FadeIn.delay(index * 60).springify().damping(14).stiffness(180).reduceMotion(ReduceMotion.System)}>
      <Pressable
        accessibilityLabel={`${item.label}, ${item.reason}`}
        onPress={() => Haptics.selectionAsync().catch(() => {})}
        style={[outfitStyles.chip, item.level === 'required' && outfitStyles.chipRequired]}
      >
        <Animated.View style={iconMotion}><MustHaveIcon type={item.type} /></Animated.View>
        <Text style={[outfitStyles.chipText, item.level === 'required' && outfitStyles.chipTextRequired]}>{item.label}</Text>
      </Pressable>
    </Animated.View>
  );
}

// 비·눈·강풍이 있으면 카드 맨 위에서 몇 시에 어떤 날씨인지 먼저 알려줍니다.
function WeatherAlertRow({ result }: { result: OutfitRecommendation }) {
  const alert = buildOutfitWeatherAlert(result);
  if (!alert) return null;
  return (
    <View accessibilityLabel={`${alert.title}. ${alert.detail}`} accessibilityRole="alert" accessible style={outfitStyles.weatherAlert}>
      <WeatherIcon kind={alert.kind} size={22} />
      <View style={outfitStyles.weatherAlertBody}>
        <Text style={outfitStyles.weatherAlertTitle}>{alert.title}</Text>
        <Text style={outfitStyles.weatherAlertDetail}>{alert.detail}</Text>
      </View>
    </View>
  );
}

export function OutfitCard({ figure, onRetry, result, showBothFigures = false, showRetry = false }: {
  figure: OutfitFigure;
  onRetry?: () => void;
  result: OutfitRecommendation;
  showBothFigures?: boolean;
  showRetry?: boolean;
}) {
  const description = result.outfit_note || result.summary;
  const clothes = useMemo(() => [
    ...result.outfit.top.slice(0, 1),
    ...result.outfit.bottom.slice(0, 1),
    ...result.outfit.outer.slice(0, 1),
  ], [result.outfit.bottom, result.outfit.outer, result.outfit.top]);
  const feels = feelsText(result.weather_snapshot.feels_min, result.weather_snapshot.feels_max);
  const essentials = useMemo(() => result.must_have.map((item) => item.label).join(' · '), [result.must_have]);

  if (showBothFigures) {
    return (
      <Animated.View
        entering={FadeInDown.duration(OUTFIT_MOTION.transition).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System)}
        style={[outfitStyles.card, outfitStyles.dualCard]}
      >
        <FigurePager first={figure} result={result} />
        <WeatherAlertRow result={result} />
        <View style={outfitStyles.dualDescription}>
          <Text style={outfitStyles.dualDescriptionText}>{description}</Text>
          {!!result.layering_tip && <Text style={outfitStyles.dualDescriptionSubtext}>{result.layering_tip}</Text>}
          {!!essentials && <Text style={outfitStyles.dualEssentials}>챙길 것 · {essentials}</Text>}
        </View>
        {showRetry && onRetry && <Pressable accessibilityLabel="옷차림 추천 다시 시도" onPress={onRetry} style={outfitStyles.retry}><Text style={outfitStyles.retryText}>다시 시도</Text></Pressable>}
      </Animated.View>
    );
  }

  return (
    <Animated.View entering={FadeInDown.duration(OUTFIT_MOTION.transition).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System)} style={outfitStyles.card}>
      {/* 그림 옆에 요약·옷·챙길 것을 모은다(그림 옆이 비고 아래가 흩어지던 것 정리). 비·눈 경고는 폭 가득 맨 위. */}
      <WeatherAlertRow result={result} />
      <View style={outfitStyles.cardHeader}>
        <View style={outfitStyles.visualFrame}><OutfitVisual figure={figure} result={result} /></View>
        <View style={outfitStyles.cardHeaderText}>
          <View style={outfitStyles.headLine}>
            <Text style={outfitStyles.eyebrow}>옷차림 추천</Text>
            {!!feels && <Text style={outfitStyles.temperatureText}>{feels}</Text>}
          </View>
          <Text style={outfitStyles.summary}>{result.summary}</Text>
          {/* outfit_note('…를 추천해요')는 이 옷 목록과 같은 말이라 여기선 쓰지 않는다(두 사람 그림 카드엔 목록이 없어 씀). */}
          {!!clothes.length && <Text style={outfitStyles.outfitLine}>{clothes.join(' · ')}</Text>}
          {!!result.must_have.length && <View style={outfitStyles.chipRow}>{result.must_have.map((item, index) => <MustHaveChip index={index} item={item} key={`${item.type}-${item.level}`} />)}</View>}
          {!!result.layering_tip && <Text style={outfitStyles.layerTip}>{result.layering_tip}</Text>}
        </View>
      </View>
      {showRetry && onRetry && <Pressable accessibilityLabel="옷차림 추천 다시 시도" onPress={onRetry} style={outfitStyles.retry}><Text style={outfitStyles.retryText}>다시 시도</Text></Pressable>}
    </Animated.View>
  );
}

const FIGURES: { key: OutfitFigure; label: string }[] = [{ key: 'male', label: '남성 옷차림' }, { key: 'female', label: '여성 옷차림' }];

// 남성 ↔ 여성을 좌우로 넘겨 본다. 설정에서 고른 쪽이 먼저(폭을 재기 전엔 그리지 않아 첫 장이 튀지 않게).
function FigurePager({ first, result }: { first: OutfitFigure; result: OutfitRecommendation }) {
  const pages = first === 'female' ? [...FIGURES].reverse() : FIGURES;
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  return (
    <View onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}>
      {width > 0 && (
        <ScrollView
          horizontal
          nestedScrollEnabled
          onMomentumScrollEnd={(event) => setPage(Math.round(event.nativeEvent.contentOffset.x / width))}
          pagingEnabled
          showsHorizontalScrollIndicator={false}
        >
          {pages.map((item) => (
            <View accessibilityLabel={item.label} key={item.key} style={[outfitStyles.pagerPage, { width }]}>
              <OutfitVisual figure={item.key} imageStyle={outfitStyles.pagerImage} result={result} />
            </View>
          ))}
        </ScrollView>
      )}
      <Text style={outfitStyles.dualVisualLabel}>{pages[page]?.label}</Text>
      <View style={outfitStyles.pagerDots}>{pages.map((item, index) => <View key={item.key} style={[outfitStyles.pagerDot, index === page && outfitStyles.pagerDotOn]} />)}</View>
    </View>
  );
}

const FEEDBACK_FROM_HOUR = 18;

const FEEDBACK_OPTIONS: { label: string; value: OutfitFeedbackValue }[] = [
  { label: '추웠어요', value: 'cold' },
  { label: '딱 좋았어요', value: 'ok' },
  { label: '더웠어요', value: 'hot' },
];

function comfortOffsetText(offset: number) {
  if (offset < 0) return `앞으로 ${-offset}도만큼 더 따뜻하게 추천할게요.`;
  if (offset > 0) return `앞으로 ${offset}도만큼 더 가볍게 추천할게요.`;
  return '지금 추천 기준이 잘 맞아요.';
}

// 하루 한 번 답을 받는다. 답은 최근 5일치로 개인 보정 온도가 되어 다음 추천부터 반영된다.
function OutfitFeedbackRow() {
  const { comfortOffset, todayValue } = useOutfitFeedback();
  if (todayValue) {
    return <Text style={outfitStyles.feedbackDone}>답해 주셔서 고마워요. {comfortOffsetText(comfortOffset)}</Text>;
  }
  return (
    <View style={outfitStyles.feedbackRow}>
      <Text style={outfitStyles.feedbackQuestion}>오늘 옷차림 어땠어요?</Text>
      <View style={outfitStyles.feedbackButtons}>
        {FEEDBACK_OPTIONS.map((option) => (
          <Pressable
            accessibilityLabel={`옷차림 피드백: ${option.label}`}
            accessibilityRole="button"
            key={option.value}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              recordOutfitFeedback(option.value);
            }}
            style={outfitStyles.feedbackButton}
          >
            <Text style={outfitStyles.feedbackButtonText}>{option.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function OutfitCardContainer({ enabled, events, fallbackLocation, figure, onResult, sensitivity, showBothFigures = false }: {
  enabled: boolean;
  events: CalendarEvent[];
  fallbackLocation?: OutfitFallbackLocation;
  figure: OutfitFigure;
  onResult?: (result: OutfitRecommendation | null) => void;
  sensitivity: OutfitSensitivity;
  showBothFigures?: boolean;
}) {
  const resolvedEvents = useMemo<CalendarEvent[]>(() => {
    return events.map((item) => ({
      ...item,
      locationCity: item.locationCity || fallbackLocation?.city,
      locationLat: typeof item.locationLat === 'number' ? item.locationLat : fallbackLocation?.lat,
      locationLng: typeof item.locationLng === 'number' ? item.locationLng : fallbackLocation?.lng,
      locationRegion: item.locationRegion || fallbackLocation?.region,
    }));
  }, [events, fallbackLocation?.city, fallbackLocation?.lat, fallbackLocation?.lng, fallbackLocation?.region]);
  const { result, retry, status } = useOutfitRecommendation({ enabled, events: resolvedEvents, sensitivity });
  useEffect(() => { onResult?.(result); }, [onResult, result]);
  if (!enabled || status === 'idle') return null;
  if (status === 'loading' && !result) return <OutfitSkeleton />;
  if (result) {
    const card = <OutfitCard figure={figure} onRetry={retry} result={result} showBothFigures={showBothFigures} showRetry={status === 'error'} />;
    // 지나간 하루를 묻는 것이라 오늘 일정의 추천에, 하루를 보낸 저녁부터 붙인다.
    const now = new Date();
    if (resolvedEvents[0]?.date !== toIsoDate(now) || now.getHours() < FEEDBACK_FROM_HOUR) return card;
    return <View>{card}<OutfitFeedbackRow /></View>;
  }
  return (
    <View style={outfitStyles.empty}>
      <OutfitIcon activityType={resolvedEvents[0]?.activityType ?? 'outdoor'} size={25} />
      <Text style={outfitStyles.emptyText}>{status === 'unavailable' ? '날씨 데이터가 부족해 옷차림을 추천하기 어려워요.' : '옷차림 추천을 불러오지 못했어요.'}</Text>
      <Pressable accessibilityLabel="옷차림 추천 다시 시도" onPress={retry} style={outfitStyles.retry}><Text style={outfitStyles.retryText}>다시 시도</Text></Pressable>
    </View>
  );
}
