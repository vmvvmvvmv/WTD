export type SemanticTone = {
  border: string;
  soft: string;
  tone: string;
};

// Brand colors and status colors serve different purposes. Components should use
// these tokens instead of embedding grade-specific hex values.
export const semanticColors = {
  airQuality: {
    good: { tone: '#3E63E6', soft: '#ECF0FD', border: '#C9D3F6' },
    moderate: { tone: '#2F9B69', soft: '#E9F7F0', border: '#BFE6D1' },
    bad: { tone: '#E18B2D', soft: '#FFF4E5', border: '#F3D1A7' },
    veryBad: { tone: '#E05263', soft: '#FFF0F2', border: '#F0BBC2' },
    unavailable: { tone: '#718096', soft: '#F1F4F8', border: '#D8E0E9' },
  },
  outing: {
    fit: { tone: '#2F9B69', soft: '#E9F7F0', border: '#BFE6D1' },
    info: { tone: '#3E63E6', soft: '#ECF0FD', border: '#C9D3F6' },
    caution: { tone: '#E18B2D', soft: '#FFF4E5', border: '#F3D1A7' },
    unfit: { tone: '#E05263', soft: '#FFF0F2', border: '#F0BBC2' },
    unavailable: { tone: '#718096', soft: '#F1F4F8', border: '#D8E0E9' },
  },
  weather: {
    normal: { tone: '#3E63E6', soft: '#ECF0FD', border: '#C9D3F6' },
    caution: { tone: '#E18B2D', soft: '#FFF4E5', border: '#F3D1A7' },
    danger: { tone: '#E05263', soft: '#FFF0F2', border: '#F0BBC2' },
    unavailable: { tone: '#718096', soft: '#F1F4F8', border: '#D8E0E9' },
  },
  outfit: {
    accent: '#3553D1',
    border: '#DCE2F8',
    card: '#F4F6FE',
    required: '#E18B2D',
    requiredSoft: '#FFF4E5',
    soft: '#ECF0FD',
  },
} as const;
