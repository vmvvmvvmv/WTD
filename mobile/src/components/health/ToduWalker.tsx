import Svg, { Path } from 'react-native-svg';

import { TODU_WALK_BOUNDS as BOUNDS, TODU_WALK_FRAMES } from '../../features/todu/toduWalkArt';
import { TODU_INK, TODU_PEACH } from '../home/Todu';

const WIDTH = BOUNDS.maxX - BOUNDS.minX;
const HEIGHT = BOUNDS.maxY - BOUNDS.minY;
export const toduWalkerHeight = (width: number) => (width * HEIGHT) / WIDTH;

// 오른쪽으로 걷는 토두 한 장. 탭 바의 토두(ToduRoamer)와 같은 그림이고, frame을 바꾸면 걷는다.
export function ToduWalker({ accent, frame, width }: { accent: string; frame: number; width: number }) {
  const art = TODU_WALK_FRAMES[frame % TODU_WALK_FRAMES.length];
  return (
    <Svg height={toduWalkerHeight(width)} viewBox={`${BOUNDS.minX} ${BOUNDS.minY} ${WIDTH} ${HEIGHT}`} width={width}>
      <Path d={art.blue} fill={accent} fillRule="evenodd" />
      <Path d={art.white} fill="#FFFFFF" fillRule="evenodd" />
      <Path d={art.peach} fill={TODU_PEACH} fillRule="evenodd" />
      <Path d={art.ink} fill={TODU_INK} fillRule="evenodd" />
    </Svg>
  );
}
