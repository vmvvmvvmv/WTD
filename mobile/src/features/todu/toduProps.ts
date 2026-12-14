// 날씨 소품: 앉은 토두 그림 좌표(TODU_ART와 같은 칸)에 손그림체로 그린 모양.
// 고양이 그림과 같이 점마다 휘어서(toduMotion) 고개를 돌리거나 매달려도 붙어 다닌다.
// 밑그림 미리보기: docs/agent-character/todu-props.png
// - layer: back=고양이 뒤, front=고양이 앞
// - fill: accent(날씨 강조색)·white·peach·ink·none, stroke: 검은 선 굵기(기본 20), line: 선 색을 흰색으로
// - follow: head=머리와 같이, body=몸에 붙음(꼬리 흔들림 안 받음)
// - swing: [회전축 x, y, 각도(라디안), 빠르기] 부채질, pant: 위아래로 헐떡이는 폭
export type ToduPropName = 'umbrella' | 'scarf' | 'mask' | 'fan' | 'tongue';
export type ToduPropPart = {
  d: string;
  fill: 'accent' | 'white' | 'peach' | 'ink' | 'none';
  follow?: 'head' | 'body';
  layer: 'back' | 'front';
  line?: 'white';
  pant?: number;
  stroke?: number;
  swing?: readonly [number, number, number, number];
};

// 동그라미(곡선 4개, 경로 읽기가 M/C/L/Q/Z만 알아서 호 대신)
const circle = (cx: number, cy: number, r: number) => {
  const k = r * 0.5523;
  return `M${cx + r} ${cy} C${cx + r} ${cy + k} ${cx + k} ${cy + r} ${cx} ${cy + r} C${cx - k} ${cy + r} ${cx - r} ${cy + k} ${cx - r} ${cy} `
    + `C${cx - r} ${cy - k} ${cx - k} ${cy - r} ${cx} ${cy - r} C${cx + k} ${cy - r} ${cx + r} ${cy - k} ${cx + r} ${cy} Z`;
};

const FAN_SWING = [786, 948, 0.28, 9] as const;

export const TODU_PROPS: Record<ToduPropName, readonly ToduPropPart[]> = {
  // 비: 머리 위 우산(살대는 고양이 뒤로 숨음)
  umbrella: [
    { d: 'M580 60 L580 600', fill: 'none', follow: 'head', layer: 'back', stroke: 22 },
    { d: 'M170 96 C190 -110 360 -178 580 -182 C800 -178 970 -110 990 96 Q888 40 785 96 Q682 40 580 96 Q478 40 375 96 Q272 40 170 96 Z', fill: 'accent', follow: 'head', layer: 'front' },
    { d: 'M580 -182 C470 -120 400 -20 375 96 M580 -182 L580 96 M580 -182 C690 -120 760 -20 785 96', fill: 'none', follow: 'head', layer: 'front', stroke: 14 },
    { d: circle(580, -186, 24), fill: 'ink', follow: 'head', layer: 'front' },
  ],
  // 추움: 목도리(줄무늬 + 늘어진 끝)
  scarf: [
    { d: 'M262 690 Q490 800 728 690 Q760 735 742 786 Q490 892 246 786 Q226 735 262 690 Z', fill: 'accent', layer: 'front' },
    { d: 'M598 806 Q650 800 704 782 Q724 870 732 968 Q684 986 636 982 Q622 890 598 806 Z', fill: 'accent', follow: 'body', layer: 'front' },
    { d: 'M372 744 L362 836 M560 752 L566 848 M612 880 L716 862', fill: 'none', layer: 'front', line: 'white', stroke: 26 },
    { d: 'M650 984 L646 1018 M684 984 L686 1018 M718 974 L726 1006', fill: 'none', follow: 'body', layer: 'front', stroke: 12 },
  ],
  // 미세먼지: 입 가리개(끈은 볼 위로 귀 쪽까지)
  mask: [
    { d: 'M386 548 Q316 520 240 498 M584 548 Q654 520 730 498', fill: 'none', follow: 'head', layer: 'front', stroke: 12 },
    { d: 'M392 522 Q485 498 578 522 Q600 578 578 634 Q485 658 392 634 Q370 578 392 522 Z', fill: 'white', follow: 'head', layer: 'front' },
    { d: 'M406 560 Q485 544 564 560 M406 598 Q485 614 564 598', fill: 'none', follow: 'head', layer: 'front', stroke: 9 },
  ],
  // 더위: 오른쪽에 둥근 부채(부치는 중)
  fan: [
    { d: 'M836 776 L786 948', fill: 'none', follow: 'body', layer: 'front', stroke: 30, swing: FAN_SWING },
    { d: circle(860, 650, 150), fill: 'accent', follow: 'body', layer: 'front', swing: FAN_SWING },
    { d: 'M860 650 L860 520 M860 650 L760 560 M860 650 L960 560 M860 650 L730 660 M860 650 L990 660', fill: 'none', follow: 'body', layer: 'front', line: 'white', stroke: 10, swing: FAN_SWING },
  ],
  // 더위: 내민 혀(헥헥)
  tongue: [
    { d: 'M466 580 Q470 646 486 648 Q502 646 506 580 Z', fill: 'peach', follow: 'head', layer: 'front', pant: 10, stroke: 10 },
  ],
};

// 걷는 옆모습(toduWalkArt 좌표, 오른쪽을 봄)에 붙이는 같은 소품. 걷는 그림 4장은 머리 자리가 같아 한 벌로 씀.
// swing·pant는 걸음(그림 번호)에 맞춰 흔듦: [회전축 x, y, 각도(도)]
export type ToduWalkPropPart = Omit<ToduPropPart, 'follow' | 'swing'> & { swing?: readonly [number, number, number] };
const WALK_FAN_SWING = [60, -520, 14] as const;
export const TODU_WALK_PROPS: Record<ToduPropName, readonly ToduWalkPropPart[]> = {
  umbrella: [
    { d: 'M330 -640 L330 -380', fill: 'none', layer: 'back', stroke: 20 },
    { d: 'M40 -610 C60 -790 190 -860 330 -862 C470 -860 600 -790 620 -610 Q548 -652 475 -610 Q402 -652 330 -610 Q258 -652 185 -610 Q112 -652 40 -610 Z', fill: 'accent', layer: 'front', stroke: 18 },
    { d: 'M330 -862 C260 -810 200 -720 185 -610 M330 -862 L330 -610 M330 -862 C400 -810 460 -720 475 -610', fill: 'none', layer: 'front', stroke: 13 },
    { d: circle(330, -866, 20), fill: 'ink', layer: 'front', stroke: 18 },
  ],
  scarf: [
    { d: 'M168 -318 Q300 -238 470 -262 Q484 -228 470 -196 Q300 -170 150 -250 Q148 -290 168 -318 Z', fill: 'accent', layer: 'front', stroke: 18 },
    { d: 'M196 -262 Q120 -262 40 -296 Q26 -256 44 -214 Q126 -202 206 -226 Z', fill: 'accent', layer: 'front', stroke: 18 },
    { d: 'M262 -270 L252 -206 M372 -250 L368 -190 M110 -262 L104 -212', fill: 'none', layer: 'front', line: 'white', stroke: 22 },
    { d: 'M40 -290 L8 -300 M38 -256 L4 -256 M44 -218 L12 -208', fill: 'none', layer: 'front', stroke: 10 },
  ],
  mask: [
    { d: 'M402 -318 Q346 -300 292 -318', fill: 'none', layer: 'front', stroke: 11 },
    { d: 'M398 -364 Q462 -374 522 -358 Q532 -326 520 -296 Q462 -284 398 -294 Q386 -329 398 -364 Z', fill: 'white', layer: 'front', stroke: 18 },
    { d: 'M410 -342 Q462 -350 514 -340 M410 -314 Q462 -306 514 -316', fill: 'none', layer: 'front', stroke: 8 },
  ],
  // 걸을 땐 부채를 등 뒤로 들고 감
  fan: [
    { d: 'M40 -440 L80 -600', fill: 'none', layer: 'back', stroke: 26, swing: WALK_FAN_SWING },
    { d: circle(95, -680, 115), fill: 'accent', layer: 'back', stroke: 18, swing: WALK_FAN_SWING },
    { d: 'M95 -680 L95 -780 M95 -680 L18 -748 M95 -680 L172 -748 M95 -680 L-5 -680 M95 -680 L195 -680', fill: 'none', layer: 'back', line: 'white', stroke: 9, swing: WALK_FAN_SWING },
  ],
  tongue: [
    { d: 'M414 -326 Q414 -280 428 -278 Q442 -280 440 -326 Z', fill: 'peach', layer: 'front', pant: 8, stroke: 9 },
  ],
};
// 걷는 소품이 올라가는 가장 높은 곳(우산 꼭지): 걷는 그림 칸을 이만큼 위로 늘림
export const TODU_WALK_PROPS_TOP = -900;

export const COLD_AT = 5; // 이하(℃)면 목도리 + 가끔 오들오들
export const HOT_AT = 30; // 이상(℃)이면 부채 + 혀

// 날씨로 소품 고르기: 비·천둥=우산, 추우면 목도리, 미세먼지 나쁘면 마스크, 더우면 부채와 혀(마스크를 쓰면 혀는 안 보이게 뺌)
export function pickProps({ dusty, rain, temperature }: { dusty: boolean; rain: boolean; temperature?: number }): ToduPropName[] {
  const props: ToduPropName[] = [];
  if (rain) props.push('umbrella');
  if (temperature !== undefined && temperature <= COLD_AT) props.push('scarf');
  if (dusty) props.push('mask');
  if (temperature !== undefined && temperature >= HOT_AT) props.push(...(dusty ? ['fan'] as const : ['fan', 'tongue'] as const));
  return props;
}
