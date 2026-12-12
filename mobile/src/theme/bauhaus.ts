export const bauhausColors = {
  // One UI-inspired weather palette. Keep the legacy export name to avoid
  // touching every feature component that already imports these shared tokens.
  background: '#F5F5F7',
  foreground: '#1C1C22',
  red: '#E85C6B',
  redSoft: '#FFF0EE',
  // 파랑은 두 가지만 씁니다. blue: 아이콘·막대·배경 강조, blueText: 작은 파란 글자(흰 배경 명암비 4.8:1).
  blue: '#3E63E6',
  blueText: '#3553D1',
  blueSoft: '#ECF0FD',
  yellow: '#FFC94D',
  amber: '#C58A19',
  muted: '#F0F0F3',
  border: '#E5E5EA',
  surface: '#F8F8FA',
  white: '#FFFFFF',
} as const;

// 글자·선·바탕 회색은 파란 기 없는 중립 회색(검정에 가까운 글자)으로 맞췄습니다. 색은 날씨 장면 강조색(appTheme)만 띕니다.
// 글자색 단계입니다. 비슷한 회색을 여기 다섯 가지로만 씁니다.
// secondary·muted는 흰 배경에서 작은 글자도 읽히도록 명암비 4.5:1 이상으로 맞췄습니다.
export const textColors = {
  heading: '#1C1C22', // 섹션 제목
  primary: '#1C1C22', // 항목 이름, 본문
  secondary: '#55575F', // 설명, 보조 정보
  muted: '#74767E', // 기준 시각, 빈 상태 안내, 완료 항목
  disabled: '#B7C0CC', // 비활성 아이콘 (글자에는 쓰지 않음)
} as const;

export const bauhausSmallShadow = {
  shadowColor: bauhausColors.foreground,
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.08,
  shadowRadius: 8,
  elevation: 2,
} as const;

export const bauhausMediumShadow = {
  shadowColor: bauhausColors.foreground,
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.1,
  shadowRadius: 12,
  elevation: 4,
} as const;

export const handDrawnCardShape = {
  borderRadius: 24,
} as const;

export const handDrawnControlShape = {
  borderRadius: 14,
} as const;
