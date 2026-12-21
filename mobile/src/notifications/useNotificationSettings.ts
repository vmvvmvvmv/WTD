import { useEffect, useRef, useState } from 'react';

import { registerNotificationDevice } from '../api/dustEndpoints';
import { DEFAULT_NOTIFICATION_SETTINGS } from '../constants/dust';
import { IS_EXPO_GO } from '../config/runtime';
import { askExactAlarmIfNeeded } from './exactAlarm';
import { requestDustPushToken, requestNotificationPermission } from './expoPush';
import { saveNotificationSettings, saveNotificationToken } from '../storage/appStorage';
import type { CalendarEvent } from '../types/calendar';
import { regionName } from '../features/region/regionUtils';
import type { RegionState } from '../types/region';
import type { NotificationSettings } from '../types/settings';

export function useNotificationSettings(
  hasLoadedStore: boolean,
  // 현재 위치(없으면 보고 있는 지역). 알림 지역을 고정했으면 그 지역을 대신 쓴다.
  currentRegion: RegionState | null,
  events: CalendarEvent[],
  todayDateLabel: string,
  notify: (message: string) => void,
) {
  const [settings, setSettings] = useState<NotificationSettings>(DEFAULT_NOTIFICATION_SETTINGS);
  const [serverPushToken, setServerPushToken] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // 알림 권한을 새로 받았을 때 서버 등록을 다시 돌리려고 올리는 숫자(권한은 상태로 알 수 없어서).
  const [permissionAskCount, setPermissionAskCount] = useState(0);
  // 사용자가 알림을 켜겠다고 했을 때만 OS 권한 창을 띄운다. 끝나면 서버 등록을 다시 돌린다.
  const askPermission = async () => {
    const granted = await requestNotificationPermission().catch(() => false);
    setPermissionAskCount((count) => count + 1);
    return granted;
  };
  // 설정을 빠르게 바꿔도 서버에 마지막 설정이 남도록 등록 요청을 하나씩 순서대로 보낸다.
  const registerQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  // 토큰을 받는 동안 설정이 바뀌면 앞서 시작한 실행은 낡은 설정을 들고 있다. 가장 최근 실행만 서버에 등록한다.
  const syncRunRef = useRef(0);
  const registerInOrder = (payload: Parameters<typeof registerNotificationDevice>[0]) => {
    registerQueueRef.current = registerQueueRef.current.then(() => registerNotificationDevice(payload).catch(() => {}));
    return registerQueueRef.current;
  };

  const selectedRegion = settings.fixedRegion ?? currentRegion;

  const setFixedRegion = (region: RegionState | null) => {
    setSettings((current) => ({ ...current, fixedRegion: region }));
    notify(region ? `알림 지역을 ${region.city} ${regionName(region)}(으)로 고정했어요.` : '알림 지역이 현재 위치를 따라가요.');
  };

  const hydrate = (storedSettings: NotificationSettings, storedToken: string | null) => {
    setSettings(storedSettings);
    setServerPushToken(storedToken);
  };

  const updateSetting = (key: keyof NotificationSettings, value: boolean | number) => {
    if (key === 'enabled' && value && IS_EXPO_GO) {
      notify('Expo Go에서는 알림을 사용할 수 없어요.\n개발 빌드에서 확인해 주세요.');
      return;
    }
    const nextSettings = { ...settings, [key]: value } as NotificationSettings;
    setIsSaving(true);
    notify('');
    setSettings(nextSettings);
    // 서버 알림(아침 날씨·미세먼지·특보)이나 알림 전체를 켜면 여기서 권한을 묻는다. 일정 알림은 예약할 때 묻는다.
    if (value === true && (key === 'enabled' || key === 'weatherMorningAlerts' || key === 'dustSpikeAlerts' || key === 'weatherWarningAlerts')) void askPermission();
    if (key === 'calendarReminders') {
      notify(value ? '일정 알림을 켰어요.' : '일정 알림을 껐어요.');
      if (value) askExactAlarmIfNeeded();
    } else if (key === 'weatherMorningAlerts') {
      notify(value ? '아침 날씨 알림을 켰어요.' : '아침 날씨 알림을 껐어요.');
    } else if (key === 'dustSpikeAlerts') {
      notify(value ? '미세먼지 나쁨 알림을 켰어요.' : '미세먼지 나쁨 알림을 껐어요.');
    } else if (key === 'weatherWarningAlerts') {
      notify(value ? '비·눈·특보 알림을 켰어요.' : '비·눈·특보 알림을 껐어요.');
    } else if (key === 'statusBarWeather') {
      notify(value ? '알림창 날씨를 켰어요.' : '알림창 날씨를 껐어요.');
    } else {
      notify(value ? '알림을 켰어요.' : '알림을 껐어요.');
    }
    setIsSaving(false);
  };

  useEffect(() => {
    if (!hasLoadedStore || !selectedRegion || IS_EXPO_GO) return;
    const runId = ++syncRunRef.current;
    const isLatest = () => runId === syncRunRef.current;
    const syncServerDevice = async () => {
      if (!settings.enabled) {
        if (!serverPushToken) return;
        await registerInOrder({
          city: selectedRegion.city,
          dustSpikeAlerts: false,
          enabled: false,
          expoPushToken: serverPushToken,
          region: selectedRegion.region,
          weatherMorningAlerts: false,
          weatherWarningAlerts: false,
        });
        return;
      }

      let token = serverPushToken;
      if (!token) {
        // 아직 서버에 등록한 적 없음: 서버 알림을 하나도 안 켰으면 등록하지 않는다.
        if (!settings.weatherMorningAlerts && !settings.dustSpikeAlerts && !settings.weatherWarningAlerts) return;
        // 스스로 도는 동기화라 권한 창은 띄우지 않는다. 권한이 없으면 사용자가 알림을 켤 때(askPermission) 다시 돈다.
        token = await requestDustPushToken({ ask: false }).catch(() => null);
        if (!token) return;
        setServerPushToken(token);
        await saveNotificationToken(token);
        if (!isLatest()) return;
      }

      // 아침 알림은 날짜·시작·끝 시간만 서버로 보냅니다. 일정 제목은 보내지 않습니다.
      // 끝 시각은 하루 안에 끝나는 일정만 보냅니다(서버가 그 시간대까지 날씨를 봅니다).
      const calendarEventSummary = settings.weatherMorningAlerts
        ? events.filter((event) => event.date >= todayDateLabel).slice(0, 30)
          .map((event) => ({
            date: event.date,
            time: event.time,
            ...(event.endTime && (!event.endDate || event.endDate === event.date) ? { endTime: event.endTime } : {}),
          }))
        : [];
      await registerInOrder({
        calendarEvents: calendarEventSummary,
        city: selectedRegion.city,
        dustSpikeAlerts: settings.dustSpikeAlerts,
        // 서버 알림을 모두 끄면 서버 기기 정보도 비활성으로 둔다(30일 뒤 삭제 대상).
        enabled: settings.enabled && (settings.weatherMorningAlerts || settings.dustSpikeAlerts || settings.weatherWarningAlerts),
        expoPushToken: token,
        region: selectedRegion.region,
        weatherMorningAlerts: settings.weatherMorningAlerts,
        weatherWarningAlerts: settings.weatherWarningAlerts,
      });
    };

    void syncServerDevice();
  }, [events, hasLoadedStore, permissionAskCount, selectedRegion, serverPushToken, settings.dustSpikeAlerts, settings.enabled, settings.weatherMorningAlerts, settings.weatherWarningAlerts, todayDateLabel]);

  useEffect(() => {
    if (hasLoadedStore) void saveNotificationSettings(settings);
  }, [hasLoadedStore, settings]);

  return { askPermission, settings, hydrate, isSaving, setFixedRegion, updateSetting };
}
