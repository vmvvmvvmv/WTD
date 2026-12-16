import { Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { accentTone } from '../../theme/appTheme';
import { textColors } from '../../theme/bauhaus';
import { DoodleIcon } from './DoodleIcon';

// 이름 안의 검색어 부분만 강조색으로(네이버 검색 목록처럼). 검색어가 안 들어 있으면 그냥 글자.
export function HighlightedText({ numberOfLines = 1, query, style, text }: { numberOfLines?: number; query: string; style?: StyleProp<TextStyle>; text: string }) {
  const keyword = query.trim();
  const start = keyword ? text.toLowerCase().indexOf(keyword.toLowerCase()) : -1;
  if (start < 0) return <Text numberOfLines={numberOfLines} style={style}>{text}</Text>;
  return (
    <Text numberOfLines={numberOfLines} style={style}>
      {text.slice(0, start)}
      <Text style={{ color: accentTone }}>{text.slice(start, start + keyword.length)}</Text>
      {text.slice(start + keyword.length)}
    </Text>
  );
}

// 검색 결과 위쪽 '추천 검색어' 줄들: 돋보기 + 지역 이름. 누르면 그 이름으로 다시 찾는다.
export function RegionKeywordRows({ keywords, onPick, query, rowStyle }: { keywords: string[]; onPick: (keyword: string) => void; query: string; rowStyle?: StyleProp<ViewStyle> }) {
  return keywords.map((keyword) => (
    <Pressable
      accessibilityLabel={`${keyword} 검색`}
      accessibilityRole="button"
      key={`keyword-${keyword}`}
      onPress={() => onPick(keyword)}
      style={({ pressed }) => [regionSearchRowStyles.keywordRow, rowStyle, pressed && { opacity: 0.6 }]}
    >
      <DoodleIcon color={textColors.secondary} name="search" size={17} />
      <HighlightedText query={query} style={regionSearchRowStyles.keywordText} text={keyword} />
    </Pressable>
  ));
}

// 장소 이름 줄: 이름(검색어 강조) 왼쪽, 업종 오른쪽 작게.
export function RegionPlaceTitle({ category, query, style, title }: { category?: string; query: string; style?: StyleProp<TextStyle>; title: string }) {
  return (
    <View style={regionSearchRowStyles.titleRow}>
      <HighlightedText query={query} style={[style, regionSearchRowStyles.titleText]} text={title} />
      {!!category && <Text numberOfLines={1} style={regionSearchRowStyles.category}>{category}</Text>}
    </View>
  );
}

export const regionSearchRowStyles = StyleSheet.create({
  category: { color: textColors.muted, flexShrink: 0, fontSize: 11, fontWeight: '500', maxWidth: '40%' },
  keywordRow: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 44, paddingHorizontal: 2 },
  keywordText: { color: textColors.primary, flex: 1, fontSize: 14, fontWeight: '500' },
  titleRow: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  titleText: { flexShrink: 1 },
});
