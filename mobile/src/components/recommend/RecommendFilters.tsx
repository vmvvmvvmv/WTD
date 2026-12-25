import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { ALL } from '../../features/places/guideList';
import { styles } from '../../styles/appStyles';
import { accentTone } from '../../theme/appTheme';
import { DoodleIcon } from '../shared/DoodleIcon';

export const SIDO = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];

export function FilterChip({ name, onPress, selected }: { name: string; onPress: () => void; selected: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      hitSlop={4}
      onPress={onPress}
      style={[styles.hotPlaceChip, styles.festivalChip, selected && { borderColor: accentTone }]}
    >
      <Text style={[styles.hotPlaceChipText, styles.festivalChipText, selected && { color: accentTone }]}>{name}</Text>
    </Pressable>
  );
}

export function SearchRow({ label, onChange, onSubmit, placeholder, value }: { label: string; onChange: (text: string) => void; onSubmit?: () => void; placeholder: string; value: string }) {
  return (
    <View style={styles.festivalSearchRow}>
      <DoodleIcon name="search" size={18} />
      <TextInput
        accessibilityLabel={label}
        onChangeText={onChange}
        onSubmitEditing={onSubmit}
        placeholder={placeholder}
        placeholderTextColor="#9A9AA3"
        returnKeyType="search"
        style={styles.festivalSearchInput}
        value={value}
      />
      {!!value && (
        <Pressable accessibilityLabel="검색어 지우기" hitSlop={8} onPress={() => onChange('')}>
          <DoodleIcon color="#9A9AA3" name="close" size={16} />
        </Pressable>
      )}
    </View>
  );
}

// 지역: 누르면 시·도와 구·군 칩이 펼쳐짐
export function RegionRow({ gu, gus, onGu, onSido, sido }: { gu: string; gus: string[]; onGu: (name: string) => void; onSido: (name: string) => void; sido: string }) {
  const [regionOpen, setRegionOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityLabel={`지역 ${sido} ${gu === ALL ? '전체' : gu}. 누르면 ${regionOpen ? '접어요' : '바꿀 수 있어요'}`}
        accessibilityRole="button"
        onPress={() => setRegionOpen((value) => !value)}
        style={({ pressed }) => [styles.festivalRegionRow, pressed && styles.pressedFeedback]}
      >
        <DoodleIcon name="location-sharp" size={17} />
        <Text style={[styles.festivalRegionText, { color: accentTone }]}>{sido}{gu === ALL ? '' : ` · ${gu}`}</Text>
        <DoodleIcon name={regionOpen ? 'chevron-up' : 'chevron-down'} size={14} />
      </Pressable>
      {regionOpen && (
        <View style={styles.festivalRegionPanel}>
          <Text style={styles.festivalRegionLabel}>시·도</Text>
          <View style={styles.festivalChipWrap}>{SIDO.map((name) => <FilterChip key={name} name={name} onPress={() => onSido(name)} selected={name === sido} />)}</View>
          {gus.length > 1 && (
            <>
              <Text style={styles.festivalRegionLabel}>구·군</Text>
              <View style={styles.festivalChipWrap}>{[ALL, ...gus].map((name) => <FilterChip key={name} name={name} onPress={() => onGu(name)} selected={name === gu} />)}</View>
            </>
          )}
        </View>
      )}
    </>
  );
}

export function MoreRow({ count, first, label, onPress, total, unit }: { count: number; first: number; label: string; onPress: () => void; total: number; unit: string }) {
  if (total <= first) return null;
  return (
    <Pressable
      accessibilityLabel={count >= total ? `${label} 접기` : `${label} 더 보기, ${total - count}${unit} 남음`}
      accessibilityRole="button"
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.festivalMoreButton, pressed && styles.pressedFeedback]}
    >
      <Text style={[styles.festivalMoreText, { color: accentTone }]}>{count >= total ? '접기' : `더 보기 · ${total - count}${unit} 남음`}</Text>
      <DoodleIcon name={count >= total ? 'chevron-up' : 'chevron-down'} size={14} />
    </Pressable>
  );
}
