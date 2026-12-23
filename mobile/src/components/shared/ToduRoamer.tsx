import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Animated, AppState, BackHandler, findNodeHandle, Keyboard, Text, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { G, Path } from 'react-native-svg';

import { styles } from '../../styles/appStyles';
import { accentTone, currentAccent } from '../../theme/appTheme';
import { BRIEFS_PER_DAY, dayPart, dueReminder, justFinished, mayChat, nyang, outdoorWarning, parseToduMemory, planBrief, praiseLine, toduMemoryJson, tomorrowBrief, withClock, type ToduMemory } from '../../features/todu/toduBrief';
import { syncPlans, talkPlan, toduTalk, type ToduChoice, type ToduTalkStep } from '../../features/todu/toduTalk';
import { TALK_W, ToduTalkBubble } from './ToduTalkBubble';
import { movedEvent } from '../calendar/confirmCalendarEventMove';
import type { CalendarEvent } from '../../types/calendar';
import { TODU_SCRUFF, TODU_VIEW_BOX as VB, type ToduCue } from '../../features/todu/toduMotion';
import { useToduStore } from '../../features/todu/toduSay';
import { bondLevel, canFeed, dayKey, feedBond, finishBond, greetLine, touchBond, visitBond, type ToduBond } from '../../features/todu/toduBond';
import { loadToduBond, loadToduMemory, saveToduBond, saveToduMemory } from '../../storage/appStorage';
import { onTabScroll, onTabScrollDirection, scrolledRecently, useContentBehind } from '../../navigation/tabBarAutoHide';
import { clickablesBehind, scanBehind } from '../../features/todu/toduScan';
import {
  fallStep, pickWalkTarget, sitSeconds, snackX,
  busyAmount, COL_DP, coversContent, leastBusyX, markSpans, nearestClearX, nearestEmptyX, overlapsSpans, TODU_SIT_SIZE, TODU_WALK_BOB, TODU_WALK_FPS, TODU_WALK_SCALE, TODU_WALK_SPEED,
} from '../../features/todu/toduWalk';
import { TODU_WALK_BOUNDS as WB, TODU_WALK_FRAMES } from '../../features/todu/toduWalkArt';
import { TODU_WALK_PROPS, TODU_WALK_PROPS_TOP, type ToduWalkPropPart } from '../../features/todu/toduProps';
import { PropPath, ToduCat, TODU_INK, TODU_PEACH, toduHeight, type ToduCueSignal, type ToduGrab, type ToduTouch } from '../home/Todu';
import { onTodu } from '../../features/todu/toduEvents';

// 탭 바 윗선을 땅 삼아 돌아다니는 토두. 화면 내용 위·탭 바 아래에 그려서, 가운데 캘린더 동그라미 앞을 지날 땐 그 뒤로 지나간다.
// 말은 머리 위에 잠깐 뜬다(상자 없이 글자만): 누를 때, 가끔 앉을 때, 일정 30분 전(깡충 부르기), 그날 처음 열 때 인사(아침이면 기지개 + 하루 요약).
// 하루 리듬: 1~6시엔 자고(걷지 않음, 누르면 잠깐 깸).
// 친한 정도(toduBond, 화면엔 안 보임): 앱 연 날·쓰다듬기·일정 끝내기로 오르고, 친구면 스스로 눈인사, 단짝이면 꾹꾹이.
// 몸통·꼬리를 끌면 목덜미가 잡혀 버둥대며 따라오고, 놓으면 바로 떨어짐.
// 숨은 놀이(메뉴 없음): 두 번 톡 하면 가끔 낚싯대가 나와 끌면 쫓아와 앞발로 탁, 쓰다듬으면 하루 한 번 가끔 간식을 조름.
const SIT_H = toduHeight(TODU_SIT_SIZE);
const WALK_W = (WB.maxX - WB.minX) * TODU_WALK_SCALE;
const WALK_H = (WB.maxY - WB.minY) * TODU_WALK_SCALE;
// 걷는 그림 칸 위쪽: 우산 꼭지까지(칸은 아래 기준으로 놓여 땅은 그대로)
const WALK_TOP = Math.min(WB.minY, TODU_WALK_PROPS_TOP);
const WALK_SVG_H = (WB.maxY - WALK_TOP) * TODU_WALK_SCALE;
// 우산이 머리 위로 올라오는 높이(dp): 말풍선을 그만큼 위로
const UMBRELLA_H = 14;
const BOX_H = Math.ceil(Math.max(SIT_H, WALK_H)) + 2;
const SIT_CENTER = 490 / 1180; // 앉은 그림에서 몸 가운데(x)의 비율
// 그림 안 목덜미 자리(dp): 잡으면 이 점이 손가락 밑에 오고, 흔들 땐 이 점을 축으로 대롱대롱
const SCRUFF_X = ((TODU_SCRUFF[0] - VB.x) / VB.w) * TODU_SIT_SIZE;
const SCRUFF_Y = ((TODU_SCRUFF[1] - VB.y) / VB.h) * SIT_H;
const SPOT_PAD = 6; // 빈 자리는 글·그림에서 양옆으로 이만큼 띄워 고름(딱 붙어 앉으면 살짝만 겹쳐도 다시 흐려짐)
const SCAN_MS = 2000; // 토두 뒤 화면을 다시 재는 간격
const EDGE = 40; // 바닥에선 화면 양끝에서 이만큼 안쪽
const TOP_RESERVE = 170; // 위쪽 머리말(지역 이름 등)은 가리지 않게 이만큼 아래까지만 올라감
const BUBBLE_W = 210;
const BUBBLE_MS = 4500;
const LONG_BUBBLE_MS = 8000; // 일정 알림·아침 요약은 더 오래
const URGENT_BUBBLE_MS = 15000; // 일정 알림·날씨 경고(진한 말풍선): 15초 또는 토두를 누를 때까지
const SAY_CHANCE = 0.6; // 앉을 때 스스로 한마디 할 확률
const CHECK_MS = 30000; // 시간대·일정 알림 확인 간격
const WAND_CHANCE = 0.35; // 두 번 톡 했을 때 낚싯대가 나올 확률
const WAND_IDLE_MS = 10000; // 낚싯대를 안 움직이면 이만큼 뒤 치움
const WAND_W = 48;
const WAND_H = 96;
const REACH = 34;
const FLEE_RUSH = 3; // 뒤에 누를 것이 생겨 급히 비켜 줄 때 걷는 속도 배수
const FLEE_DELAY_MS = 260; // 깜짝 놀라 폴짝한 뒤 뛰기 시작
const CHASE_RUSH = 2.5; // 낚싯대 쫓을 때 걷는 속도 배수 // 낚싯대가 이만큼 가까우면 앞발로 탁
const SNACK_CHANCE = 0.35; // 쓰다듬을 때 간식을 조를 확률(하루 한 번)
const SNACK_MS = 20000;
const TOUCH_LINES: Record<Exclude<ToduTouch, 'tap'> | 'land', readonly string[]> = {
  double: ['헤헤, 신나요!', '또 놀아 줘요!', '폴짝폴짝!'],
  land: ['착지 성공!', '사뿐!', '냥!'],
  long: ['저도 좋아해요', '느릿느릿 눈인사예요', '같이 있으니 좋아요'],
  pet: ['골골… 더 해 줘요', '거기 좋아요', '스르르 잠 올 것 같아요'],
};
const pick = (lines: readonly string[]) => lines[Math.floor(Math.random() * lines.length)];
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

// 대화에서 고른 일을 앱에 넘기는 길. events: 오늘 일정(지금 값)
export type ToduTalkLink = {
  events: readonly CalendarEvent[];
  onOpen: (place: 'addPlan' | 'openOutfit' | 'openPlaces') => void;
  onUpdateEvent: (event: CalendarEvent) => void;
};
// before: 옮기기 전 일정(되돌리기용)
type Talk = { before?: CalendarEvent; step: ToduTalkStep };

// sit: 바닥에 앉음, walk: 바닥을 걸음, held: 집혀 있음, fall: 떨어지는 중
type Mode = 'sit' | 'walk' | 'held' | 'fall';
// 놀이 소품: 낚싯대(깃털 자리 x, 땅에서 높이 y), 간식(놓인 자리 x)
type Play = { kind: 'wand'; x: number; y: number } | { kind: 'snack'; x: number };
type Pose = { dir: number; elev: number; frame: number; mode: Mode; tilt: number; x: number };

// 탭마다 탭 바를 새로 그려 토두도 새로 생기므로, 앱이 켜져 있는 동안 기억할 것들은 여기 둠
// 아직 자리가 없으면 NaN(왼쪽 가장자리에 매달리면 x가 음수가 되므로 음수를 '없음'으로 쓰면 안 됨)
let savedX = Number.NaN;
// 친한 정도: 처음 한 번 불러오고 바뀔 때마다 저장. greetPending: 오늘 처음 열어 아직 못 한 인사
let bond: ToduBond | null = null;
let bondLoading: Promise<void> | null = null;
let greetPending: { firstEver: boolean; gap: number } | null = null;
const visitToday = () => {
  if (!bond) return;
  const v = visitBond(bond, dayKey(new Date()));
  if (!v.first) return;
  greetPending = { firstEver: !bond.lastDay, gap: v.gap };
  bond = v.bond;
  saveToduBond(bond).catch(() => {});
};
// 오늘 이미 한 알림·경고, 일정마다 마지막으로 본 완료 여부(끝나는 순간 칭찬). 앱을 껐다 켜도 이어지게 저장.
let memory: ToduMemory | null = null;
let memoryDay = '';
let memorySaved = '';
let memoryLoading: Promise<void> | null = null;
const loadMemory = () => (memoryLoading ??= loadToduMemory().then((raw) => { memoryDay = dayKey(new Date()); memory = parseToduMemory(raw, memoryDay); memorySaved = raw ?? ''; }, () => { memoryDay = dayKey(new Date()); memory = parseToduMemory(null, memoryDay); }));
const rememberNow = () => {
  if (!memory) return;
  const json = toduMemoryJson(memory, memoryDay);
  if (json !== memorySaved) { memorySaved = json; saveToduMemory(json).catch(() => {}); }
};

// groundFromBottom: 다 내려간 탭 바일 때의 땅(부모 아래에서). lift: 지금 땅까지 올리는 값(탭 바 움직임과 같이 감).
export function ToduRoamer({ groundFromBottom, hidden, lift, link }: { groundFromBottom: number; hidden: boolean; lift: Animated.AnimatedInterpolation<number>; link: ToduTalkLink }) {
  const { home, plans, prefs, say, tomorrow } = useToduStore();
  // 뒤에 글·그림이 깔려 있거나 바닥을 떠나 화면 위에 있으면 반투명(집혀 있을 땐 또렷하게)
  const behind = useContentBehind();
  const [fade] = useState(() => new Animated.Value(1));
  const reduceMotion = useReducedMotion();
  const { height: windowHeight } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const [pose, setPose] = useState<Pose>({ dir: 1, elev: 0, frame: 0, mode: 'sit', tilt: 0, x: savedX });
  const [bubble, setBubble] = useState<string | null>(null);
  // 중요한 말(일정 알림·날씨 경고)은 진한 말풍선으로 오래, 스크롤·수다에 가려지지 않게
  const [urgent, setUrgent] = useState(false);
  const urgentRef = useRef(false);
  // 고르는 대화: 토두를 한 번 누르면 열리고, 말풍선 밖을 누르면 끝남
  const [talk, setTalk] = useState<Talk | null>(null);
  const talkRef = useRef(false);
  const ownTouch = useRef(false); // 방금 누른 곳이 토두나 대화 말풍선인지
  useEffect(() => { talkRef.current = talk !== null; }, [talk]);
  useEffect(() => {
    if (!talk) return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { setTalk(null); return true; });
    return () => back.remove();
  }, [talk]);
  const [cue, setCue] = useState<ToduCueSignal>();
  const [hour, setHour] = useState(() => new Date().getHours());
  const [touchedAt, setTouchedAt] = useState(0);
  const [play, setPlay] = useState<Play | null>(null);
  const swatAt = useRef(0);
  const wandDrag = useRef({ px: 0, py: 0, x0: 0, y0: 0 });
  const [wandMovedAt, setWandMovedAt] = useState(0);
  const [bondLv, setBondLv] = useState(() => (bond ? bondLevel(bond) : 0));
  const bump = (next: (b: ToduBond) => ToduBond) => {
    if (!bond) return;
    bond = next(bond);
    saveToduBond(bond).catch(() => {});
    setBondLv(bondLevel(bond));
  };
  useEffect(() => {
    bondLoading ??= loadToduBond().then((b) => { bond = b; visitToday(); });
    let alive = true;
    bondLoading.then(() => { if (alive && bond) setBondLv(bondLevel(bond)); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const followTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const target = useRef(0);
  const sitTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const fleeing = useRef(false); // 뒤에 누를 것이 생겨 급히 비켜 주는 중
  const bubbleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const tapCount = useRef(0);
  const grabRef = useRef({ e0: 0, lastPx: 0, px: 0, py: 0, tilt: 0, x0: 0 });
  const asleep = dayPart(hour) === 'asleep';
  const maxElev = Math.max(0, windowHeight - groundFromBottom - BOX_H - TOP_RESERVE);
  const onGround = pose.mode === 'sit' || pose.mode === 'walk';
  // 처음엔 오른쪽. 바닥에선 화면 폭이 바뀌어(회전 등) 밖으로 나가면 안으로
  const x = Number.isNaN(pose.x) ? width * 0.8 : onGround ? clamp(pose.x, EDGE, width - EDGE) : pose.x;
  useEffect(() => { if (width > 0 && pose.mode === 'sit') savedX = x; }, [pose.mode, width, x]);

  const lastBubbleAt = useRef(0);
  const say_ = (text: string | undefined | null, ms = BUBBLE_MS, important = false) => {
    if (!text) return;
    setTalk(null);
    lastBubbleAt.current = Date.now();
    clearTimeout(bubbleTimer.current);
    urgentRef.current = important;
    setUrgent(important);
    setBubble(nyang(text)); // 무슨 말이든 고양이 말투로
    bubbleTimer.current = setTimeout(() => { urgentRef.current = false; setUrgent(false); setBubble(null); }, important ? URGENT_BUBBLE_MS : ms);
  };
  // 스스로 하는 말은 조용히 모드·글자 입력 중·스크롤 중엔 안 함(누르면 하는 대답은 늘 함)
  const keyboardOpen = useRef(false);
  const quietNow = () => prefs.quiet || keyboardOpen.current || scrolledRecently();
  const chat_ = (text: string | undefined | null, ms = BUBBLE_MS) => { if (!quietNow() && !urgentRef.current && !talkRef.current) say_(text, ms); };
  // 스스로 꺼내는 혼잣말: 예절(mayChat)을 지킬 때만, 한 번 하면 오늘 횟수에 셈
  const mumble_ = (line: () => string | undefined | null) => {
    if (!memory || quietNow() || urgentRef.current || talkRef.current || !mayChat(memory.chats, lastBubbleAt.current, Date.now())) return;
    const text = line();
    if (!text) return;
    memory.chats += 1;
    rememberNow();
    say_(text);
  };
  const bubbleOn = useRef(false);
  useEffect(() => { bubbleOn.current = bubble !== null; }, [bubble]);
  useEffect(() => {
    const hide = () => { setTalk(null); if (urgentRef.current) return; clearTimeout(bubbleTimer.current); setBubble(null); };
    const offScroll = onTabScroll(hide);
    const show = Keyboard.addListener('keyboardDidShow', () => { keyboardOpen.current = true; hide(); });
    const gone = Keyboard.addListener('keyboardDidHide', () => { keyboardOpen.current = false; });
    return () => { offScroll(); show.remove(); gone.remove(); };
  }, []);
  // 뒤 화면을 칸마다 잰 값(안드로이드). 없으면 화면 아래 줄 전체로 어림(behind)
  const [cols, setCols] = useState<number[] | null>(null);
  const bodyLeft = x - TODU_SIT_SIZE * SIT_CENTER;
  const dim = pose.mode !== 'held' && !talk && (pose.elev > 0 || (cols ? coversContent(cols, bodyLeft, bodyLeft + TODU_SIT_SIZE) : behind));
  useEffect(() => {
    Animated.timing(fade, { duration: 220, toValue: dim ? 0.12 : 1, useNativeDriver: true }).start();
  }, [dim, fade]);
  const act = (name: ToduCue, gx?: number, gy?: number) => setCue((c) => ({ at: Date.now(), gx, gy, n: (c?.n ?? 0) + 1, name }));
  // 평소 한마디: 남은 일정 요약과 날씨 한마디를 번갈아. 날씨 한마디는 누를 때마다 다음 문장으로.
  // 혼잣말(mumble)일 땐 일정 요약을 하루 BRIEFS_PER_DAY번까지만(누를 때 대답은 제한 없음)
  const sayIndex = useRef(0);
  const chatLine = (mumble = false) => {
    const brief = mumble && (memory?.briefs ?? BRIEFS_PER_DAY) >= BRIEFS_PER_DAY ? null : planBrief(plans, new Date());
    if (brief && tapCount.current++ % 2 === 0) {
      if (mumble && memory) memory.briefs += 1;
      return brief;
    }
    const lines = say?.lines ?? [];
    return lines.length ? lines[sayIndex.current++ % lines.length] : say?.line ?? brief;
  };

  // 시간대가 바뀌는지, 일정 30분 전인지 30초마다 확인(앱이 앞에 있을 때만). 걷거나 들려 있을 땐 다음에.
  const busy = useRef(false);
  const playRef = useRef<Play | null>(null);
  useEffect(() => { playRef.current = play; }, [play]);
  useEffect(() => { busy.current = pose.mode !== 'sit'; }, [pose.mode]);
  useEffect(() => {
    if (!width) return undefined;
    const check = () => { decide(); rememberNow(); };
    const decide = () => {
      const now = new Date();
      setHour(now.getHours());
      // 저장해 둔 오늘 기억을 불러온 뒤부터 판단(불러오기 전에 알림을 또 하지 않게). 날이 바뀌면 비움.
      if (!memory) { loadMemory().then(check).catch(() => {}); return; }
      if (dayKey(now) !== memoryDay) { memoryDay = dayKey(now); memory = parseToduMemory(null, memoryDay); }
      const { reminded, seen: seenDone, warned } = memory;
      const part = dayPart(now.getHours());
      // 조용해야 할 땐 알림을 미뤄 다음 확인(30초 뒤) 때 다시 봄
      const live = withClock(plans, now);
      // 조용히 모드에선 끝난 일정을 그냥 넘김(나중에 지난 칭찬이 몰려 나오지 않게)
      visitToday();
      if (prefs.quiet) { if (justFinished(live, seenDone)) bump(finishBond); greetPending = null; return; }
      // 걷거나 스크롤·입력 중이면 칭찬·알림을 다음 확인(30초 뒤)으로 미룸
      // 다른 말풍선이 떠 있어도 다음 확인으로 미룸(말이 말을 덮지 않게)
      if (busy.current || bubbleOn.current || talkRef.current || keyboardOpen.current || scrolledRecently()) return;
      const finished = justFinished(live, seenDone);
      const reminder = dueReminder(live, now, reminded);
      if (reminder) {
        reminded.add(reminder.id);
        act('call');
        say_(reminder.line, LONG_BUBBLE_MS, true);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        return;
      }
      if (finished) {
        bump(finishBond);
        act('happy');
        say_(praiseLine(finished), LONG_BUBBLE_MS);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        return;
      }
      const warning = outdoorWarning(live, now, warned);
      if (warning) {
        warned.add(warning.id);
        act('call');
        say_(warning.line, LONG_BUBBLE_MS, true);
        return;
      }
      if (greetPending && part !== 'asleep') {
        const g = greetPending;
        greetPending = null;
        act(part === 'morning' ? 'stretch' : 'happy');
        say_(greetLine(now.getHours(), g.gap, g.firstEver), LONG_BUBBLE_MS);
        // 아침엔 인사 다음에 하루 요약
        if (part === 'morning') followTimer.current = setTimeout(() => {
          if (!keyboardOpen.current && !talkRef.current && !scrolledRecently()) say_(planBrief(plans, now) ?? say?.line, LONG_BUBBLE_MS);
        }, LONG_BUBBLE_MS + 300);
        return;
      }
      // 저녁(18시~)엔 하루 한 번 내일 첫 일정 예고
      const preview = now.getHours() >= 18 && !memory.previewed ? tomorrowBrief(tomorrow) : null;
      if (preview) {
        memory.previewed = true;
        act('call');
        say_(preview, LONG_BUBBLE_MS);
      }
    };
    const first = setTimeout(check, 1200);
    let interval: ReturnType<typeof setInterval> | undefined = setInterval(check, CHECK_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      clearInterval(interval);
      interval = undefined;
      if (state === 'active') { check(); interval = setInterval(check, CHECK_MS); }
    });
    return () => { clearTimeout(first); clearInterval(interval); subscription.remove(); };
  }, [plans, prefs.quiet, say, tomorrow, width]);

  // 탭 바가 다시 올라와 땅이 솟으면 깡충
  const wasHidden = useRef(hidden);
  useEffect(() => {
    if (wasHidden.current && !hidden && !asleep && pose.mode === 'sit') act('hop');
    wasHidden.current = hidden;
  }, [asleep, hidden, pose.mode]);

  // 앉아 쉬다가 → 다음 자리로 걷기. 자는 시간엔 가만히. 앱이 뒤로 가면 멈춤.
  useEffect(() => {
    if (!width || reduceMotion || pose.mode !== 'sit' || asleep || play || talk) return undefined;
    const schedule = () => {
      clearTimeout(sitTimer.current);
      sitTimer.current = setTimeout(() => {
        if (!urgentRef.current) setBubble(null);
        const next = pickWalkTarget(x, width);
        target.current = (cols && nearestEmptyX(next, cols, width, TODU_SIT_SIZE * SIT_CENTER + SPOT_PAD, TODU_SIT_SIZE + SPOT_PAD * 2)) ?? next;
        setPose((p) => ({ ...p, dir: target.current > x ? 1 : -1, frame: 0, mode: 'walk', x }));
      }, sitSeconds() * 1000);
    };
    if (AppState.currentState === 'active') schedule();
    const subscription = AppState.addEventListener('change', (state) => (state === 'active' ? schedule() : clearTimeout(sitTimer.current)));
    return () => { clearTimeout(sitTimer.current); subscription.remove(); };
  }, [asleep, cols, play, pose.mode, reduceMotion, talk, touchedAt, width, x]);

  // 2초마다(스크롤이 멈추면 바로) 토두 뒤를 재고, 앉아 있는데 글·그림을 가리면 가까운 빈 자리로 옮겨 감
  const boardRef = useRef<ComponentRef<typeof View>>(null);
  const live = useRef({ mode: pose.mode, width, x });
  const colsRef = useRef<number[] | null>(null);
  const asleepRef = useRef(asleep);
  useEffect(() => { asleepRef.current = asleep; }, [asleep]);
  // 손가락·스크롤·앱 일에 반응: 누른 곳을 쳐다보고, 가까운 바닥 빈 곳을 누르면 그리로 걸어옴. 일정 추가엔 폴짝, 새로고침엔 깜짝.
  useEffect(() => onTodu((event) => {
    if (event.kind === 'touch') {
      const own = ownTouch.current;
      ownTouch.current = false;
      if (own) return;
      if (talkRef.current) { setTalk(null); return; }
    }
    const n = live.current;
    if (asleepRef.current || reduceMotion || playRef.current || n.mode !== 'sit') return;
    if (event.kind === 'eventAdded') { act('happy'); return; }
    if (event.kind === 'refresh') { act('hop'); return; }
    boardRef.current?.measureInWindow((bx, by, _bw, bh) => {
      const ground = by + bh, catX = bx + n.x, catY = ground - SIT_H * 0.7;
      if (Math.abs(event.x - catX) < TODU_SIT_SIZE * 0.6 && event.y > ground - SIT_H - 10) return; // 토두를 누른 건 ToduCat이 따로 처리
      const spot = event.x - bx, back = TODU_SIT_SIZE * SIT_CENTER, c = colsRef.current;
      if (event.y > ground - BOX_H * 1.5 && event.y < ground && Math.abs(spot - n.x) > COL_DP * 2 && Math.abs(spot - n.x) < 170 && c && !coversContent(c, spot - back, spot - back + TODU_SIT_SIZE)) {
        target.current = spot;
        setPose((p) => (p.mode === 'sit' ? { ...p, dir: spot > n.x ? 1 : -1, frame: 0, mode: 'walk', x: n.x } : p));
        return;
      }
      act('look', Math.sign(event.x - catX) * Math.max(0.5, Math.abs(event.x - catX) / 100), (event.y - catY) / 200);
    });
  }), [reduceMotion]);
  useEffect(() => onTabScrollDirection((dy) => {
    if (!asleepRef.current && !reduceMotion && !playRef.current && live.current.mode === 'sit') act('look', 0, dy > 0 ? -0.8 : 0.8);
  }), [reduceMotion]);
  useEffect(() => { live.current = { mode: pose.mode, width, x }; });
  useEffect(() => {
    if (!width) return undefined;
    let alive = true;
    const scan = () => {
      const tag = findNodeHandle(boardRef.current);
      const l = live.current;
      if (!tag || AppState.currentState !== 'active' || (l.mode !== 'sit' && l.mode !== 'walk')) return;
      Promise.all([scanBehind(tag, BOX_H, COL_DP), clickablesBehind(tag, BOX_H)]).then(([raw, spans]) => {
        if (!alive || !raw) return;
        const press = spans ?? [];
        // 누를 것(버튼·줄)이 있는 칸은 가득 찬 칸으로 쳐서 그 위엔 앉지 않음
        const c = press.length ? markSpans(raw, press) : raw;
        setCols(c);
        colsRef.current = c;
        const n = live.current;
        if (n.mode !== 'sit' || playRef.current || talkRef.current || scrolledRecently()) return;
        const back = TODU_SIT_SIZE * SIT_CENTER;
        // 뒤에 누를 것이 생기면 깜짝 놀라(폴짝) 급히 빈 자리로 뛰어 비켜 줌. 빈 자리가 없으면 누를 것만 피함.
        if (overlapsSpans(press, n.x - back, n.x - back + TODU_SIT_SIZE)) {
          const fit = TODU_SIT_SIZE + SPOT_PAD * 2;
          const spot = nearestEmptyX(n.x, c, n.width, back + SPOT_PAD, fit) ?? nearestClearX(n.x, press, n.width, back + SPOT_PAD, fit);
          if (spot === null || Math.abs(spot - n.x) < COL_DP * 2) return;
          if (reduceMotion) { setPose((p) => (p.mode === 'sit' ? { ...p, x: spot } : p)); return; }
          act('hop');
          setTimeout(() => {
            if (!alive || live.current.mode !== 'sit') return;
            fleeing.current = true;
            target.current = spot;
            // 처음 켰을 땐 pose.x가 NaN이라 지금 자리를 꼭 넣음(안 넣으면 제자리걸음이 안 끝남)
            const from = live.current.x;
            setPose((p) => (p.mode === 'sit' ? { ...p, dir: spot > from ? 1 : -1, frame: 0, mode: 'walk', x: from } : p));
          }, FLEE_DELAY_MS);
          return;
        }
        if (reduceMotion) return;
        if (!coversContent(c, n.x - back, n.x - back + TODU_SIT_SIZE)) return;
        let spot = nearestEmptyX(n.x, c, n.width, back + SPOT_PAD, TODU_SIT_SIZE + SPOT_PAD * 2);
        if (spot === null) {
          // 빈 자리가 없으면 덜 가리는 곳으로. 지금보다 확실히(40% 넘게) 덜 가릴 때만 옮겨서 2초마다 왔다 갔다 하지 않게
          const alt = leastBusyX(n.x, c, n.width, back, TODU_SIT_SIZE);
          if (alt.cost < busyAmount(c, n.x - back, n.x - back + TODU_SIT_SIZE) * 0.6) spot = alt.x;
        }
        if (spot === null || Math.abs(spot - n.x) < COL_DP * 2) return;
        target.current = spot;
        setPose((p) => (p.mode === 'sit' ? { ...p, dir: spot > n.x ? 1 : -1, frame: 0, mode: 'walk', x: n.x } : p));
      }).catch(() => {});
    };
    let settle: ReturnType<typeof setTimeout> | undefined;
    const offScroll = onTabScroll(() => { clearTimeout(settle); settle = setTimeout(scan, 900); });
    const first = setTimeout(scan, 600);
    const interval = setInterval(scan, SCAN_MS);
    return () => { alive = false; clearTimeout(first); clearTimeout(settle); clearInterval(interval); offScroll(); };
  }, [reduceMotion, width]);

  // 낚싯대를 한동안 안 움직이면 치움(쫓아가는 동안은 기다림)
  useEffect(() => {
    if (play?.kind !== 'wand' || pose.mode === 'walk') return undefined;
    const timer = setTimeout(() => { setPlay(null); chat_('재밌었어요!'); }, WAND_IDLE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play?.kind, pose.mode, wandMovedAt]);
  // 깃털이 멀면 쫓아가고(앉아 있을 때만 출발), 가까우면 앞발로 탁
  const chase = (catX: number) => {
    const w = playRef.current;
    if (w?.kind !== 'wand') return;
    if (Math.abs(w.x - catX) > REACH) {
      setPose((p) => {
        // 이미 그쪽으로 걷는 중이면 목표만 깃털로 옮김
        if (p.mode === 'walk' && Math.sign(w.x - p.x) === p.dir) target.current = w.x;
        if (p.mode !== 'sit') return p;
        target.current = w.x;
        return { ...p, dir: w.x > catX ? 1 : -1, frame: 0, mode: 'walk', x: catX };
      });
    } else if (Date.now() - swatAt.current > 700) {
      swatAt.current = Date.now();
      act('hop');
    }
  };

  // 간식은 한동안 안 먹이면 치움
  useEffect(() => {
    if (play?.kind !== 'snack') return undefined;
    const timer = setTimeout(() => setPlay(null), SNACK_MS);
    return () => clearTimeout(timer);
  }, [play?.kind]);

  // 걷기·떨어지기는 1초에 30번 자리 옮김
  useEffect(() => {
    if (pose.mode !== 'walk' && pose.mode !== 'fall') return undefined;
    const mode = pose.mode;
    let raf = 0;
    let last = 0;
    let t = 0;
    let px = pose.x;
    let elev = pose.elev;
    let speed = 0;
    let step = 0;
    let drawnAt = -1;
    let tilt = pose.tilt;
    const dir = pose.dir;
    const landX = clamp(px, EDGE, width - EDGE);
    const tick = (now: number) => {
      const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
      last = now;
      t += dt;
      if (mode === 'walk') {
        // 낚싯대를 쫓을 땐 종종걸음으로 빠르게
        const rush = playRef.current?.kind === 'wand' ? CHASE_RUSH : fleeing.current ? FLEE_RUSH : 1;
        px += dir * TODU_WALK_SPEED * rush * dt;
        savedX = px;
        if ((px - target.current) * dir >= 0) {
          setPose((p) => ({ ...p, frame: 0, mode: 'sit', x: target.current }));
          const fled = fleeing.current;
          fleeing.current = false;
          // 다 걸어서 앉으면 가끔 스스로 한마디(놀이 중·급히 비켜 준 뒤엔 안 함)
          if (playRef.current?.kind === 'wand') setTimeout(() => chase(target.current), 120);
          else if (!fled && !playRef.current && Math.random() < SAY_CHANCE) mumble_(() => chatLine(true));
          return;
        }
        step += dt * TODU_WALK_FPS * rush;
        // 자리 계산은 매 화면마다, 다시 그리기는 1초에 30번까지만(배터리)
        if (t - drawnAt >= 1 / 30 - 0.004) { drawnAt = t; setPose((p) => ({ ...p, frame: Math.floor(step) % TODU_WALK_FRAMES.length, x: px })); }
      } else {
        // 떨어지며 바닥에서 설 수 있는 자리로 조금씩 옮김
        const s = fallStep(elev, speed, dt);
        elev = s.elev;
        speed = s.speed;
        px += (landX - px) * Math.min(1, dt * 8);
        if (s.landed) {
          setPose((p) => ({ ...p, elev: 0, mode: 'sit', tilt: 0, x: landX }));
          act('land');
          if (Math.random() < 0.5) chat_(pick(TOUCH_LINES.land));
          return;
        }
        // 떨어지기는 1초도 안 걸려서 매 화면 그림(부드럽게)
        tilt *= Math.exp(-dt * 7);
        setPose((p) => ({ ...p, elev, tilt, x: px }));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // 움직임을 시작할 때의 자리·방향만 쓰고, 움직이는 동안 바뀌는 pose로 다시 시작하지 않음
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pose.mode]);

  useEffect(() => () => { clearTimeout(bubbleTimer.current); clearTimeout(followTimer.current); }, []);

  const onTouched = (kind: ToduTouch) => {
    setTouchedAt(Date.now());
    bump((b) => touchBond(b, dayKey(new Date())));
    if (asleep) { say_('음냐… 조금만 더 잘래요'); return; }
    if (kind === 'tap') {
      if (talk) { setTalk(null); return; }
      // 일정 알림·날씨 경고가 떠 있을 때 누르면 바로 그 일정 이야기로
      const step = urgentRef.current ? 'plans' : 'start';
      clearTimeout(bubbleTimer.current);
      urgentRef.current = false;
      setUrgent(false);
      setBubble(null);
      setTalk({ step });
      return;
    }
    const today = dayKey(new Date());
    if (!play && !reduceMotion && kind === 'double' && Math.random() < WAND_CHANCE) {
      // 낚싯대 등장: 토두 옆 빈 쪽에
      const side = x < width / 2 ? 1 : -1;
      setPlay({ kind: 'wand', x: clamp(x + side * 110, EDGE, width - EDGE), y: 70 });
      setWandMovedAt(Date.now());
      say_(pick(['같이 놀자냥!', '그거 흔들어 줘요!']));
      return;
    }
    if (!play && kind === 'pet' && bond && canFeed(bond, today) && Math.random() < SNACK_CHANCE) {
      setPlay({ kind: 'snack', x: snackX(x, width) });
      say_('배고파요… 그거 주면 안 돼요?');
      return;
    }
    say_(pick(TOUCH_LINES[kind]));
  };

  // 대화에서 하나 고름
  const now = new Date();
  const todayPlans = syncPlans(plans, link.events);
  const talkTarget = talk?.before ? todayPlans.find((p) => p.id === talk.before?.id) : talkPlan(todayPlans, now);
  const talkNow = talk ? toduTalk(talk.step, {
    badNow: say?.mood === 'rain' || say?.mood === 'snow' || say?.mood === 'thunder',
    facts: say?.facts ?? {},
    now,
    outfit: home.outfit,
    outing: home.outing,
    plans: todayPlans,
    target: talkTarget,
    tomorrow,
  }) : null;
  const choose = ({ action, step }: ToduChoice) => {
    if (step) { setTalk({ step }); return; }
    if (action === 'move') {
      const event = link.events.find((item) => item.id === talkTarget?.id);
      if (!event || !talkTarget?.move) { setTalk({ step: 'moveFailed' }); return; }
      link.onUpdateEvent(movedEvent(event, talkTarget.move));
      act('happy');
      setTalk({ before: event, step: 'moved' });
      return;
    }
    if (action === 'undo' && talk?.before) { link.onUpdateEvent(talk.before); setTalk({ step: 'undone' }); return; }
    setTalk(null);
    if (action === 'addPlan' || action === 'openOutfit' || action === 'openPlaces') link.onOpen(action);
  };

  // 낚싯대 깃털 끌기
  const wandTouch = {
    onMoveShouldSetResponder: () => true,
    onResponderGrant: (e: GestureResponderEvent) => {
      if (play?.kind !== 'wand') return;
      wandDrag.current = { px: e.nativeEvent.pageX, py: e.nativeEvent.pageY, x0: play.x, y0: play.y };
      setWandMovedAt(Date.now());
    },
    onResponderMove: (e: GestureResponderEvent) => {
      const d = wandDrag.current;
      const next: Play = { kind: 'wand', x: clamp(d.x0 + e.nativeEvent.pageX - d.px, EDGE, width - EDGE), y: clamp(d.y0 - (e.nativeEvent.pageY - d.py), 24, 150) };
      playRef.current = next;
      setPlay(next);
      setWandMovedAt(Date.now());
      chase(x);
    },
    onResponderTerminationRequest: () => false,
    onStartShouldSetResponder: () => true,
  };
  // 간식 주기: 냠냠
  const feed = () => {
    setPlay(null);
    act('happy');
    say_(pick(['냠냠! 고마워요', '맛있어요! 최고예요']));
    bump((b) => feedBond(b, dayKey(new Date())));
  };

  // 몸통·꼬리를 잡고 끌기: 손가락 따라 옮기고, 좌우로 흔들면 그쪽으로 기울어 대롱대롱
  const grab: ToduGrab = {
    end: () => {
      // 놓으면 바로 떨어짐(떨어지며 바닥에 설 자리로 옮겨 가고, 흔들던 기울기도 천천히 폄)
      setPose((p) => ({ ...p, mode: 'fall' }));
    },
    move: (pageX, pageY) => {
      const g = grabRef.current;
      g.tilt = g.tilt * 0.6 + clamp((pageX - g.lastPx) * 2.2, -22, 22) * 0.4;
      g.lastPx = pageX;
      setPose((p) => ({ ...p, elev: clamp(g.e0 - (pageY - g.py), 0, maxElev + TOP_RESERVE / 2), tilt: g.tilt, x: g.x0 + (pageX - g.px) }));
    },
    start: (pageX, pageY, localX, localY) => {
      // 목덜미를 손가락 밑으로 옮겨 잡음(바닥 아래로는 안 감)
      grabRef.current = { e0: pose.elev - (localY - SCRUFF_Y), lastPx: pageX, px: pageX, py: pageY, tilt: 0, x0: x + (localX - SCRUFF_X) };
      clearTimeout(sitTimer.current);
      // 걷다가 잡히면 그 걷기는 끝: 비켜 주기(3배 빠르기)가 다음 걷기로 넘어가지 않게
      fleeing.current = false;
      // 들 때는 말 없이(사용자 결정)
      setPose((p) => ({ ...p, elev: Math.max(0, grabRef.current.e0), mode: 'held', x: grabRef.current.x0 }));
    },
  };

  const accent = say?.accent ?? accentTone;
  const tone = currentAccent(); // 말풍선은 지금 날씨 테마 색
  // 말풍선이 화면 끝에 밀리면 그쪽으로 붙이고, 꼬리는 늘 토두 머리 위를 가리킴
  const bubbleLeft = clamp(x - BUBBLE_W / 2, 8, width - BUBBLE_W - 8);
  const tailX = clamp(x - bubbleLeft, 16, BUBBLE_W - 16);
  const bubbleAlign = x - BUBBLE_W / 2 < 8 ? 'flex-start' : x + BUBBLE_W / 2 > width - 8 ? 'flex-end' : 'center';
  const talkLeft = clamp(x - TALK_W / 2, 8, width - TALK_W - 8);
  const walkFrame = TODU_WALK_FRAMES[pose.frame];
  const walkProps = (say?.props ?? []).flatMap((name) => TODU_WALK_PROPS[name]);
  return (
    // 위로 올라가도 손이 닿도록 화면 높이만큼 큰 판(빈 곳은 터치를 아래로 넘김)
    <Animated.View
      collapsable={false}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      ref={boardRef}
      pointerEvents="box-none"
      style={{ bottom: groundFromBottom, height: windowHeight, left: 0, position: 'absolute', right: 0, transform: [{ translateY: lift }], zIndex: 5 }}
    >
      {width > 0 && talkNow ? (
        <ToduTalkBubble
          bottom={pose.elev + BOX_H + 2 + (say?.props.includes('umbrella') ? UMBRELLA_H : 0)}
          choices={talkNow.choices}
          left={talkLeft}
          onChoose={choose}
          onTouch={() => { ownTouch.current = true; }}
          say={talkNow.say}
          tailX={clamp(x - talkLeft, 16, TALK_W - 16)}
        />
      ) : null}
      {width > 0 && bubble && !talk ? (
        <View pointerEvents="none" style={{ alignItems: bubbleAlign, bottom: pose.elev + BOX_H + 2 + (say?.props.includes('umbrella') ? UMBRELLA_H : 0), left: bubbleLeft, position: 'absolute', width: BUBBLE_W }}>
          <Text numberOfLines={urgent ? 3 : 2} style={[styles.toduBubble, urgent ? { backgroundColor: tone.blueText, borderColor: tone.blueText, color: '#FFFFFF' } : { backgroundColor: tone.blueSoft, borderColor: tone.blueLine, color: tone.blueText }]}>
            {bubble}
          </Text>
          {/* 말풍선 꼬리: 토두 쪽을 가리키는 작은 세모 */}
          <View style={[styles.toduBubbleTail, { alignSelf: 'flex-start', borderTopColor: urgent ? tone.blueText : tone.blueLine, marginLeft: tailX - 6 }]} />
        </View>
      ) : null}
      {width > 0 && play?.kind === 'snack' ? (
        <View accessibilityLabel="토두에게 간식 주기" accessibilityRole="button" hitSlop={14} onStartShouldSetResponder={() => true} onResponderRelease={feed} style={{ bottom: 0, left: play.x - 18, position: 'absolute' }}>
          <Snack accent={accent} />
        </View>
      ) : null}
      {width > 0 && play?.kind === 'wand' ? (
        <View accessibilityLabel="토두 낚싯대" {...wandTouch} style={{ bottom: play.y, height: WAND_H, left: play.x - WAND_W / 2, position: 'absolute', width: WAND_W }}>
          <Wand accent={accent} />
        </View>
      ) : null}
      {/* 고양이만 흐리게(말풍선은 또렷하게) */}
      <Animated.View pointerEvents="box-none" style={{ bottom: 0, left: 0, opacity: fade, position: 'absolute', right: 0, top: 0 }}>
      {width > 0 && pose.mode !== 'walk' ? (
        <View onTouchStart={() => { ownTouch.current = true; }} style={{ bottom: pose.elev, left: x - TODU_SIT_SIZE * SIT_CENTER, position: 'absolute', transform: [{ rotate: `${pose.tilt}deg` }], transformOrigin: pose.mode === 'held' ? `${SCRUFF_X}px ${SCRUFF_Y}px` : 'center' }}>
          <ToduCat accent={accent} animate={!reduceMotion} asleep={asleep} color={TODU_INK} cue={cue} grab={grab} mood={say?.mood ?? 'clear'} bond={bondLv} onTouched={onTouched} props={say?.props} size={TODU_SIT_SIZE} />
        </View>
      ) : null}
      {width > 0 && pose.mode === 'walk' ? (
        <View
          pointerEvents="none"
          style={{ bottom: -WB.maxY * TODU_WALK_SCALE - TODU_WALK_BOB[pose.frame], left: x - (pose.dir > 0 ? -WB.minX : WB.maxX) * TODU_WALK_SCALE, position: 'absolute' }}
        >
          <Svg height={WALK_SVG_H} viewBox={`${WB.minX} ${WALK_TOP} ${WB.maxX - WB.minX} ${WB.maxY - WALK_TOP}`} width={WALK_W}>
            {/* 왼쪽으로 걸을 땐 좌우를 뒤집음(원점=몸 가운데 기준) */}
            <G transform={pose.dir > 0 ? undefined : `translate(${WB.minX + WB.maxX} 0) scale(-1 1)`}>
              {walkProps.filter((p) => p.layer === 'back').map((p, i) => <PropPath accent={accent} key={`b${i}`} shape={p} transform={walkPropMove(p, pose.frame)} />)}
              <Path d={walkFrame.blue} fill={accent} fillRule="evenodd" />
              <Path d={walkFrame.white} fill="#FFFFFF" fillRule="evenodd" />
              <Path d={walkFrame.peach} fill={TODU_PEACH} fillRule="evenodd" />
              <Path d={walkFrame.ink} fill={TODU_INK} fillRule="evenodd" />
              {walkProps.filter((p) => p.layer === 'front').map((p, i) => <PropPath accent={accent} key={`f${i}`} shape={p} transform={walkPropMove(p, pose.frame)} />)}
            </G>
          </Svg>
        </View>
      ) : null}
      </Animated.View>
    </Animated.View>
  );
}

// 걷는 소품 흔들기: 걸음마다 부채는 좌우로, 혀는 위아래로
function walkPropMove(part: ToduWalkPropPart, frame: number) {
  const s = frame % 2 ? 1 : -1;
  if (part.swing) return `rotate(${part.swing[2] * s} ${part.swing[0]} ${part.swing[1]})`;
  if (part.pant) return `translate(0 ${part.pant * (frame % 2)})`;
  return undefined;
}

// 간식(생선): 토두와 같은 손그림체(검은 선 + 테마색 면)
function Snack({ accent }: { accent: string }) {
  return (
    <Svg height={24} viewBox="0 0 36 24" width={36}>
      <Path d="M27 12 L34 6 Q35 12 34 18 Z" fill={accent} stroke={TODU_INK} strokeLinejoin="round" strokeWidth={2} />
      <Path d="M3 12 C8 3 20 2 27 12 C20 21 8 21 3 12 Z" fill={accent} stroke={TODU_INK} strokeLinejoin="round" strokeWidth={2} />
      <Path d="M15 7 Q18 12 15 17" fill="none" stroke="#FFFFFF" strokeLinecap="round" strokeWidth={2} />
      <Path d="M9 10.2 a1.6 1.6 0 1 0 0.01 0 Z" fill={TODU_INK} />
    </Svg>
  );
}

// 낚싯대 끝: 위에서 내려온 줄 + 깃털 뭉치(아래쪽이 깃털, 손으로 끄는 곳)
function Wand({ accent }: { accent: string }) {
  return (
    <Svg height={WAND_H} pointerEvents="none" viewBox={`0 0 ${WAND_W} ${WAND_H}`} width={WAND_W}>
      <Path d="M24 0 Q28 30 24 58" fill="none" stroke={TODU_INK} strokeLinecap="round" strokeWidth={1.8} />
      <Path d="M24 58 Q12 66 13 84 Q22 74 24 58 Z" fill={accent} stroke={TODU_INK} strokeLinejoin="round" strokeWidth={2} />
      <Path d="M24 58 Q36 66 35 84 Q26 74 24 58 Z" fill={TODU_PEACH} stroke={TODU_INK} strokeLinejoin="round" strokeWidth={2} />
      <Path d="M24 58 Q19 74 24 92 Q29 74 24 58 Z" fill="#FFFFFF" stroke={TODU_INK} strokeLinejoin="round" strokeWidth={2} />
      <Path d="M24 55 a4 4 0 1 0 0.01 0 Z" fill={TODU_INK} />
    </Svg>
  );
}
