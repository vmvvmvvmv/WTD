import { parseSggShapes, type SggRegion } from './regionMap';
import sggShapes from './sggShapes.json';

// 지도를 처음 열 때 한 번만 풉니다(앱 시작이 늦어지지 않게).
let parsed: SggRegion[] | null = null;
export const sggRegions = () => (parsed ??= parseSggShapes(sggShapes));
