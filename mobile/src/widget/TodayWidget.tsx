import { FlexWidget, ImageWidget, OverlapWidget, TextWidget } from 'react-native-android-widget';

import type { WidgetData } from './widgetData';
import { WIDGET_TEXT, type WidgetBackground } from './widgetSummary';

export const WIDGET_NAME = 'TodayWidget';
export const CALENDAR_URI = 'weathertodo://calendar';

const RADIUS = 22;
const PAD = 16;

const BACKGROUNDS: Record<WidgetBackground, number> = {
  clear: require('../../assets/widget/widget-bg-clear.png'),
  cloudy: require('../../assets/widget/widget-bg-cloudy.png'),
  night: require('../../assets/widget/widget-bg-night.png'),
  rain: require('../../assets/widget/widget-bg-rain.png'),
  snow: require('../../assets/widget/widget-bg-snow.png'),
};

// 날씨 그림 한 장 위에 글자만 올린다. 왼쪽: 위 지역·날씨, 아래 큰 기온과 미세먼지. 오른쪽(오른쪽 정렬): 위 시간·제목·판단, 아래 옮기기 추천.
// 그림은 위젯 크기(dp)에 맞춰 cover로 채운다. 크기를 모르면 4x2 기본값을 쓴다.
function Widget({ data, height, width }: { data: WidgetData | null; height: number; width: number }) {
  const background = data?.background ?? 'cloudy';
  const text = WIDGET_TEXT[background];
  const event = data?.nextEvent;
  return (
    <OverlapWidget clickAction="OPEN_APP" style={{ borderRadius: RADIUS, height: 'match_parent', width: 'match_parent' }}>
      <ImageWidget image={BACKGROUNDS[background]} imageHeight={height} imageWidth={width} radius={RADIUS} resizeMode="cover" />
      {!data
        ? (
          <FlexWidget style={{ alignItems: 'center', height: 'match_parent', justifyContent: 'center', width: 'match_parent' }}>
            <TextWidget style={{ color: text.main, fontSize: 14, fontWeight: '700' }} text="앱을 열어 지역을 선택해 주세요" />
          </FlexWidget>
        )
        : (
          <FlexWidget style={{ flexDirection: 'row', height: 'match_parent', padding: PAD, width: 'match_parent' }}>
            <FlexWidget style={{ flex: 1, flexDirection: 'column', height: 'match_parent', justifyContent: 'space-between' }}>
              <TextWidget maxLines={1} style={{ color: text.sub, fontSize: 12, fontWeight: '700' }} text={[data.regionLabel, data.weatherLabel].filter(Boolean).join(' · ')} truncate="END" />
              <FlexWidget style={{ flexDirection: 'column' }}>
                <TextWidget style={{ color: text.main, fontSize: 44, fontWeight: '700' }} text={data.temperature === undefined ? '-' : `${Math.round(data.temperature)}°`} />
                <TextWidget maxLines={1} style={{ color: text.sub, fontSize: 12, fontWeight: '700' }} text={`미세먼지 ${data.dustLabel}`} />
              </FlexWidget>
            </FlexWidget>
            <FlexWidget
              clickAction={event ? 'OPEN_APP' : 'OPEN_URI'}
              clickActionData={event ? undefined : { uri: CALENDAR_URI }}
              style={{ alignItems: 'flex-end', flex: 1, flexDirection: 'column', height: 'match_parent', justifyContent: 'space-between' }}
            >
              <FlexWidget style={{ alignItems: 'flex-end', flexDirection: 'column' }}>
                {event && <TextWidget style={{ color: text.main, fontSize: 24, fontWeight: '700' }} text={event.time} />}
                <TextWidget maxLines={1} style={{ color: text.main, fontSize: 14, fontWeight: '700', textAlign: 'right' }} text={event?.title ?? '오늘 남은 일정 없음'} truncate="END" />
                <TextWidget maxLines={1} style={{ color: text.sub, fontSize: 12, fontWeight: '700', textAlign: 'right' }} text={event?.riskLine ?? '눌러서 일정 추가'} />
              </FlexWidget>
              <TextWidget maxLines={1} style={{ color: text.main, fontSize: 12, fontWeight: '700', textAlign: 'right' }} text={event?.suggestionLine ?? ''} truncate="END" />
            </FlexWidget>
          </FlexWidget>
        )}
    </OverlapWidget>
  );
}

export function renderTodayWidget(data: WidgetData | null, size?: { height: number; width: number }) {
  return <Widget data={data} height={size?.height || 160} width={size?.width || 320} />;
}
