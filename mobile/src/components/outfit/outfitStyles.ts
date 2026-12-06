import { StyleSheet } from 'react-native';

import { bauhausColors, textColors } from '../../theme/bauhaus';
import { semanticColors } from '../../theme/semanticColors';
import { onAccentChange, recolorStyles } from '../../theme/appTheme';

const token = semanticColors.outfit;
// 앱 전체에서 쓰는 옅은 구분선 색.
const DIVIDER = '#E7EDF5';

const baseOutfitStyles = StyleSheet.create({
  // 상자 없이 위 구분선과 글자로만 나눈다(앱의 다른 화면과 같은 방식).
  card: { borderTopColor: DIVIDER, borderTopWidth: 1, overflow: 'hidden', paddingHorizontal: 2, paddingVertical: 12 },
  dualCard: { borderTopWidth: 0, paddingHorizontal: 0, paddingVertical: 0 },
  dualVisualRow: { flexDirection: 'row', gap: 8 },
  dualVisualPanel: { alignItems: 'center', flex: 1, minHeight: 180, overflow: 'hidden', paddingTop: 4 },
  dualVisualLabel: { color: textColors.secondary, fontSize: 11, fontWeight: '700' },
  dualVisualImage: { height: 158, marginTop: 2, width: '100%' },
  dualDescription: { borderTopColor: DIVIDER, borderTopWidth: 1, marginTop: 6, paddingHorizontal: 2, paddingTop: 10 },
  dualDescriptionText: { color: textColors.secondary, fontSize: 11, fontWeight: '600', lineHeight: 17 },
  dualDescriptionSubtext: { color: textColors.muted, fontSize: 11, fontWeight: '600', lineHeight: 15, marginTop: 3 },
  dualEssentials: { color: token.accent, fontSize: 11, fontWeight: '700', lineHeight: 15, marginTop: 5 },
  cardHeader: { alignItems: 'flex-start', flexDirection: 'row', gap: 10 },
  cardHeaderIcon: { alignItems: 'center', backgroundColor: bauhausColors.white, borderRadius: 14, height: 46, justifyContent: 'center', width: 46 },
  cardHeaderText: { flex: 1, minWidth: 0, paddingTop: 5 },
  visualFrame: { alignItems: 'center', alignSelf: 'stretch', justifyContent: 'flex-end', minHeight: 116, overflow: 'hidden', width: 92 },
  visualImage: { height: 112, width: 88 },
  eyebrow: { color: token.accent, fontSize: 11, fontWeight: '700' },
  summary: { color: textColors.heading, fontSize: 15, fontWeight: '900', lineHeight: 21, marginTop: 10 },
  note: { color: textColors.secondary, fontSize: 11, fontWeight: '600', lineHeight: 17, marginTop: 6 },
  layerTip: { color: token.accent, fontSize: 11, fontWeight: '700', lineHeight: 15, marginTop: 5 },
  temperatureRow: { alignItems: 'center', flexDirection: 'row', gap: 9, marginTop: 11 },
  temperatureText: { color: textColors.secondary, fontSize: 11, fontWeight: '700', minWidth: 58 },
  temperatureTrack: { backgroundColor: DIVIDER, borderRadius: 999, flex: 1, height: 6, overflow: 'hidden' },
  temperatureFill: { backgroundColor: token.accent, borderRadius: 999, height: 6 },
  chipRow: { columnGap: 14, flexDirection: 'row', flexWrap: 'wrap', marginTop: 10, rowGap: 2 },
  chip: { alignItems: 'center', flexDirection: 'row', gap: 4, minHeight: 28 },
  chipRequired: {},
  chipText: { color: token.accent, fontSize: 12, fontWeight: '700' },
  chipTextRequired: { color: token.required },
  mustIcon: { alignItems: 'center', height: 17, justifyContent: 'center', width: 17 },
  outfitRow: { columnGap: 12, flexDirection: 'row', flexWrap: 'wrap', marginTop: 8, rowGap: 4 },
  outfitItem: { color: textColors.heading, fontSize: 12, fontWeight: '700' },
  skeleton: { borderTopColor: DIVIDER, borderTopWidth: 1, gap: 9, paddingHorizontal: 2, paddingVertical: 14 },
  skeletonLine: { backgroundColor: DIVIDER, borderRadius: 999, height: 11 },
  empty: { alignItems: 'center', borderTopColor: DIVIDER, borderTopWidth: 1, flexDirection: 'row', gap: 9, minHeight: 58, paddingHorizontal: 2 },
  emptyText: { color: textColors.muted, flex: 1, fontSize: 11, fontWeight: '600', lineHeight: 16 },
  retry: { alignItems: 'center', borderRadius: 8, justifyContent: 'center', minHeight: 44, minWidth: 58, paddingHorizontal: 8 },
  retryText: { color: token.accent, fontSize: 11, fontWeight: '700' },
  weatherAlert: { alignItems: 'flex-start', borderLeftColor: semanticColors.weather.caution.tone, borderLeftWidth: 3, flexDirection: 'row', gap: 8, marginBottom: 6, marginTop: 10, paddingLeft: 10, paddingVertical: 2 },
  weatherAlertBody: { flex: 1 },
  weatherAlertTitle: { color: semanticColors.weather.caution.tone, fontSize: 13, fontWeight: '700' },
  weatherAlertDetail: { color: textColors.secondary, fontSize: 12, fontWeight: '600', lineHeight: 17, marginTop: 2 },
  feedbackRow: { gap: 6, marginTop: 10 },
  feedbackQuestion: { color: textColors.secondary, fontSize: 12, fontWeight: '700' },
  feedbackButtons: { flexDirection: 'row', gap: 18 },
  feedbackButton: { alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  feedbackButtonText: { color: token.accent, fontSize: 12, fontWeight: '700' },
  feedbackDone: { color: textColors.muted, fontSize: 12, fontWeight: '600', lineHeight: 17, marginTop: 10 },
});
// 장면 색이 바뀌면 강조색만 바꾼 스타일로 갈아 끼운다.
export let outfitStyles = baseOutfitStyles;
onAccentChange(() => {
  outfitStyles = recolorStyles(baseOutfitStyles);
});

