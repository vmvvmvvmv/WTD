import { FlexWidget, ImageWidget, OverlapWidget, SvgWidget, TextWidget } from 'react-native-android-widget';

import type { WidgetData } from './widgetData';
import { widgetIconSvg, type WidgetIconName } from './widgetIcons';
import { WIDGET_TEXT, type WidgetBackground } from './widgetSummary';
import type { WidgetMonthTheme } from '../storage/appStorage';
import { WEATHER_SCENE_COLORS } from '../theme/weatherTheme';
import { COPY } from '../constants/copy';

export const WIDGET_NAME = 'TodayWidget' as const;
export const CALENDAR_URI = 'weathertodo://calendar';

const RADIUS = 22;
const PAD = 16;

// 날씨 그림에서 하늘 단색을 뺀 투명 그림(scripts/draw-widget-art.py). 하늘색 판(투명도 적용) 위에 올린다.
const BACKGROUNDS: Record<WidgetBackground, number> = {
  clear: require('../../assets/widget/widget-art-clear.png'),
  cloudy: require('../../assets/widget/widget-art-cloudy.png'),
  night: require('../../assets/widget/widget-art-night.png'),
  nightCloudy: require('../../assets/widget/widget-art-night-cloudy.png'),
  rain: require('../../assets/widget/widget-art-rain.png'),
  snow: require('../../assets/widget/widget-art-snow.png'),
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

// 미세먼지 줄 끝에 날씨를 받은 시각을 붙인다(오래된 날씨를 지금 날씨로 착각하지 않게).
function dustText(data: WidgetData) {
  return [`미세먼지 ${data.dustLabel}`, data.weatherTime].filter(Boolean).join(' · ');
}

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
      <TextWidget maxLines={1} style={{ color: text.sub, fontSize: 12, fontWeight: '700' }} text={dustText(data)} />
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
        <TextWidget maxLines={1} style={{ color: text.sub, fontSize: 11, fontWeight: '700' }} text={dustText(data)} />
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
type Rgba = `rgba(${number}, ${number}, ${number}, ${number})`;
// 달력 위젯 색. 설정에서 바탕(흰색·검은색·자동·날씨별 앱 테마 색)과 투명도를 고른다.
type Color = Hex | Rgba;
type MonthPalette = { accent: Color; bg: Hex; icon: { accent: string; main: string }; line: Color; main: Color; saturday: Color; sub: Color; sunday: Color; todayText: Color };
// 날씨 색마다 포인트(오늘 동그라미·주말 글자·줄)를 따로 준다: 맑음은 해 노랑, 비는 빗방울 하늘색, 밤은 달빛 노랑 등.
const SCENE_POINTS: Record<WidgetBackground, Pick<MonthPalette, 'accent' | 'saturday' | 'sunday' | 'todayText'> & { lineAlpha: number }> = {
  clear: { accent: '#F5B82E', lineAlpha: 0.2, saturday: '#2F6CB5', sunday: '#C0392B', todayText: '#2E4A22' },
  cloudy: { accent: '#FFFFFF', lineAlpha: 0.22, saturday: '#0C3A6B', sunday: '#0C3A6B', todayText: '#2268B8' },
  night: { accent: '#FFE7A3', lineAlpha: 0.2, saturday: '#B5D4F4', sunday: '#FFB4B4', todayText: '#0E2A57' },
  nightCloudy: { accent: '#B5D4F4', lineAlpha: 0.2, saturday: '#B5D4F4', sunday: '#FFB4B4', todayText: '#152F57' },
  rain: { accent: '#9FD3FF', lineAlpha: 0.22, saturday: '#9FD3FF', sunday: '#FFB4B4', todayText: '#0E2A57' },
  snow: { accent: '#2F6CB5', lineAlpha: 0.22, saturday: '#1F57A8', sunday: '#B3261E', todayText: '#FFFFFF' },
};
const MONTH_THEMES: Record<'dark' | 'light', MonthPalette> = {
  dark: { accent: '#4F7FD8', bg: '#1C2026', icon: { accent: '#F5B547', main: '#9DB8E0' }, line: '#3A414B', main: '#F1F3F6', saturday: '#7FA8F0', sub: '#9AA3AE', sunday: '#FF6B6E', todayText: '#FFFFFF' },
  light: { accent: '#2F5BB0', bg: '#FFFFFF', icon: { accent: '#F5B547', main: '#5A7FB5' }, line: '#E7EDF5', main: '#1D2A3A', saturday: '#2F6CB5', sub: '#7A8594', sunday: '#E5484D', todayText: '#FFFFFF' },
};
export const rgba = (hex: string, alpha: number) => {
  const value = parseInt(hex.slice(1, 7), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})` as Rgba;
};
// 날씨 장면 색 바탕: 글자는 위젯·앱 배너와 같은 색, 포인트 색은 장면마다(SCENE_POINTS).
function scenePalette(scene: WidgetBackground): MonthPalette {
  const text = WIDGET_TEXT[scene];
  const { lineAlpha, ...points } = SCENE_POINTS[scene];
  return { ...points, bg: WEATHER_SCENE_COLORS[scene], icon: { accent: text.accent, main: text.main }, line: rgba(text.main, lineAlpha), main: text.main, sub: text.sub };
}
// 흰색·검은색이 아니면 어느 날씨 장면 색인지(자동은 지금 날씨).
const monthScene = (theme: WidgetMonthTheme, scene: WidgetBackground) => (theme === 'light' || theme === 'dark' ? undefined : theme === 'weather' ? scene : theme);
export function monthPalette(theme: WidgetMonthTheme, scene: WidgetBackground): MonthPalette {
  const shown = monthScene(theme, scene);
  return shown ? scenePalette(shown) : MONTH_THEMES[theme as 'dark' | 'light'];
}
// 장면마다 따로 그린 꾸밈 그림(위젯 전체 크기, 하늘은 투명): 맑음 언덕과 해, 흐림 떠가는 구름, 비 빗줄기, 눈 눈송이, 밤 달과 별.
// 글자가 가리지 않게 큰 그림은 맨 아래에 두고, 위쪽엔 작고 옅은 것만.
const MONTH_DECORATIONS: Record<WidgetBackground, number> = {
  clear: require('../../assets/widget/month-art-clear.png'),
  cloudy: require('../../assets/widget/month-art-cloudy.png'),
  night: require('../../assets/widget/month-art-night.png'),
  nightCloudy: require('../../assets/widget/month-art-night-cloudy.png'),
  rain: require('../../assets/widget/month-art-rain.png'),
  snow: require('../../assets/widget/month-art-snow.png'),
};
const HOLIDAY_TONE = '#E5484D';
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
export const WIDGET_SETTINGS_URI = 'weathertodo://settings?widget=month';
export const CALENDAR_ADD_URI = `${CALENDAR_URI}?add=today`;
// 달 넘기기는 앱을 열지 않고 위젯 작업(widgetTaskHandler)이 받아 다시 그린다.
export const MONTH_ACTIONS = { next: 'MONTH_NEXT', prev: 'MONTH_PREV', today: 'MONTH_TODAY' } as const;

const svgIcon = (body: string, color: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const GEAR = '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>';
const PLUS = '<path d="M12 5v14M5 12h14"/>';
const CHEVRON_LEFT = '<path d="M15 18l-6-6 6-6"/>';
const CHEVRON_RIGHT = '<path d="M9 18l6-6-6-6"/>';

// 누르기 쉬운 머리줄 아이콘(그림은 작게, 누르는 칸은 넉넉하게).
function HeadButton({ action, color, icon, uri }: { action?: string; color: string; icon: string; uri?: string }) {
  return (
    <FlexWidget
      clickAction={uri ? 'OPEN_URI' : action}
      clickActionData={uri ? { uri } : undefined}
      style={{ alignItems: 'center', height: 28, justifyContent: 'center', width: 26 }}
    >
      <SvgWidget style={{ height: 16, width: 16 }} svg={svgIcon(icon, color)} />
    </FlexWidget>
  );
}

// 4×4: 한 달 달력(카카오 캘린더 위젯처럼). 위에 ‹ 2026년 12월 ›, 지금 기온, 오늘·설정·+ 버튼.
// 날짜마다 공휴일·날씨 그림·일정 두 개(+N). 날짜를 누르면 앱 캘린더의 그 날로.
function MonthLayout({ data, height = 480, width = 368 }: { data: WidgetData; height?: number; text: Palette; width?: number }) {
  const month = data.month;
  if (!month) return null;
  const theme = monthPalette(month.theme, data.background);
  const scene = monthScene(month.theme, data.background);
  const iconColor = theme.icon;
  const background = rgba(theme.bg, (100 - month.opacity) / 100);
  const dayColor = (column: number) => (column === 0 ? theme.sunday : column === 6 ? theme.saturday : theme.main);
  // RemoteViews에선 flex 칸 너비가 내용에 따라 달라져 요일과 어긋난다. 칸 너비를 숫자로 고정한다.
  const cellWidth = Math.floor((width - 20) / 7);
  const weeks = Array.from({ length: month.cells.length / 7 }, (_, row) => month.cells.slice(row * 7, row * 7 + 7));
  // 줄 높이도 고정한다(바깥 여백 20, 머리줄 약 32, 요일 줄 약 16).
  const rowHeight = Math.floor((height - 20 - 32 - 16) / weeks.length);
  const body = (
    <FlexWidget style={{ backgroundColor: scene ? undefined : background, borderRadius: RADIUS, flexDirection: 'column', height: 'match_parent', padding: 10, width: 'match_parent' }}>
      <FlexWidget style={{ alignItems: 'center', flexDirection: 'row', height: 32, paddingBottom: 4, width: 'match_parent' }}>
        <HeadButton action={MONTH_ACTIONS.prev} color={theme.main} icon={CHEVRON_LEFT} />
        <TextWidget clickAction="OPEN_URI" clickActionData={{ uri: CALENDAR_URI }} style={{ color: theme.main, fontSize: 15, fontWeight: '700' }} text={month.title} />
        <HeadButton action={MONTH_ACTIONS.next} color={theme.main} icon={CHEVRON_RIGHT} />
        <FlexWidget style={{ flex: 1 }} />
        <Icon color={iconColor} name={data.weatherIcon === 'night' ? 'clear' : data.weatherIcon} size={16} />
        <TextWidget style={{ color: theme.main, fontSize: 12, fontWeight: '700', marginLeft: 2, marginRight: 6 }} text={tempText(data)} />
        <FlexWidget clickAction={MONTH_ACTIONS.today} style={{ height: 28, justifyContent: 'center', paddingHorizontal: 4 }}>
          <TextWidget style={{ color: theme.main, fontSize: 12, fontWeight: '700' }} text="오늘" />
        </FlexWidget>
        <HeadButton color={theme.main} icon={GEAR} uri={WIDGET_SETTINGS_URI} />
        <HeadButton color={theme.main} icon={PLUS} uri={CALENDAR_ADD_URI} />
      </FlexWidget>
      <FlexWidget style={{ flexDirection: 'row', paddingBottom: 3, width: 'match_parent' }}>
        {WEEKDAYS.map((label, column) => (
          <FlexWidget key={label} style={{ paddingLeft: 4, width: cellWidth }}>
            <TextWidget style={{ color: dayColor(column), fontSize: 10, fontWeight: '700' }} text={label} />
          </FlexWidget>
        ))}
      </FlexWidget>
      {weeks.map((week, row) => (
        <FlexWidget key={`w${row}`} style={{ borderTopColor: theme.line, borderTopWidth: 1, flexDirection: 'row', height: rowHeight, width: 'match_parent' }}>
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
                      <FlexWidget style={{ alignItems: 'center', backgroundColor: theme.accent, borderRadius: 8, height: 16, justifyContent: 'center', width: 16 }}>
                        <TextWidget style={{ color: theme.todayText, fontSize: 10, fontWeight: '700' }} text={String(cell.day)} />
                      </FlexWidget>
                    )
                    : <TextWidget style={{ color: cell.holiday ? theme.sunday : dayColor(column), fontSize: 10, fontWeight: '600', marginLeft: 3 }} text={String(cell.day)} />}
                  {cell.weather ? <FlexWidget style={{ marginLeft: 2 }}><Icon color={iconColor} name={cell.weather} size={12} /></FlexWidget> : null}
                </FlexWidget>
                {cell.holiday
                  ? (
                    <FlexWidget style={{ backgroundColor: HOLIDAY_TONE, borderRadius: 3, marginTop: 1, paddingHorizontal: 2, width: 'match_parent' }}>
                      <TextWidget maxLines={1} style={{ color: '#FFFFFF', fontSize: 8, fontWeight: '700' }} text={cell.holiday} truncate="END" />
                    </FlexWidget>
                  )
                  : null}
                {cell.events.map((event, index) => (
                  <FlexWidget key={`e${index}`} style={{ backgroundColor: event.tone as Hex, borderRadius: 3, marginTop: 1, paddingHorizontal: 2, width: 'match_parent' }}>
                    <TextWidget maxLines={1} style={{ color: '#FFFFFF', fontSize: 8, fontWeight: '700' }} text={`${event.rainy ? '☂' : ''}${event.title}`} truncate="END" />
                  </FlexWidget>
                ))}
                {cell.more > 0 ? <TextWidget style={{ color: theme.sub, fontSize: 8, fontWeight: '700', marginLeft: 2 }} text={`+${cell.more}`} /> : null}
              </FlexWidget>
            )
            : <FlexWidget key={`b${row}-${column}`} style={{ width: cellWidth }} />))}
        </FlexWidget>
      ))}
    </FlexWidget>
  );
  if (!scene) return body;
  // 날씨 색 바탕: 하늘색(투명도 적용) 위에 장면별 꾸밈 그림, 그 위에 달력.
  return (
    <OverlapWidget style={{ borderRadius: RADIUS, height: 'match_parent', width: 'match_parent' }}>
      <FlexWidget style={{ backgroundColor: background, borderRadius: RADIUS, height: 'match_parent', width: 'match_parent' }} />
      <ImageWidget image={MONTH_DECORATIONS[scene]} imageHeight={height} imageWidth={width} radius={RADIUS} resizeMode="cover" />
      {body}
    </OverlapWidget>
  );
}

// 위젯 이름 → 배치와 기본 크기(dp). 갤럭시 홈 화면 칸 실측(2×2=175×228, 2×3=175×354). 런처가 크기를 늦게 알려 줄 때·미리보기에 쓴다. 이름은 app.json widgets의 name과 같아야 한다.
export const WIDGET_LAYOUTS = {
  TodayWidget: { Layout: WideLayout, height: 228, label: '4×2', width: 368 },
  TodaySmallWidget: { Layout: SmallLayout, height: 228, label: '2×2', width: 175 },
  TodayLineWidget: { Layout: LineLayout, height: 102, label: '4×1', width: 368 },
  TodayTallWidget: { Layout: TallLayout, height: 354, label: '2×3', width: 175 },
  // plain: 날씨 그림 없이 단색 바탕(밝게·어둡게, 투명도는 설정에서).
  TodayMonthWidget: { Layout: MonthLayout, height: 480, label: '4×4', plain: true, width: 368 },
} as const;
export type WidgetName = keyof typeof WIDGET_LAYOUTS;
export const WIDGET_NAMES = Object.keys(WIDGET_LAYOUTS) as WidgetName[];

// 흰색·검은색 바탕 글자색(작은 위젯).
const PLAIN_TEXT: Record<'dark' | 'light', Palette> = {
  dark: { accent: '#F5B547', main: '#F1F3F6', sub: '#9AA3AE' },
  light: { accent: '#F59F00', main: '#1D2A3A', sub: '#5A6675' },
};

// 작은 위젯: 크기별로 고른 색(자동은 지금 날씨 그림)·투명도 위에 글자만 올린다. 그림은 위젯 크기(dp)에 맞춰 cover로 채운다.
function Widget({ data, height, name, width }: { data: WidgetData | null; height: number; name: WidgetName; width: number }) {
  const background = data?.background ?? 'cloudy';
  const layout = WIDGET_LAYOUTS[name];
  const { Layout } = layout;
  if ('plain' in layout && data?.month) {
    return <Layout data={data} height={height} text={WIDGET_TEXT[background]} width={width} />;
  }
  const look = data?.looks?.[name] ?? { opacity: 0, theme: 'weather' as const };
  const scene = monthScene(look.theme, background);
  const text = scene ? WIDGET_TEXT[scene] : PLAIN_TEXT[look.theme as 'dark' | 'light'];
  // 하늘색(흰색·검은색) 판에 투명도를 주고, 날씨 색이면 그 위에 그림(해·구름 등)을 올린다. 투명도를 줘도 그림은 남는다.
  const plate = scene ? WEATHER_SCENE_COLORS[scene] : MONTH_THEMES[look.theme as 'dark' | 'light'].bg;
  return (
    <OverlapWidget clickAction="OPEN_APP" style={{ borderRadius: RADIUS, height: 'match_parent', width: 'match_parent' }}>
      <FlexWidget style={{ backgroundColor: rgba(plate, (100 - look.opacity) / 100), borderRadius: RADIUS, height: 'match_parent', width: 'match_parent' }} />
      {scene ? <ImageWidget image={BACKGROUNDS[scene]} imageHeight={height} imageWidth={width} radius={RADIUS} resizeMode="cover" /> : null}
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
