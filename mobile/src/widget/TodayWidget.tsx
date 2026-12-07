import { FlexWidget, ImageWidget, OverlapWidget, SvgWidget, TextWidget } from 'react-native-android-widget';

import type { WidgetData } from './widgetData';
import { widgetIconSvg, type WidgetIconName } from './widgetIcons';
import { WIDGET_TEXT, type WidgetBackground } from './widgetSummary';
import { COPY } from '../constants/copy';

export const WIDGET_NAME = 'TodayWidget' as const;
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

function Icon({ color, name, size }: { color: { accent: string; main: string }; name: WidgetIconName; size: number }) {
  return <SvgWidget style={{ height: size, width: size }} svg={widgetIconSvg(name, color.main, color.accent)} />;
}

// 한 줄: 아이콘 + 글자. 오른쪽 칸에서는 오른쪽에 붙인다.
function IconRow({ children, color, icon, size }: { children: React.ReactNode; color: { accent: string; main: string }; icon: WidgetIconName; size: number }) {
  return (
    <FlexWidget style={{ alignItems: 'center', flexDirection: 'row' }}>
      <Icon color={color} name={icon} size={size} />
      <FlexWidget style={{ marginLeft: 4 }}>{children}</FlexWidget>
    </FlexWidget>
  );
}

type Palette = (typeof WIDGET_TEXT)[WidgetBackground];
type NextEvent = NonNullable<WidgetData['nextEvent']>;

function tempText(data: WidgetData) {
  return data.temperature === undefined ? '-' : `${Math.round(data.temperature)}°`;
}

// 일정 칸을 누르면: 일정이 있으면 앱, 없으면 캘린더(일정 추가)로.
function eventClick(event?: NextEvent) {
  return event
    ? { clickAction: 'OPEN_APP' }
    : { clickAction: 'OPEN_URI', clickActionData: { uri: CALENDAR_URI } };
}

function PlaceLine({ data, text }: { data: WidgetData; text: Palette }) {
  return (
    <IconRow color={text} icon={data.weatherIcon} size={24}>
      <TextWidget maxLines={1} style={{ color: text.sub, fontSize: 12, fontWeight: '700' }} text={[data.regionLabel, data.weatherLabel].filter(Boolean).join(' · ')} truncate="END" />
    </IconRow>
  );
}

function DustLine({ data, text }: { data: WidgetData; text: Palette }) {
  return (
    <IconRow color={text} icon="dust" size={16}>
      <TextWidget maxLines={1} style={{ color: text.sub, fontSize: 12, fontWeight: '700' }} text={`미세먼지 ${data.dustLabel}`} />
    </IconRow>
  );
}

// 4x2: 왼쪽 위 지역·날씨, 아래 큰 기온과 미세먼지. 오른쪽(오른쪽 정렬) 위 시간·제목·판단, 아래 옮기기 추천.
function WideLayout({ data, text }: { data: WidgetData; text: Palette }) {
  const event = data.nextEvent;
  return (
    <FlexWidget style={{ flexDirection: 'row', height: 'match_parent', padding: PAD, width: 'match_parent' }}>
      <FlexWidget style={{ flex: 1, flexDirection: 'column', height: 'match_parent', justifyContent: 'space-between' }}>
        <IconRow color={text} icon={data.weatherIcon} size={28}>
          <TextWidget maxLines={1} style={{ color: text.sub, fontSize: 12, fontWeight: '700' }} text={[data.regionLabel, data.weatherLabel].filter(Boolean).join(' · ')} truncate="END" />
        </IconRow>
        <FlexWidget style={{ flexDirection: 'column' }}>
          <TextWidget style={{ color: text.main, fontSize: 44, fontWeight: '700' }} text={tempText(data)} />
          <DustLine data={data} text={text} />
        </FlexWidget>
      </FlexWidget>
      <FlexWidget
        {...eventClick(event)}
        style={{ alignItems: 'flex-end', flex: 1, flexDirection: 'column', height: 'match_parent', justifyContent: 'space-between' }}
      >
        <FlexWidget style={{ alignItems: 'flex-end', flexDirection: 'column' }}>
          {event && (
            <IconRow color={text} icon="time" size={20}>
              <TextWidget style={{ color: text.main, fontSize: 24, fontWeight: '700' }} text={event.time} />
            </IconRow>
          )}
          <TextWidget maxLines={1} style={{ color: text.main, fontSize: 14, fontWeight: '700', textAlign: 'right' }} text={event?.title ?? COPY.noEventsToday} truncate="END" />
          <IconRow color={text} icon={event?.riskIcon ?? 'time'} size={16}>
            <TextWidget maxLines={1} style={{ color: text.sub, fontSize: 12, fontWeight: '700', textAlign: 'right' }} text={event?.riskLine ?? COPY.addEvent} />
          </IconRow>
        </FlexWidget>
        {event?.suggestionLine
          ? (
            <IconRow color={text} icon="move" size={16}>
              <TextWidget maxLines={1} style={{ color: text.main, fontSize: 12, fontWeight: '700', textAlign: 'right' }} text={event.suggestionLine} truncate="END" />
            </IconRow>
          )
          : <TextWidget style={{ fontSize: 12 }} text="" />}
      </FlexWidget>
    </FlexWidget>
  );
}

// 2x2: 위 지역·날씨, 가운데 큰 기온과 미세먼지, 아래 다음 일정 한 줄.
function SmallLayout({ data, text }: { data: WidgetData; text: Palette }) {
  const event = data.nextEvent;
  return (
    <FlexWidget style={{ flexDirection: 'column', height: 'match_parent', justifyContent: 'space-between', padding: PAD - 2, width: 'match_parent' }}>
      <PlaceLine data={data} text={text} />
      <FlexWidget style={{ flexDirection: 'column' }}>
        <TextWidget style={{ color: text.main, fontSize: 40, fontWeight: '700' }} text={tempText(data)} />
        <DustLine data={data} text={text} />
      </FlexWidget>
      <FlexWidget {...eventClick(event)} style={{ width: 'match_parent' }}>
        <IconRow color={text} icon={event?.riskIcon ?? 'time'} size={16}>
          <TextWidget maxLines={1} style={{ color: text.main, fontSize: 12, fontWeight: '700' }} text={event ? `${event.time} ${event.title}` : COPY.noEventsToday} truncate="END" />
        </IconRow>
      </FlexWidget>
    </FlexWidget>
  );
}

// 4x1: 왼쪽 날씨 그림·기온·미세먼지, 오른쪽 다음 일정 시간과 제목.
function LineLayout({ data, text }: { data: WidgetData; text: Palette }) {
  const event = data.nextEvent;
  return (
    <FlexWidget style={{ alignItems: 'center', flexDirection: 'row', height: 'match_parent', paddingHorizontal: PAD, width: 'match_parent' }}>
      <Icon color={text} name={data.weatherIcon} size={28} />
      <TextWidget style={{ color: text.main, fontSize: 26, fontWeight: '700', marginLeft: 6 }} text={tempText(data)} />
      <FlexWidget style={{ flexDirection: 'column', marginLeft: 8 }}>
        <TextWidget maxLines={1} style={{ color: text.sub, fontSize: 11, fontWeight: '700' }} text={data.regionLabel} truncate="END" />
        <TextWidget maxLines={1} style={{ color: text.sub, fontSize: 11, fontWeight: '700' }} text={`미세먼지 ${data.dustLabel}`} />
      </FlexWidget>
      <FlexWidget {...eventClick(event)} style={{ alignItems: 'flex-end', flex: 1, flexDirection: 'column', marginLeft: 8 }}>
        <TextWidget maxLines={1} style={{ color: text.main, fontSize: 13, fontWeight: '700', textAlign: 'right' }} text={event ? `${event.time} ${event.title}` : COPY.noEventsToday} truncate="END" />
        <TextWidget maxLines={1} style={{ color: text.sub, fontSize: 11, fontWeight: '700', textAlign: 'right' }} text={event?.riskLine ?? COPY.addEvent} truncate="END" />
      </FlexWidget>
    </FlexWidget>
  );
}

// 2x3: 위 날씨(지역·기온·미세먼지), 아래 다음 일정(시간·제목·판단·옮기기 추천).
function TallLayout({ data, text }: { data: WidgetData; text: Palette }) {
  const event = data.nextEvent;
  return (
    <FlexWidget style={{ flexDirection: 'column', height: 'match_parent', justifyContent: 'space-between', padding: PAD - 2, width: 'match_parent' }}>
      <FlexWidget style={{ flexDirection: 'column' }}>
        <PlaceLine data={data} text={text} />
        <TextWidget style={{ color: text.main, fontSize: 40, fontWeight: '700' }} text={tempText(data)} />
        <DustLine data={data} text={text} />
      </FlexWidget>
      <FlexWidget {...eventClick(event)} style={{ flexDirection: 'column', width: 'match_parent' }}>
        {event && (
          <IconRow color={text} icon="time" size={18}>
            <TextWidget style={{ color: text.main, fontSize: 20, fontWeight: '700' }} text={event.time} />
          </IconRow>
        )}
        <TextWidget maxLines={1} style={{ color: text.main, fontSize: 14, fontWeight: '700' }} text={event?.title ?? COPY.noEventsToday} truncate="END" />
        <IconRow color={text} icon={event?.riskIcon ?? 'time'} size={16}>
          <TextWidget maxLines={1} style={{ color: text.sub, fontSize: 12, fontWeight: '700' }} text={event?.riskLine ?? COPY.addEvent} truncate="END" />
        </IconRow>
        {event?.suggestionLine
          ? (
            <IconRow color={text} icon="move" size={16}>
              <TextWidget maxLines={2} style={{ color: text.main, fontSize: 12, fontWeight: '700' }} text={event.suggestionLine} truncate="END" />
            </IconRow>
          )
          : null}
      </FlexWidget>
    </FlexWidget>
  );
}

type Hex = `#${string}`;
const MONTH = { accent: '#2F5BB0', line: '#E7EDF5', main: '#1D2A3A', saturday: '#2F6CB5', sub: '#7A8594', sunday: '#E5484D' } as const;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const dayColor = (column: number) => (column === 0 ? MONTH.sunday : column === 6 ? MONTH.saturday : MONTH.main);
const iconColor = { accent: '#F5B547', main: '#5A7FB5' };

// 4×4: 흰 바탕 한 달 달력. 위 '2026년 12월'과 지금 기온, 날짜마다 날씨 그림과 일정 두 개(+N). 날짜를 누르면 앱 캘린더의 그 날로.
function MonthLayout({ data, height = 480, width = 368 }: { data: WidgetData; height?: number; text: Palette; width?: number }) {
  const month = data.month;
  if (!month) return null;
  // RemoteViews에선 flex 칸 너비가 내용에 따라 달라져 요일과 어긋난다. 칸 너비를 숫자로 고정한다.
  const cellWidth = Math.floor((width - 20) / 7);
  const weeks = Array.from({ length: month.cells.length / 7 }, (_, row) => month.cells.slice(row * 7, row * 7 + 7));
  // 줄 높이도 고정한다(바깥 여백 20, 제목 줄 약 28, 요일 줄 약 16).
  const rowHeight = Math.floor((height - 20 - 28 - 16) / weeks.length);
  return (
    <FlexWidget style={{ backgroundColor: '#FFFFFF', borderRadius: RADIUS, flexDirection: 'column', height: 'match_parent', padding: 10, width: 'match_parent' }}>
      <FlexWidget clickAction="OPEN_URI" clickActionData={{ uri: CALENDAR_URI }} style={{ alignItems: 'center', flexDirection: 'row', paddingBottom: 6, paddingHorizontal: 4, width: 'match_parent' }}>
        <TextWidget style={{ color: MONTH.main, fontSize: 15, fontWeight: '700' }} text={month.title} />
        <FlexWidget style={{ flex: 1 }} />
        <Icon color={iconColor} name={data.weatherIcon === 'night' ? 'clear' : data.weatherIcon} size={18} />
        <TextWidget style={{ color: MONTH.main, fontSize: 13, fontWeight: '700', marginLeft: 3 }} text={tempText(data)} />
        <TextWidget maxLines={1} style={{ color: MONTH.sub, fontSize: 11, fontWeight: '600', marginLeft: 4 }} text={data.regionLabel} truncate="END" />
      </FlexWidget>
      <FlexWidget style={{ flexDirection: 'row', paddingBottom: 3, width: 'match_parent' }}>
        {WEEKDAYS.map((label, column) => (
          <FlexWidget key={label} style={{ paddingLeft: 4, width: cellWidth }}>
            <TextWidget style={{ color: dayColor(column), fontSize: 10, fontWeight: '700' }} text={label} />
          </FlexWidget>
        ))}
      </FlexWidget>
      {weeks.map((week, row) => (
        <FlexWidget key={`w${row}`} style={{ borderTopColor: MONTH.line, borderTopWidth: 1, flexDirection: 'row', height: rowHeight, width: 'match_parent' }}>
          {week.map((cell, column) => (cell
            ? (
              <FlexWidget
                clickAction="OPEN_URI"
                clickActionData={{ uri: `${CALENDAR_URI}?date=${cell.date}` }}
                key={cell.date}
                style={{ flexDirection: 'column', height: 'match_parent', paddingHorizontal: 1, paddingTop: 2, width: cellWidth }}
              >
                <FlexWidget style={{ alignItems: 'center', flexDirection: 'row', width: 'match_parent' }}>
                  {cell.date === month.today
                    ? (
                      <FlexWidget style={{ alignItems: 'center', backgroundColor: MONTH.accent, borderRadius: 8, height: 16, justifyContent: 'center', width: 16 }}>
                        <TextWidget style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '700' }} text={String(cell.day)} />
                      </FlexWidget>
                    )
                    : <TextWidget style={{ color: dayColor(column), fontSize: 10, fontWeight: '600', marginLeft: 3 }} text={String(cell.day)} />}
                  {cell.weather ? <FlexWidget style={{ marginLeft: 2 }}><Icon color={iconColor} name={cell.weather} size={12} /></FlexWidget> : null}
                </FlexWidget>
                {cell.events.map((event, index) => (
                  <FlexWidget key={`e${index}`} style={{ backgroundColor: event.tone as Hex, borderRadius: 3, marginTop: 1, paddingHorizontal: 2, width: 'match_parent' }}>
                    <TextWidget maxLines={1} style={{ color: '#FFFFFF', fontSize: 8, fontWeight: '700' }} text={`${event.rainy ? '☂' : ''}${event.title}`} truncate="END" />
                  </FlexWidget>
                ))}
                {cell.more > 0 ? <TextWidget style={{ color: MONTH.sub, fontSize: 8, fontWeight: '700', marginLeft: 2 }} text={`+${cell.more}`} /> : null}
              </FlexWidget>
            )
            : <FlexWidget key={`b${row}-${column}`} style={{ width: cellWidth }} />))}
        </FlexWidget>
      ))}
    </FlexWidget>
  );
}

// 위젯 이름 → 배치와 기본 크기(dp). 갤럭시 홈 화면 칸 실측(2×2=175×228, 2×3=175×354). 런처가 크기를 늦게 알려 줄 때·미리보기에 쓴다. 이름은 app.json widgets의 name과 같아야 한다.
export const WIDGET_LAYOUTS = {
  TodayWidget: { Layout: WideLayout, height: 228, label: '4×2', width: 368 },
  TodaySmallWidget: { Layout: SmallLayout, height: 228, label: '2×2', width: 175 },
  TodayLineWidget: { Layout: LineLayout, height: 102, label: '4×1', width: 368 },
  TodayTallWidget: { Layout: TallLayout, height: 354, label: '2×3', width: 175 },
  // plain: 날씨 그림 없이 흰 바탕.
  TodayMonthWidget: { Layout: MonthLayout, height: 480, label: '4×4', plain: true, width: 368 },
} as const;
export type WidgetName = keyof typeof WIDGET_LAYOUTS;
export const WIDGET_NAMES = Object.keys(WIDGET_LAYOUTS) as WidgetName[];

// 날씨 그림 한 장 위에 글자만 올린다. 그림은 위젯 크기(dp)에 맞춰 cover로 채운다.
function Widget({ data, height, name, width }: { data: WidgetData | null; height: number; name: WidgetName; width: number }) {
  const background = data?.background ?? 'cloudy';
  const text = WIDGET_TEXT[background];
  const layout = WIDGET_LAYOUTS[name];
  const { Layout } = layout;
  if ('plain' in layout && data?.month) {
    return <Layout data={data} height={height} text={text} width={width} />;
  }
  return (
    <OverlapWidget clickAction="OPEN_APP" style={{ borderRadius: RADIUS, height: 'match_parent', width: 'match_parent' }}>
      <ImageWidget image={BACKGROUNDS[background]} imageHeight={height} imageWidth={width} radius={RADIUS} resizeMode="cover" />
      {data
        ? <Layout data={data} text={text} />
        : (
          <FlexWidget style={{ alignItems: 'center', height: 'match_parent', justifyContent: 'center', padding: 8, width: 'match_parent' }}>
            <TextWidget maxLines={2} style={{ color: text.main, fontSize: 13, fontWeight: '700', textAlign: 'center' }} text="앱을 열어 지역을 선택해 주세요" />
          </FlexWidget>
        )}
    </OverlapWidget>
  );
}

export function isWidgetName(name: string): name is WidgetName {
  return name in WIDGET_LAYOUTS;
}

export function renderTodayWidget(data: WidgetData | null, size?: { height: number; width: number }, name: WidgetName = WIDGET_NAME) {
  const fallback = WIDGET_LAYOUTS[name];
  return <Widget data={data} height={size?.height || fallback.height} name={name} width={size?.width || fallback.width} />;
}
