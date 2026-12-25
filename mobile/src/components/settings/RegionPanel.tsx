import { DoodleIcon } from '../shared/DoodleIcon';
import Constants from 'expo-constants';
import { useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, Text, TextInput, View } from 'react-native';

import { API_URL } from '../../config/runtime';

import { styles } from '../../styles/appStyles';
import { textColors } from '../../theme/bauhaus';
import type { OutfitSettings } from '../../types/outfit';
import type { RegionState } from '../../types/region';
import type { RegionSearchResult } from '../../features/region/regionPlaceSearch';
import type { StationDustItem } from '../../types/dust';
import type { NotificationSettings } from '../../types/settings';
import { isSameRegion, regionName } from '../../features/region/regionUtils';
import { CALENDAR_DEFAULT_LEAD_OPTIONS, calendarDefaultLead, setCalendarDefaultLead } from '../../features/calendar/calendarDefaultLead';
import { NotificationToggleRow } from '../shared/DustWidgets';
import { AppActionIcon } from '../shared/AppActionIcon';
import { accentTone } from '../../theme/appTheme';
import { COPY } from '../../constants/copy';
import { HighlightedText, RegionKeywordRows } from '../shared/RegionSearchRows';
import { WidgetShelf } from './WidgetShelf';
import { ToduCat, TODU_INK } from '../home/Todu';
import { setToduPrefs, useToduStore, type ToduPrefs } from '../../features/todu/toduSay';
import { saveToduPrefs } from '../../storage/appStorage';

// 서버가 공개로 내려주는 개인정보 처리방침 페이지(스토어에 등록하는 주소와 같음).
const PRIVACY_POLICY_URL = `${API_URL.replace(/\/$/, '')}/privacy/`;

// Manages location, notification options, and favorite regions on the settings screen.
export function RegionPanel({
  favoriteRegions,
  gpsRegion,
  isLocating,
  isSavingNotificationSettings,
  locationMessage,
  notificationsBlocked,
  notificationsUnavailable,
  notificationRegionSearch,
  notificationSettings,
  outfitSettings,
  onOpenTutorial,
  onRemoveFavorite,
  onSetNotificationRegion,
  onToggleNotificationSetting,
  onUpdateOutfitSetting,
  onUseCurrentLocation,
  selectedRegion,
  walk,
}: {
  favoriteRegions: RegionState[];
  gpsRegion: RegionState | null;
  isLocating: boolean;
  isSavingNotificationSettings: boolean;
  locationMessage: string;
  notificationsBlocked: boolean;
  notificationsUnavailable: boolean;
  notificationRegionSearch: {
    isSearching: boolean;
    keywords: string[];
    onChangeText: (text: string) => void;
    regionOf: (station: StationDustItem, name?: string) => RegionState | null;
    results: RegionSearchResult[];
    text: string;
  };
  notificationSettings: NotificationSettings;
  outfitSettings: OutfitSettings;
  onOpenTutorial: () => void;
  onRemoveFavorite: (region: RegionState) => void;
  onSetNotificationRegion: (region: RegionState | null) => void;
  onToggleNotificationSetting: (key: keyof NotificationSettings, value: boolean | number) => void;
  onUpdateOutfitSetting: <K extends keyof OutfitSettings>(key: K, value: OutfitSettings[K]) => void;
  onUseCurrentLocation: () => void;
  selectedRegion: RegionState;
  walk: { available: boolean; blocked: boolean; enabled: boolean; kg: number | null; onEditKg: () => void; onToggle: () => void };
}) {
  const toduPrefs = useToduStore().prefs;
  const updateTodu = (next: ToduPrefs) => { setToduPrefs(next); saveToduPrefs(next); };
  const favoritePageSize = 5;
  const [isPickingNotificationRegion, setIsPickingNotificationRegion] = useState(false);
  const fixedNotificationRegion = notificationSettings.fixedRegion;
  const followRegion = gpsRegion ?? selectedRegion;
  const notificationRegion = fixedNotificationRegion ?? followRegion;
  // 고를 수 있는 지역: 지금 고정한 지역, 즐겨찾기(같은 곳은 한 번만). 현재 위치는 '따라가기' 줄이 맡고, 다른 곳은 검색으로 고른다.
  const notificationRegionChoices = [fixedNotificationRegion, ...favoriteRegions]
    .filter((region): region is RegionState => !!region)
    .filter((region, index, list) => list.findIndex((other) => isSameRegion(other, region)) === index);
  const chooseNotificationRegion = (region: RegionState | null) => {
    onSetNotificationRegion(region);
    setIsPickingNotificationRegion(false);
    notificationRegionSearch.onChangeText('');
  };
  const [favoritePageIndex, setFavoritePageIndex] = useState(0);
  const favoritePageCount = Math.max(1, Math.ceil(favoriteRegions.length / favoritePageSize));
  const currentFavoritePage = Math.min(favoritePageIndex, favoritePageCount - 1);
  const visibleFavoriteRegions = favoriteRegions.slice(
    currentFavoritePage * favoritePageSize,
    currentFavoritePage * favoritePageSize + favoritePageSize,
  );
  const canGoPrevFavoritePage = currentFavoritePage > 0;
  const canGoNextFavoritePage = currentFavoritePage < favoritePageCount - 1;

  // 즐겨찾기가 줄어 지금 쪽이 없어지면 마지막 쪽으로 당깁니다.
  if (favoritePageIndex > favoritePageCount - 1) setFavoritePageIndex(favoritePageCount - 1);

  return (
    <>
      <View style={styles.settingsHero}>
        <View style={styles.settingsHeroTextGroup}>
          <Text style={styles.settingsHeroMeta}>현재 기준 지역</Text>
          <Text style={styles.settingsHeroTitle}>{selectedRegion.city} {regionName(selectedRegion)}</Text>
        </View>
        <Pressable disabled={isLocating} onPress={onUseCurrentLocation} style={({ pressed }) => [styles.locationButton, pressed && styles.pressedFeedback]}>
          {isLocating ? (
            <ActivityIndicator color={accentTone} />
          ) : (
            <>
              <AppActionIcon name="location" size={24} />
              <Text style={[styles.locationButtonText, { color: accentTone }]}>{'현재 위치로 지역 설정'}</Text>
              <DoodleIcon name="chevron-forward" size={17} />
            </>
          )}
        </Pressable>
        {!!locationMessage && <Text style={styles.accountMessage}>{locationMessage}</Text>}
      </View>

      <View style={styles.settingsSection}>
        <View style={styles.settingsSectionHeader}>
          <View style={styles.settingsSectionIcon}>
            <AppActionIcon name="outfit" size={25} />
          </View>
          <View style={styles.settingsSectionTitleGroup}>
            <Text style={styles.settingsSectionTitle}>옷차림 추천</Text>
          </View>
        </View>
        <NotificationToggleRow
          description="오늘 날씨 기준"
          label="옷차림 추천 보기"
          value={outfitSettings.enabled}
          onValueChange={(value) => onUpdateOutfitSetting('enabled', value)}
        />
        {outfitSettings.enabled && (
          <View style={styles.outfitSensitivitySection}>
            {/* 코디 이미지(남녀) 선택은 뺐습니다. 이미 저장된 값(기본 남성)은 그대로 씁니다. */}
            <Text style={styles.outfitSensitivityLabel}>체감 성향</Text>
            <View style={styles.outfitSensitivityOptions}>
              {([['cold', '추위 많이 탐'], ['normal', '보통'], ['hot', '더위 많이 탐']] as const).map(([value, label]) => {
                const selected = outfitSettings.sensitivity === value;
                return (
                  <Pressable
                    accessibilityLabel={`체감 성향 ${label}`}
                    accessibilityState={{ selected }}
                    key={value}
                    onPress={() => onUpdateOutfitSetting('sensitivity', value)}
                    style={({ pressed }) => [styles.outfitSensitivityButton, selected && styles.outfitSensitivityButtonSelected, selected && { borderBottomColor: accentTone }, pressed && styles.pressedFeedback]}
                  >
                    <Text style={[styles.outfitSensitivityButtonText, selected && { color: accentTone }]}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}
      </View>

      <View style={styles.settingsSection}>
        <View style={styles.settingsSectionHeader}>
          <View style={styles.settingsSectionIcon}>
            <DoodleIcon name="heart-outline" size={24} />
          </View>
          <View style={styles.settingsSectionTitleGroup}>
            <Text style={styles.settingsSectionTitle}>건강</Text>
          </View>
        </View>
        <NotificationToggleRow
          description="어린이·노약자·호흡기 질환자용. 미세먼지 '보통'부터 주의 안내"
          label="민감군 모드"
          value={outfitSettings.sensitiveMode}
          onValueChange={(value) => onUpdateOutfitSetting('sensitiveMode', value)}
        />
        <NotificationToggleRow
          description={"세계보건기구의 더 엄격한 기준\n미세먼지 50 · 초미세먼지 25를 넘으면 '나쁨'\n지도 색과 나쁨 알림은 환경공단 기준"}
          label="WHO 미세먼지 기준"
          value={outfitSettings.whoDustStandard}
          onValueChange={(value) => onUpdateOutfitSetting('whoDustStandard', value)}
        />
        {/* 걸음을 셀 수 없는 휴대폰에는 줄을 안 보인다. 권한이 꺼졌으면 알림처럼 꺼짐으로 보이고, 누르면 켜는 길을 안내한다. */}
        {walk.available && (
          <NotificationToggleRow
            description={walk.enabled && walk.blocked ? '신체 활동 권한이 꺼져 기록이 멈췄어요' : '실외 일정 시간에 걸은 걸음 · 이 휴대폰에만 저장'}
            label="걸음·칼로리 기록"
            value={walk.enabled && !walk.blocked}
            onValueChange={walk.onToggle}
          />
        )}
        {walk.available && walk.enabled && (
          <Pressable
            accessibilityLabel={`몸무게 ${walk.kg === null ? '안 적음' : `${walk.kg}킬로그램`}. 바꾸기`}
            accessibilityRole="button"
            onPress={walk.onEditKg}
            style={({ pressed }) => [styles.notificationRow, { gap: 4 }, pressed && styles.pressedFeedback]}
          >
            <View style={styles.notificationLabelGroup}>
              <Text style={styles.notificationLabel}>몸무게</Text>
              <Text style={styles.notificationDescription}>칼로리 계산에만 사용</Text>
            </View>
            <Text style={[styles.notificationLabel, { color: accentTone }]}>{walk.kg === null ? '안 적음' : `${walk.kg}kg`}</Text>
            <DoodleIcon name="chevron-forward" size={17} />
          </Pressable>
        )}
      </View>

      <View style={styles.settingsSection}>
        <View style={styles.settingsSectionHeader}>
          <View style={styles.settingsSectionIcon}>
            <ToduCat accent={accentTone} animate={false} color={TODU_INK} mood="clear" size={26} />
          </View>
          <View style={styles.settingsSectionTitleGroup}>
            <Text style={styles.settingsSectionTitle}>AI 친구 토두</Text>
          </View>
        </View>
        <NotificationToggleRow
          description="탭 바 위를 돌아다니는 고양이"
          label="토두 보이기"
          value={toduPrefs.show}
          onValueChange={(show) => updateTodu({ ...toduPrefs, show })}
        />
        <NotificationToggleRow
          description="스스로 말 걸지 않아요. 누르면 대답해요"
          disabled={!toduPrefs.show}
          label="조용히"
          value={toduPrefs.quiet}
          onValueChange={(quiet) => updateTodu({ ...toduPrefs, quiet })}
        />
      </View>

      <View style={styles.settingsSection}>
        <View style={styles.settingsSectionHeader}>
          <View style={styles.settingsSectionIcon}>
            <AppActionIcon name="notification" size={25} />
          </View>
          <View style={styles.settingsSectionTitleGroup}>
            <Text style={styles.settingsSectionTitle}>{'알림 설정'}</Text>
            {notificationsUnavailable && <Text style={styles.settingsUnavailableText}>{'개발 빌드에서 알림을 사용할 수 있어요.'}</Text>}
          </View>
          {isSavingNotificationSettings && <ActivityIndicator color={accentTone} />}
        </View>
        {/* 다른 설정 줄과 같은 모양으로 두어 누를 수 있는 곳임을 보이게 한다. 누르면 아래에 고르는 줄이 펼쳐진다. */}
        <Pressable
          accessibilityLabel={`알림 지역 ${notificationRegion.city} ${regionName(notificationRegion)}, ${fixedNotificationRegion ? '고정' : gpsRegion ? '현재 위치 따라감' : '홈 지역 따라감'}. 바꾸기`}
          accessibilityRole="button"
          accessibilityState={{ expanded: isPickingNotificationRegion }}
          onPress={() => setIsPickingNotificationRegion((open) => !open)}
          style={({ pressed }) => [styles.notificationRow, { gap: 4 }, pressed && styles.pressedFeedback]}
        >
          <View style={styles.notificationLabelGroup}>
            <Text style={styles.notificationLabel}>알림 지역</Text>
            <Text style={styles.notificationDescription}>
              {fixedNotificationRegion ? '이 지역으로 고정했어요' : gpsRegion ? '앱을 켠 곳(현재 위치)을 따라가요' : '홈에서 보는 지역을 따라가요'}
            </Text>
          </View>
          <Text numberOfLines={1} style={[styles.notificationLabel, { color: accentTone, flexShrink: 1 }]}>{notificationRegion.city} {regionName(notificationRegion)}</Text>
          <View style={{ transform: [{ rotate: isPickingNotificationRegion ? '90deg' : '0deg' }] }}>
            <DoodleIcon name="chevron-forward" size={17} />
          </View>
        </Pressable>
        {isPickingNotificationRegion && (
          <View style={styles.notificationRegionChoices}>
            <View style={[styles.homeRegionSearchInputRow, styles.notificationRegionSearch]}>
              <DoodleIcon name="search" size={18} />
              <TextInput
                accessibilityLabel="알림 지역 검색"
                onChangeText={notificationRegionSearch.onChangeText}
                placeholder={COPY.searchPlaceholder}
                placeholderTextColor="#8E9096"
                returnKeyType="search"
                style={styles.homeRegionSearchInput}
                value={notificationRegionSearch.text}
              />
            </View>
            {/* 검색어가 있으면 검색 결과를, 없으면 바로 고를 수 있는 지역을 보여 준다. */}
            {notificationRegionSearch.text.trim() ? (<>
              <RegionKeywordRows
                keywords={notificationRegionSearch.keywords}
                onPick={notificationRegionSearch.onChangeText}
                query={notificationRegionSearch.text}
                rowStyle={styles.notificationRegionChoice}
              />
              {notificationRegionSearch.isSearching ? (
                <ActivityIndicator color={accentTone} style={styles.notificationRegionChoice} />
              ) : notificationRegionSearch.results.length === 0 ? (
                // 추천 검색어가 있으면 '결과 없음' 대신 그 줄만 보여 준다.
                notificationRegionSearch.keywords.length === 0 && (
                  <Text style={[styles.notificationRegionChoiceHint, styles.notificationRegionChoice]}>{COPY.searchEmpty}</Text>
                )
              ) : (
                notificationRegionSearch.results.map((result) => {
                  const region = notificationRegionSearch.regionOf(result.station, result.regionName);
                  if (!region) return null;
                  return (
                    <Pressable
                      accessibilityRole="button"
                      key={result.key}
                      onPress={() => chooseNotificationRegion(region)}
                      style={({ pressed }) => [styles.notificationRegionChoice, pressed && styles.pressedFeedback]}
                    >
                      <View style={styles.notificationRegionChoiceText}>
                        <Text style={styles.notificationRegionChoiceLabel}>{region.city} {regionName(region)}</Text>
                        <Text numberOfLines={1} style={styles.notificationRegionChoiceHint}>
                          <HighlightedText query={notificationRegionSearch.text} text={result.title} /> 근처 · 이 지역으로 고정해요
                        </Text>
                      </View>
                    </Pressable>
                  );
                })
              )}
            </>) : [null, ...notificationRegionChoices].map((region) => {
              const isChosen = region ? !!fixedNotificationRegion && isSameRegion(region, fixedNotificationRegion) : !fixedNotificationRegion;
              return (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ checked: isChosen }}
                  key={region ? `${region.city}-${region.region}` : 'follow'}
                  onPress={() => chooseNotificationRegion(region)}
                  style={({ pressed }) => [styles.notificationRegionChoice, pressed && styles.pressedFeedback]}
                >
                  <View style={styles.notificationRegionChoiceText}>
                    <Text style={[styles.notificationRegionChoiceLabel, isChosen && { color: accentTone }]}>
                      {region ? `${region.city} ${regionName(region)}` : gpsRegion ? '현재 위치 따라가기' : '홈 지역 따라가기'}
                    </Text>
                    <Text style={styles.notificationRegionChoiceHint}>
                      {region
                        ? '이 지역으로 고정해요.\n다른 곳에서 앱을 켜도 바뀌지 않아요.'
                        : `${gpsRegion ? '앱을 켠 곳' : '홈에서 보는 지역'}을 알림 지역으로 써요${followRegion ? ` (지금 ${regionName(followRegion)})` : ''}.`}
                    </Text>
                  </View>
                  {isChosen && <DoodleIcon name="checkmark" size={20} />}
                </Pressable>
              );
            })}
          </View>
        )}
        <NotificationToggleRow
          disabled={isSavingNotificationSettings || notificationsUnavailable}
          description={notificationsBlocked ? '휴대폰에서 알림이 꺼져 있어요' : '모든 알림을 한 번에 켜고 끄기'}
          label={'알림 받기'}
          value={notificationSettings.enabled}
          onValueChange={(value) => onToggleNotificationSetting('enabled', value)}
        />
        <NotificationToggleRow
          disabled={isSavingNotificationSettings || notificationsUnavailable || !notificationSettings.enabled}
          description="일정 전, 그 시간 날씨와 함께"
          label={'일정 알림'}
          value={notificationSettings.calendarReminders}
          onValueChange={(value) => onToggleNotificationSetting('calendarReminders', value)}
        />
        {notificationSettings.enabled && notificationSettings.calendarReminders && <CalendarDefaultLeadOptions />}
        {/* 알림을 늘 띄워 두는 건 안드로이드만 된다. */}
        {Platform.OS === 'android' && (
          <NotificationToggleRow
            disabled={isSavingNotificationSettings || notificationsUnavailable || !notificationSettings.enabled}
            description="알림창에 지금 날씨·다음 일정 고정"
            label="알림창 날씨"
            value={notificationSettings.statusBarWeather}
            onValueChange={(value) => onToggleNotificationSetting('statusBarWeather', value)}
          />
        )}
        <NotificationToggleRow
          disabled={isSavingNotificationSettings || notificationsUnavailable || !notificationSettings.enabled}
          description="아침 7시 · 일정 날씨가 바뀔 때 · 일요일 저녁 주간 일정"
          label={'아침 날씨 알림'}
          value={notificationSettings.weatherMorningAlerts}
          onValueChange={(value) => onToggleNotificationSetting('weatherMorningAlerts', value)}
        />
        <NotificationToggleRow
          disabled={isSavingNotificationSettings || notificationsUnavailable || !notificationSettings.enabled}
          description="미세먼지 나쁜 날 하루 한 번"
          label="미세먼지 나쁨 알림"
          value={notificationSettings.dustSpikeAlerts}
          onValueChange={(value) => onToggleNotificationSetting('dustSpikeAlerts', value)}
        />
        <NotificationToggleRow
          disabled={isSavingNotificationSettings || notificationsUnavailable || !notificationSettings.enabled}
          description="비·눈·강풍 예보나 특보가 나올 때"
          label="비·눈·특보 알림"
          value={notificationSettings.weatherWarningAlerts}
          onValueChange={(value) => onToggleNotificationSetting('weatherWarningAlerts', value)}
        />
        {/* 아침 날씨·미세먼지·기상특보는 서버가 보내는 알림이라, 서버에 저장하는 정보를 토글 바로 아래에 알린다. */}
        <Text style={styles.settingsUnavailableText}>
          아침 날씨·미세먼지·특보 알림을 보내려고 이 기기의 알림용 주소·지역·일정 날짜/시간을 서버에 저장해요.{' '}
          <Text
            accessibilityRole="link"
            onPress={() => { Linking.openURL(PRIVACY_POLICY_URL).catch(() => {}); }}
            style={{ color: accentTone, fontWeight: '700' }}
          >
            처리방침 보기
          </Text>
        </Text>
      </View>

      <View style={styles.settingsSection}>
        <View style={styles.settingsSectionHeader}>
          <View style={styles.settingsSectionIcon}>
            <AppActionIcon name="favorite" size={25} />
          </View>
          <View style={styles.settingsSectionTitleGroup}>
            <Text style={styles.settingsSectionTitle}>{'즐겨찾기 지역'}</Text>
          </View>
        </View>

        {favoriteRegions.length === 0 ? (
          <View style={styles.emptyFavoriteBox}>
            <Text style={styles.mutedText}>{'홈에서 지역을 검색한 뒤 별을 누르면 여기에 모여요.'}</Text>
          </View>
        ) : (
          <>
            <View style={styles.favoriteList}>
              {visibleFavoriteRegions.map((region) => {
                const selected = isSameRegion(region, selectedRegion);
                return (
                  <View key={`${region.city}-${region.region}`} style={styles.settingsFavoriteRow}>
                    <View style={styles.favoriteSelectArea}>
                      <View style={styles.settingsFavoriteTitleRow}>
                        {selected && <View style={[styles.settingsFavoriteActiveDot, { backgroundColor: accentTone }]} />}
                        <Text style={[styles.favoriteTitle, selected && { color: accentTone }]}>{region.city} {regionName(region)}</Text>
                      </View>
                      <Text style={styles.favoriteMeta}>{region.label ? `${region.label} ${'측정소 기준'}` : '저장된 지역'}</Text>
                    </View>
                    <Pressable accessibilityLabel={`${region.city} ${regionName(region)} 즐겨찾기 삭제`} onPress={() => onRemoveFavorite(region)} style={({ pressed }) => [styles.settingsFavoriteRemoveButton, pressed && styles.pressedFeedback]}>
                      <AppActionIcon name="delete" size={21} />
                    </Pressable>
                  </View>
                );
              })}
            </View>
            {favoritePageCount > 1 && (
              <View style={styles.favoritePager}>
                <Pressable
                  disabled={!canGoPrevFavoritePage}
                  onPress={() => setFavoritePageIndex((page) => Math.max(0, page - 1))}
                  style={({ pressed }) => [styles.settingsPagerButton, pressed && canGoPrevFavoritePage && styles.pressedFeedback]}
                >
                  <DoodleIcon accessibilityLabel="이전 즐겨찾기" color={canGoPrevFavoritePage ? undefined : textColors.disabled} name="chevron-back" size={20} />
                </Pressable>
                <Text style={styles.favoritePagerText}>{currentFavoritePage + 1} / {favoritePageCount}</Text>
                <Pressable
                  disabled={!canGoNextFavoritePage}
                  onPress={() => setFavoritePageIndex((page) => Math.min(favoritePageCount - 1, page + 1))}
                  style={({ pressed }) => [styles.settingsPagerButton, pressed && canGoNextFavoritePage && styles.pressedFeedback]}
                >
                  <DoodleIcon accessibilityLabel="다음 즐겨찾기" color={canGoNextFavoritePage ? undefined : textColors.disabled} name="chevron-forward" size={20} />
                </Pressable>
              </View>
            )}
          </>
        )}
      </View>

      <WidgetShelf />

      <View style={styles.settingsSection}>
        <View style={styles.settingsSectionHeader}>
          <View style={styles.settingsSectionIcon}>
            <DoodleIcon name="information-circle" size={24} />
          </View>
          <View style={styles.settingsSectionTitleGroup}>
            <Text style={styles.settingsSectionTitle}>앱 정보</Text>
          </View>
        </View>
        <View style={styles.settingsInfoRow}>
          <Text style={styles.settingsInfoLabel}>데이터 출처</Text>
          <Text style={styles.settingsInfoValue}>대기질: 한국환경공단 에어코리아{'\n'}날씨: 기상청 단기·중기예보{'\n'}제공: 공공데이터포털(data.go.kr){'\n'}지도 경계: 통계청 SGIS, vuski/admdongkor 가공(CC BY 4.0)</Text>
        </View>
        <Pressable
          accessibilityLabel="개인정보 처리방침 열기"
          accessibilityRole="link"
          onPress={() => { Linking.openURL(PRIVACY_POLICY_URL).catch(() => {}); }}
          style={({ pressed }) => [styles.settingsInfoRow, pressed && styles.pressedFeedback]}
        >
          <Text style={styles.settingsInfoLabel}>개인정보 처리방침</Text>
          <Text style={[styles.settingsInfoValue, { color: accentTone }]}>전문 보기 ›</Text>
        </Pressable>
        <Pressable
          accessibilityLabel="사용법 보기"
          accessibilityRole="button"
          onPress={onOpenTutorial}
          style={({ pressed }) => [styles.settingsInfoRow, pressed && styles.pressedFeedback]}
        >
          <Text style={styles.settingsInfoLabel}>사용법</Text>
          <Text style={[styles.settingsInfoValue, { color: accentTone }]}>보기 ›</Text>
        </Pressable>
        <View style={[styles.settingsInfoRow, styles.settingsInfoRowLast]}>
          <Text style={styles.settingsInfoLabel}>버전</Text>
          <Text style={styles.settingsInfoValue}>{Constants.expoConfig?.version ?? '-'}</Text>
        </View>
      </View>
    </>
  );
}

// 새 일정의 알림 기본값(체감 성향과 같은 모양). 이미 만든 일정은 바뀌지 않습니다.
function CalendarDefaultLeadOptions() {
  const [value, setValue] = useState<number | null>(calendarDefaultLead());
  return (
    <View style={styles.outfitSensitivitySection}>
      <Text style={styles.outfitSensitivityLabel}>새 일정 알림 기본값</Text>
      <View style={[styles.calendarDurationRow, { marginTop: 8 }]}>
        {CALENDAR_DEFAULT_LEAD_OPTIONS.map((option) => {
          const selected = value === option.value;
          return (
            <Pressable
              accessibilityLabel={`새 일정 알림 기본값 ${option.label}`}
              accessibilityState={{ selected }}
              key={option.label}
              onPress={() => {
                setValue(option.value);
                setCalendarDefaultLead(option.value);
              }}
              style={({ pressed }) => [styles.calendarDurationChip, { minHeight: 40 }, selected && { backgroundColor: accentTone, borderColor: accentTone }, pressed && styles.pressedFeedback]}
            >
              <Text style={[styles.calendarDurationChipText, { fontSize: 14 }, selected && styles.calendarChipTextSelected]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
