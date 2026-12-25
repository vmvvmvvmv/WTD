import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { getHourlyWeather } from '../../api/dustEndpoints';
import { loadWalkLog, saveWalkLog } from '../../storage/appStorage';
import type { CalendarEvent } from '../../types/calendar';
import type { WeatherHourlyItem } from '../../types/weather';
import { askStepPermission, readStepMinutes, startStepLog, stepLogAvailable, stepPermission, stopStepLog } from './stepLog';
import { EMPTY_WALK_LOG, type WalkLog } from './walkLog';
import type { WalkSpan } from './walkMath';
import { syncWalkOnce, weatherDuring } from './walkSync';

// 걸음 기록을 켜 둔 동안 저절로 읽는다: 일정을 불러온 뒤, 앱이 다시 앞으로 올 때, 일정이 바뀔 때, refresh를 부를 때(건강 탭).
export function useWalkLog({ events, home, loaded, unreadable }: {
  events: CalendarEvent[];
  home: { lat: number; lng: number } | null | undefined;
  loaded: boolean;
  unreadable: boolean;
}) {
  const [available] = useState(stepLogAvailable);
  const [log, setLog] = useState<WalkLog | null>(null);
  // 켜 두었는데 휴대폰 설정에서 권한이 꺼진 상태
  const [blocked, setBlocked] = useState(false);
  const [tick, setTick] = useState(0);
  // 비동기 작업이 끝났을 때 최신 값을 보려고 둔다.
  const logRef = useRef<WalkLog>(EMPTY_WALK_LOG);
  const unsavableRef = useRef(false);

  const commit = (next: WalkLog) => {
    logRef.current = next;
    setLog(next);
    // 파일이 있는데 못 읽었으면 이번 실행에서는 덮어쓰지 않는다.
    if (!unsavableRef.current) void saveWalkLog(next);
  };

  useEffect(() => {
    if (!available) return undefined;
    let alive = true;
    void loadWalkLog().then(({ failed, log: stored }) => {
      if (!alive) return;
      unsavableRef.current = failed;
      logRef.current = stored;
      setLog(stored);
    });
    return () => { alive = false; };
  }, [available]);

  const refresh = () => setTick((value) => value + 1);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') setTick((value) => value + 1); });
    return () => subscription.remove();
  }, []);

  const enabled = !!log?.enabled;
  const homeLat = home?.lat;
  const homeLng = home?.lng;
  useEffect(() => {
    if (!enabled || !loaded) return undefined;
    let cancelled = false;
    const isCurrent = () => !cancelled && logRef.current.enabled;
    // 서버로 가는 것은 날씨를 볼 좌표와 날짜뿐이다.
    const weatherOf = async (event: CalendarEvent, span: WalkSpan) => {
      const lat = event.locationLat ?? homeLat;
      const lng = event.locationLng ?? homeLng;
      if (typeof lat !== 'number' || typeof lng !== 'number') return undefined;
      const data = await getHourlyWeather({ date: event.date.replace(/-/g, ''), lat, lng, storedOnly: true });
      return weatherDuring((data?.items ?? []) as WeatherHourlyItem[], span);
    };
    // 일정을 잇달아 바꿀 때 한 번만 읽게 잠깐 모은다.
    const timer = setTimeout(() => {
      void stepPermission().then((allowed) => { if (isCurrent()) setBlocked(!allowed); }, () => undefined);
      void syncWalkOnce({
        apply: (records) => commit({ ...logRef.current, records }),
        events,
        isCurrent,
        now: Date.now(),
        read: readStepMinutes,
        records: logRef.current.records,
        subscribe: startStepLog,
        unreadable,
        weatherOf,
      });
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [enabled, events, homeLat, homeLng, loaded, tick, unreadable]);

  const enable = async (kg: number | null) => {
    const answer = await askStepPermission();
    if (answer !== 'granted') return answer;
    setBlocked(false);
    commit({ ...logRef.current, enabled: true, kg });
    return 'on' as const;
  };
  // 먼저 끈 것으로 바꿔 두어야, 읽던 결과가 늦게 와도 지운 기록이 되살아나지 않는다.
  const disable = async () => {
    commit(EMPTY_WALK_LOG);
    setBlocked(false);
    await stopStepLog().catch(() => undefined);
  };
  const setKg = (kg: number | null) => commit({ ...logRef.current, kg });

  return { available, blocked, disable, enable, enabled, kg: log?.kg ?? null, records: log?.records ?? EMPTY_WALK_LOG.records, refresh, setKg };
}
