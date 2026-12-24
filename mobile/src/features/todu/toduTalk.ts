// 토두와 고르는 대화: 지금 단계(step)와 날씨·일정으로 토두의 말과 고를 말을 정함(미리 만든 문장만, AI 호출 없음).
import { packLine, packList, planBrief, short, spokenTime, toTime, tomorrowBrief, withClock, type ToduPlan } from './toduBrief';
import type { ToduFacts } from './toduLine';
import type { DoodleIconName } from '../../components/shared/DoodleIcon';

export type ToduTalkStep = 'moved' | 'moveFailed' | 'outfit' | 'pack' | 'places' | 'plans' | 'start' | 'tomorrow' | 'undone' | 'weather';
export type ToduTalkAction = 'addPlan' | 'end' | 'move' | 'openOutfit' | 'openPlaces' | 'undo';
// quiet: 대화를 접는 쪽 말(흐린 글씨)
export type ToduChoice = { action?: ToduTalkAction; icon: DoodleIconName; label: string; quiet?: boolean; step?: ToduTalkStep };
export type ToduTalkContext = {
  badNow: boolean; // 지금 비·눈·천둥
  facts: ToduFacts;
  now: Date;
  outfit?: string;
  outing?: string; // 나가기 좋은 때
  plans: readonly ToduPlan[];
  target?: ToduPlan; // 대화 중인 일정(옮긴 뒤엔 옮긴 일정)
  tomorrow: readonly ToduPlan[];
};

const BACK: ToduChoice = { icon: 'chevron-back', label: '다른 거 물어볼래', quiet: true, step: 'start' };
const END: ToduChoice = { action: 'end', icon: 'checkmark', label: '고마워, 끝', quiet: true };

type TodayEvent = { activityType?: ToduPlan['kind']; date: string; endDate?: string; endTime?: string; id: string; time: string; title: string };
// 홈이 넘긴 일정은 다른 탭에서 고치면 옛것이라, 지금 일정에 맞춤: 지운 건 빼고, 새로 넣거나 시간을 바꾼 건 날씨를 모르는 일정으로
export function syncPlans(plans: readonly ToduPlan[], events: readonly TodayEvent[]): ToduPlan[] {
  return events.map((event) => {
    const start = event.time.slice(0, 5);
    const end = !event.endDate || event.endDate === event.date ? (event.endTime ?? event.time).slice(0, 5) : undefined;
    const same = plans.find((p) => p.id === event.id && p.start.slice(0, 5) === start && p.end === end);
    return same ? { ...same, title: event.title } : { canMove: false, done: false, end, id: event.id, kind: event.activityType, start, title: event.title, weather: 'unknown' };
  });
}

// 이야기할 일정: 아직 시작 안 한 것 중 옮기면 좋은 것 먼저, 없으면 가장 이른 것
export function talkPlan(plans: readonly ToduPlan[], now: Date) {
  const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const left = withClock(plans, now).filter((p) => !p.done && p.start.slice(0, 5) >= clock).sort((a, b) => a.start.localeCompare(b.start));
  return left.find((p) => p.move) ?? left[0];
}

const moveTo = (move: NonNullable<ToduPlan['move']>) => `${move.date ? '내일 ' : ''}${toTime(move.time)}`;

export function toduTalk(step: ToduTalkStep, c: ToduTalkContext): { choices: ToduChoice[]; say: string } {
  const outfit: ToduChoice[] = c.outfit ? [{ icon: 'shirt-outline', label: '뭐 입고 나가지?', step: 'outfit' }] : [];
  const pack: ToduChoice[] = c.target?.temp !== undefined ? [{ icon: 'umbrella-outline', label: '그땐 뭐 챙겨?', step: 'pack' }] : [];
  const tomorrow: ToduChoice[] = c.facts.tomorrow || c.tomorrow.length ? [{ icon: 'sunny-outline', label: '내일은 어때?', step: 'tomorrow' }] : [];
  switch (step) {
    case 'weather':
      return { choices: [...tomorrow, ...outfit, BACK], say: [c.facts.now, c.facts.day, c.facts.rain].filter(Boolean).join('. ') || '아직 날씨를 못 받았다냥' };
    case 'tomorrow':
      return { choices: [BACK, END], say: [c.facts.tomorrow, c.facts.rain?.startsWith('내일') ? c.facts.rain : null, tomorrowBrief(c.tomorrow)].filter(Boolean).join('. ') || '내일 날씨는 아직 모른다냥' };
    case 'plans': {
      const p = c.target;
      if (!p) return { choices: [{ action: 'addPlan', icon: 'add', label: '일정 적을래' }, ...tomorrow, BACK], say: '오늘 남은 일정은 없다냥' };
      const bad = p.kind === 'outdoor' && (!!p.dust || p.weather === 'rain' || p.weather === 'snow' || p.weather === 'thunder');
      return {
        choices: [
          ...(p.move ? [{ action: 'move', icon: 'time-outline', label: `${moveTo(p.move)} 옮겨 줘` } as const] : []),
          ...pack,
          ...(bad ? [{ action: 'openPlaces', icon: 'compass-outline', label: '다른 갈 곳 보여 줘' } as const] : []),
          BACK,
        ],
        say: p.weather === 'unknown' ? `${spokenTime(p.start)} ${short(p.title)}, 그때 날씨는 아직 모른다냥` : planBrief([p], c.now) ?? `${short(p.title)} 곧 시작한다냥`,
      };
    }
    case 'pack': {
      const items = c.target ? packList(c.target) : [];
      return { choices: [BACK, END], say: `그때 ${Math.round(c.target?.temp ?? 0)}°예요. ${items.length ? packLine(items) : '따로 챙길 건 없다냥'}` };
    }
    case 'moved':
      return { choices: [...pack, { action: 'undo', icon: 'repeat-outline', label: '되돌려 줘' }, END], say: `${c.target ? `${short(c.target.title)} ` : ''}옮겼다냥!` };
    case 'moveFailed':
      return { choices: [BACK], say: '그새 일정이 바뀌어서 못 옮겼다냥' };
    case 'undone':
      return { choices: [BACK, END], say: '원래 시간으로 돌려놨다냥' };
    case 'outfit':
      return { choices: [{ action: 'openOutfit', icon: 'shirt-outline', label: '자세히 볼래' }, BACK], say: c.outfit ?? '옷차림은 아직 모른다냥' };
    case 'places':
      return {
        choices: [{ action: 'openPlaces', icon: 'compass-outline', label: '갈 곳 보여 줘' }, BACK],
        say: c.badNow ? '지금은 날씨가 궂어요. 실내가 좋다냥' : c.outing ?? '지금은 실내가 더 좋다냥',
      };
    default:
      return {
        choices: [
          { icon: 'thermometer-outline', label: '오늘 날씨 어때?', step: 'weather' },
          { icon: 'calendar-outline', label: '내 일정 괜찮아?', step: 'plans' },
          ...outfit,
          { icon: 'compass-outline', label: '어디 가면 좋아?', step: 'places' },
        ],
        say: '', // 첫 화면은 고를 말만
      };
  }
}
