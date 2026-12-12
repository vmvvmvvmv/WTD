// 홈 배너 값: 왼쪽에 고정한 지금 기온과 오른쪽에서 넘어가는 지표. 숫자는 자리마다 굴러갑니다(둥근 게이지는 뺌).
import { ActivityIndicator, Animated, Easing, Text, View } from 'react-native';
import { useEffect, useState } from 'react';

import { styles } from '../../styles/appStyles';
import { useSceneInk } from '../../theme/weatherTheme';

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

// 숫자 한 자리를 0~9가 세로로 쌓인 띠로 그리고, 값이 바뀌면 띠를 굴려 새 숫자로 옮깁니다.
// 처음 그릴 때는 굴리지 않습니다(0부터 차오르면 가짜 숫자처럼 보임).
function HomeRollingDigit({ animate, digit, fontSize, lineHeight, style }: {
  animate: boolean;
  digit: number;
  fontSize: number;
  lineHeight: number;
  style: object;
}) {
  const position = useState(() => new Animated.Value(digit))[0];
  useEffect(() => {
    if (!animate) {
      position.setValue(digit);
      return;
    }
    const animation = Animated.timing(position, { duration: 500, easing: Easing.out(Easing.cubic), toValue: digit, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [animate, digit, position]);
  return (
    <View style={{ height: lineHeight, overflow: 'hidden' }}>
      <Animated.View style={{ transform: [{ translateY: Animated.multiply(position, -lineHeight) }] }}>
        {DIGITS.map((d) => (
          <Text key={d} allowFontScaling={false} style={[style, { fontSize, fontVariant: ['tabular-nums'], height: lineHeight, includeFontPadding: false, lineHeight, marginTop: 0, textAlignVertical: 'center' }]}>{d}</Text>
        ))}
      </Animated.View>
    </View>
  );
}

// 배너 값. 숫자는 자리마다 따로 굴러가고 '-' '.' 같은 글자는 그대로 둡니다.
// 자리는 오른쪽부터 맞춰서, 21 → 9처럼 자릿수가 줄어도 일의 자리는 이어서 굴러갑니다.
function HomeRollingValue({ animate, fontSize, lineHeight, style, value }: {
  animate: boolean;
  fontSize: number;
  lineHeight: number;
  style: object;
  value: string;
}) {
  const chars = value.split('');
  return (
    <View accessible accessibilityLabel={value} style={{ flexDirection: 'row' }}>
      {chars.map((char, index) => {
        const place = chars.length - index;
        return /\d/.test(char)
          ? <HomeRollingDigit key={`d${place}`} animate={animate} digit={Number(char)} fontSize={fontSize} lineHeight={lineHeight} style={style} />
          : <Text key={`s${place}`} allowFontScaling={false} style={[style, { fontSize, height: lineHeight, includeFontPadding: false, lineHeight, marginTop: 0, textAlignVertical: 'center' }]}>{char}</Text>;
      })}
    </View>
  );
}

type HomeMetricSlideData = {
  comparison: string;
  label: string;
  pending?: boolean;
  status: string;
  title: string;
  todayRange?: string;
  tone: string;
  unit: string;
  value: string;
};

// 배너 왼쪽: 지금 기온. 넘기지 않고 늘 같은 자리에 둔다.
export function HomeTemperatureBlock({ animate, slide, weatherLabel }: { animate: boolean; slide: HomeMetricSlideData; weatherLabel?: string }) {
  const ink = useSceneInk();
  return (
    <View accessible accessibilityLabel={`지금 기온 ${slide.value}도, ${weatherLabel ?? ''} ${slide.status}. ${slide.comparison}. ${slide.todayRange ?? ''}`} style={styles.homeTempBlock}>
      <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.homeTempLabel, { color: ink.main }]}>{[weatherLabel, slide.status].filter(Boolean).join(' · ')}</Text>
      <View style={styles.homeTempValueRow}>
        {slide.pending
          ? <ActivityIndicator accessibilityLabel="불러오는 중" color={ink.main} size="small" />
          : <HomeRollingValue animate={animate} fontSize={58} lineHeight={64} style={[styles.homeTempValue, { color: ink.main }]} value={slide.value} />}
        <Text style={[styles.homeTempUnit, { color: ink.main }]}>°</Text>
      </View>
      <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.homeInfoSlideComparison, { color: ink.sub, marginTop: 0 }]}>{slide.comparison}</Text>
      {!!slide.todayRange && <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.homeInfoSlideRange, { color: ink.sub }]}>{slide.todayRange}</Text>}
    </View>
  );
}

// 배너 오른쪽에서 넘어가는 지표 한 장: 이름, 값, 상태(색 점), 한 줄 설명.
export function HomeInfoMetricSlide({ animate, height, slide, width }: { animate: boolean; height: number; slide: HomeMetricSlideData; width: number }) {
  const ink = useSceneInk();
  return (
    <View style={[styles.homeMetricSlide, { height, width }]}>
      <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.homeMetricSlideTitle, { color: ink.sub }]}>{slide.title}</Text>
      <View style={styles.homeTempValueRow}>
        {slide.pending
          ? <ActivityIndicator accessibilityLabel="불러오는 중" color={ink.main} size="small" />
          : <HomeRollingValue animate={animate} fontSize={30} lineHeight={36} style={[styles.homeTempValue, { color: ink.main }]} value={slide.value} />}
        {!slide.pending && <Text style={[styles.homeMetricSlideUnit, { color: ink.sub }]}>{slide.unit}</Text>}
      </View>
      <View style={styles.homeSplitGaugeStatusRow}>
        <View style={[styles.homeSplitGaugeStatusDot, { backgroundColor: slide.tone, borderColor: ink.main }]} />
        <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.homeMetricSlideStatus, { color: ink.main }]}>{slide.status}</Text>
      </View>
      <Text maxFontSizeMultiplier={1.2} numberOfLines={2} style={[styles.homeInfoSlideComparison, { color: ink.sub, marginTop: 4 }]}>{slide.comparison}</Text>
    </View>
  );
}
