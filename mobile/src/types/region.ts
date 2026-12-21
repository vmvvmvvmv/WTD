// 시도 + 시군구(또는 측정소) 지역.
export type RegionState = {
  city: string;
  region: string;
  label?: string;
  // 화면에 보여 줄 시·군·구와 동·리 이름(예: 고성군 상리). region은 자료를 찾는 측정소 이름이라 다를 수 있음.
  name?: string;
};
