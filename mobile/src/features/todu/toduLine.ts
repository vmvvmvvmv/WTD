// 토두(홈 배너의 고양이 친구)의 모습과 한마디. 문장은 앱 안에 미리 만들어 두고 날씨·시간으로 고른다(AI 호출 없음).
// 말투: 장난스러운 고양이, 해요체, 한 줄.
import type { WeatherScene } from '../../theme/weatherTheme';

export type ToduMood = WeatherScene | 'wind' | 'thunder';

// 배너 날씨 효과(motion)가 천둥·바람이면 그 모습, 아니면 배너 장면 그대로. 밤 바람은 밤 모습으로 둔다.
export function toduMood(scene: WeatherScene, motion?: string): ToduMood {
  if (motion === 'thunder') return 'thunder';
  if (motion === 'wind' && (scene === 'clear' || scene === 'cloudy')) return 'wind';
  return scene;
}

const LINES: Record<ToduMood, readonly string[]> = {
  clear: ['햇살 좋아요. 저는 창가에서 뒹굴래요', '산책하기 좋은 날이에요. 같이 나가자냥!', '하늘이 맑아서 꼬리가 절로 살랑거린다냥'],
  cloudy: ['구름 많은 날이에요. 해님은 숨바꼭질 중!', '하늘은 흐려도 제 기분은 맑아요', '흐린 날엔 따뜻한 차 한 잔 어때요?'],
  night: ['오늘도 수고했어요. 저는 먼저 졸래요', '별이 떴어요. 내일 일정 한 번 볼까요?', '푹 자야 내일 덜 피곤해요. 하암'],
  nightCloudy: ['구름 낀 밤이에요. 담요 덮고 쉬어요', '밤하늘이 흐려요. 일찍 자도 괜찮아요'],
  rain: ['비 와요! 저는 창가에서 빗소리 들을래요', '우산 꼭 챙겨요. 젖은 발은 싫어요', '빗소리 들으며 쉬기 좋은 날이에요'],
  snow: ['눈 와요! 미끄러우니 천천히 걸어요', '목도리 챙겨요. 제 귀도 시려요', '발은 시려도 눈 구경은 좋아요'],
  wind: ['바람이 세요. 모자 꽉 잡아요!', '수염이 바람에 날려요. 따뜻하게 입어요', '털이 다 헝클어졌어요. 바람 조심해요'],
  thunder: ['천둥이 쳐요! 오늘은 안에 있어요', '깜짝이야! 번개 치면 밖은 피해요', '우르릉! 그칠 때까지 같이 있어요'],
};

// day(그달 며칠)로 문장을 돌려 같은 날엔 같은 문장이 보이게 한다(다시 그릴 때마다 바뀌지 않게).
// rainOutlook은 강수량 칸 문구(예: '오후 3시쯤부터 비가 와요'): 아직 안 오는데 올 예정이면 그걸 먼저 알려 준다.
export function toduLine({ day, hour, mood, rainOutlook }: { day: number; hour: number; mood: ToduMood; rainOutlook?: string }) {
  if (rainOutlook?.includes('부터') && mood !== 'rain' && mood !== 'snow' && mood !== 'thunder') return `${rainOutlook}. 우산 챙겨요!`;
  if ((mood === 'night' || mood === 'nightCloudy') && hour >= 3 && hour < 7) return '아직 깜깜해요. 조금 더 자도 돼요';
  const lines = LINES[mood];
  return lines[day % lines.length];
}

export type ToduFacts = { now?: string; rain?: string; tomorrow?: string };
// 날씨 사실 한 줄씩: 지금 기온(어제와 비교)·내일 기온·비 소식
export function toduFacts({ now, rainOutlook, tomorrow = [], yesterday }: { now?: number; rainOutlook?: string; tomorrow?: readonly number[]; yesterday?: number }): ToduFacts {
  const facts: ToduFacts = {};
  if (now !== undefined) {
    const diff = yesterday === undefined ? null : Math.round(now - yesterday);
    const compare = diff === null ? '' : diff === 0 ? '. 어제랑 비슷해요' : `. 어제보다 ${Math.abs(diff)}° ${diff > 0 ? '따뜻해요' : '추워요'}`;
    facts.now = `지금 ${Math.round(now)}°예요${compare}`;
  }
  if (tomorrow.length) {
    const low = Math.round(Math.min(...tomorrow));
    const high = Math.round(Math.max(...tomorrow));
    facts.tomorrow = `내일은 ${low}~${high}°래요${high <= 5 ? '. 목도리 챙겨요' : ''}`;
  }
  if (rainOutlook) facts.rain = rainOutlook;
  return facts;
}

// 토두가 돌아가며 하는 날씨 한마디: 날씨 사실, 그다음 기분 문장들.
export const toduTapLines = (mood: ToduMood, { now, rain, tomorrow }: ToduFacts) =>
  [...[now, tomorrow, rain].filter((line) => line !== undefined), ...LINES[mood]];
