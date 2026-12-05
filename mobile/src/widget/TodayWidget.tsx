import { FlexWidget, ImageWidget, TextWidget } from 'react-native-android-widget';

import { WEATHER_ICON_SOURCES } from '../components/shared/WeatherIcon';
import type { WidgetData } from './widgetData';
import { widgetPalette } from './widgetSummary';

export const WIDGET_NAME = 'TodayWidget';
export const CALENDAR_URI = 'weathertodo://calendar';

const RADIUS = 22;
const PAD = 14;

// 좌우 두 색 한 장. 왼쪽: 지금 날씨(미세먼지 등급 색), 오른쪽: 다음 일정. 칸 안에 칸·배지 상자는 두지 않는다.
// 폰이 알려 주는 위젯 크기는 기기마다 부정확해서(삼성은 실제보다 크게 보고) 크기를 계산하지 않고 비율(flex)로만 나눕니다.
function Widget({ dark, data }: { dark: boolean; data: WidgetData | null }) {
  const palette = widgetPalette(data?.dustGrade ?? 'unavailable', dark);
  if (!data) {
    return (
      <FlexWidget clickAction="OPEN_APP" style={{ alignItems: 'center', backgroundColor: palette.left, borderRadius: RADIUS, height: 'match_parent', justifyContent: 'center', width: 'match_parent' }}>
        <TextWidget style={{ color: '#FFFFFF', fontSize: 14 }} text="앱을 열어 지역을 선택해 주세요" />
      </FlexWidget>
    );
  }
  const weatherIcon = data.weatherKind === 'unknown' ? null : WEATHER_ICON_SOURCES[data.weatherKind];
  const event = data.nextEvent;

  return (
    <FlexWidget clickAction="OPEN_APP" style={{ borderRadius: RADIUS, flexDirection: 'row', height: 'match_parent', width: 'match_parent' }}>
      <FlexWidget style={{ backgroundColor: palette.left, borderBottomLeftRadius: RADIUS, borderTopLeftRadius: RADIUS, flex: 4, flexDirection: 'column', height: 'match_parent', justifyContent: 'space-between', padding: PAD }}>
        <TextWidget maxLines={1} style={{ color: palette.leftSub, fontSize: 11 }} text={[data.regionLabel, data.measuredLabel].filter(Boolean).join(' · ')} truncate="END" />
        <FlexWidget style={{ alignItems: 'center', flexDirection: 'row' }}>
          <TextWidget style={{ color: '#FFFFFF', fontSize: 38, fontWeight: '500' }} text={data.temperature === undefined ? '-' : `${Math.round(data.temperature)}°`} />
          {weatherIcon && <ImageWidget image={weatherIcon} imageHeight={30} imageWidth={30} style={{ marginLeft: 4 }} />}
        </FlexWidget>
        <TextWidget maxLines={1} style={{ color: palette.leftSub, fontSize: 12 }} text={`미세먼지 ${data.dustLabel}`} />
      </FlexWidget>
      <FlexWidget
        clickAction={event ? 'OPEN_APP' : 'OPEN_URI'}
        clickActionData={event ? undefined : { uri: CALENDAR_URI }}
        style={{ backgroundColor: palette.right, borderBottomRightRadius: RADIUS, borderTopRightRadius: RADIUS, flex: 6, flexDirection: 'column', height: 'match_parent', justifyContent: 'space-between', padding: PAD }}
      >
        <TextWidget maxLines={1} style={{ color: palette.rightText, fontSize: 15, fontWeight: '500', width: 'match_parent' }} text={event?.title ?? '오늘 남은 일정 없음'} truncate="END" />
        <TextWidget maxLines={1} style={{ color: event ? palette.warn : palette.rightSub, fontSize: 12 }} text={event?.riskLine ?? '눌러서 일정 추가'} />
        <TextWidget maxLines={1} style={{ color: palette.accent, fontSize: 12 }} text={event?.suggestionLine ?? ''} truncate="END" />
      </FlexWidget>
    </FlexWidget>
  );
}

// 폰이 다크 모드면 라이브러리가 dark 쪽을 그린다.
export function renderTodayWidget(data: WidgetData | null) {
  return { dark: <Widget dark data={data} />, light: <Widget dark={false} data={data} /> };
}
