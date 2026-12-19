"""일정 날씨 알림 두 가지.
- 일정 날씨가 바뀌면: 처음엔 비·눈 예보가 없던 일정에 새로 비·눈 예보가 생기면 한 번 알린다.
- 이번 주 일정 날씨: 일요일 저녁, 다음 7일 일정 중 비·눈 오는 일정이 몇 개인지 알린다.
일정은 앱이 보낸 날짜·시작·끝 시각만 쓴다(제목은 서버에 없음). 날씨는 기기의 알림 지역 기준.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Callable

from django.utils import timezone

from dust.midterm_weather import midterm_region_from_lat_lng
from dust.models import DustNotificationLog, NotificationDevice, WeatherMidTermForecast
from dust.services.stations import _current_station_location
from dust.weather_morning_notifications import (
    RAIN_PROBABILITY_THRESHOLD, SOON_QUIET_HOURS, ExpoDeviceNotRegistered, WeatherMorningResult,
    _event_hours, _event_start, _hour, _is_rain, _is_snow, _station_for_region, claim_notification, send_expo_push,
    weather_points_for_region,
)

CHANGE_NOTIFICATION_TYPE = "event_weather_change"
# 처음 봤을 때 비·눈 예보가 없던 일정의 표시. 이 표시가 있는 일정에만 '바뀌었어요'를 보낸다
# (처음부터 비 예보였던 일정은 아침 알림이 알려 준다).
SEEN_DRY_TYPE = "event_weather_seen_dry"
# 2시간 안 일정은 '곧 비' 알림이 맡고, 하루 반 넘게 남은 일정은 예보가 자주 바뀌어 보지 않는다.
CHANGE_WINDOW = (timedelta(hours=2), timedelta(hours=36))
WEEKLY_NOTIFICATION_TYPE = "event_weather_weekly"
WEEKLY_SEND_AT = (6, 20)  # 일요일(weekday 6) 20시대. 날씨 수집(매시 45분)과 함께 돈다.
WEEKDAYS = "월화수목금토일"


def _quiet(local_now: datetime) -> bool:
    return local_now.hour >= SOON_QUIET_HOURS[0] or local_now.hour < SOON_QUIET_HOURS[1]


def _hazard(points: list) -> str | None:
    if any(_is_snow(point) for point in points):
        return "눈"
    if any(_is_rain(point) for point in points):
        return "비"
    return None


def _day_word(day: date, today: date) -> str:
    if day == today:
        return "오늘"
    if day == today + timedelta(days=1):
        return "내일"
    return f"{day.month}월 {day.day}일"


def _push(device: NotificationDevice, title: str, body: str, data: dict, write: Callable[[str], None]) -> str:
    """보내고 'sent', 실패면 'failed', 앱이 지워진 기기면 끄고 'gone'."""
    try:
        send_expo_push(device.expo_push_token, title, body, data)
    except ExpoDeviceNotRegistered:
        device.enabled = False
        device.calendar_events = []
        device.save(update_fields=["enabled", "calendar_events", "updated_at"])
        write(f"Expo device is no longer registered; disabled device for {device.city} {device.region}.")
        return "gone"
    except Exception as exc:
        write(f"Expo push request failed for {device.city} {device.region}: {exc}")
        return "failed"
    device.last_sent_at = timezone.now()
    device.save(update_fields=["last_sent_at", "updated_at"])
    return "sent"


def event_weather_changes(device: NotificationDevice, now: datetime, points_for_day: Callable[[date], list], remember: bool = True) -> list[tuple[datetime, str]]:
    """새로 비·눈 예보가 생긴 일정 [(시작, '비'|'눈')]. 비·눈 예보가 없는 일정은 '없었음' 표시를 남긴다."""
    changes = []
    for event in device.calendar_events or []:
        start = _event_start(event) if isinstance(event, dict) else None
        if not start or not (now + CHANGE_WINDOW[0] <= start <= now + CHANGE_WINDOW[1]):
            continue
        local_start = timezone.localtime(start)
        hours = _event_hours(event)
        points = [point for point in points_for_day(local_start.date()) if _hour(point) in hours]
        if not points:
            continue
        basis = f"{local_start:%Y%m%d%H%M}"
        key = {"device": device, "city": device.city, "region": device.region}
        hazard = _hazard(points)
        if hazard is None:
            if remember:  # dry-run은 기록을 남기지 않는다.
                DustNotificationLog.objects.get_or_create(**key, notification_type=SEEN_DRY_TYPE, basis_key=basis, defaults={"pm10_value": None})
        elif DustNotificationLog.objects.filter(**key, notification_type=SEEN_DRY_TYPE, basis_key=basis).exists():
            changes.append((local_start, hazard))
    return changes


def send_event_weather_change_notifications(now: datetime | None = None, dry_run: bool = False, force: bool = False, write: Callable[[str], None] | None = None) -> WeatherMorningResult:
    write = write or (lambda _message: None)
    now = now or timezone.now()
    local_now = timezone.localtime(now)
    if not force and _quiet(local_now):
        write("Quiet hours; event weather change notifications skipped.")
        return WeatherMorningResult()
    sent = failed = skipped = 0
    cache: dict[tuple[str, str, date], list] = {}
    for device in NotificationDevice.objects.filter(enabled=True, weather_morning_alerts=True):
        if not device.city or not device.region or not device.calendar_events:
            continue

        def points_for_day(day: date, device=device) -> list:
            key = (device.city, device.region, day)
            if key not in cache:
                cache[key] = weather_points_for_region(device.city, device.region, day) or []
            return cache[key]

        changes = event_weather_changes(device, now, points_for_day, remember=not dry_run)
        change_key = lambda start, hazard: {
            "device": device, "notification_type": CHANGE_NOTIFICATION_TYPE, "city": device.city, "region": device.region,
            "basis_key": f"{start:%Y%m%d%H%M}{'snow' if hazard == '눈' else 'rain'}",
        }
        if dry_run:
            changes = [change for change in changes if force or not DustNotificationLog.objects.filter(**change_key(*change)).exists()]
        elif not force:
            # 같은 일정에 같은 날씨는 한 번만. 겹쳐 도는 다른 작업이 먼저 잡았으면 빼고 보낸다.
            changes = [change for change in changes if claim_notification(**change_key(*change))]
        if not changes:
            skipped += 1
            continue
        today = local_now.date()
        lines = [f"{_day_word(start.date(), today)} {start:%H:%M} 일정 시간에 {hazard} 소식이 새로 들어왔습니다." for start, hazard in sorted(changes)[:3]]
        body = "\n".join(lines) + ("\n우산 챙기시면 좋겠습니다." if any(hazard == "비" for _start, hazard in changes) else "\n길이 미끄러울 수 있으니 조심하셔야겠습니다.")
        hazards = "·".join(dict.fromkeys(hazard for _start, hazard in sorted(changes)))
        place = f"{device.city} {device.region}"
        # 접힌 알림에서도 다 보이게 짧은 말머리 + 핵심만, 지역은 본문 앞에(12-19 사용자 결정). 예: '[일정] 내일 14시 비', 여럿이면 '[일정] 2개 비·눈'.
        first_start, first_hazard = min(changes)
        title = (f"[일정] {_day_word(first_start.date(), today)} {_hour_word(first_start)} {first_hazard}" if len(changes) == 1
                 else f"[일정] {len(changes)}개 {hazards}")
        body = f"{place} | {body}"
        if dry_run:
            write(f"[dry-run] {title} - {body}")
            sent += 1
            continue
        outcome = _push(device, title, body, {"type": CHANGE_NOTIFICATION_TYPE, "city": device.city, "region": device.region}, write)
        if outcome == "sent":
            sent += 1
            continue
        failed += 1
        if outcome == "failed" and not force:
            for change in changes:  # 다음 수집 때 다시 보내게 잡은 기록을 푼다.
                DustNotificationLog.objects.filter(**change_key(*change)).delete()
    return WeatherMorningResult(sent=sent, failed=failed, skipped=skipped)


def _midterm_for_region(city: str, region: str, days: list[date]) -> dict[date, WeatherMidTermForecast]:
    """시간별 예보가 없는 먼 날(4일 뒤부터)은 중기예보(오전·오후)를 쓴다."""
    station = _station_for_region(city, region)
    location = _current_station_location(station.sido, station.name) if station else None
    if not location or not days:
        return {}
    reg = midterm_region_from_lat_lng(location["lat"], location["lng"])
    rows = WeatherMidTermForecast.objects.filter(land_reg_id=reg["land_reg_id"], temp_reg_id=reg["temp_reg_id"], forecast_date__in=days)
    latest = rows.order_by("-announced_at").values_list("announced_at", flat=True).first()
    return {row.forecast_date: row for row in rows.filter(announced_at=latest)} if latest else {}


def _midterm_hazard(row: WeatherMidTermForecast, hour: int) -> str | None:
    label, probability = (row.weather_am, row.rain_probability_am) if hour < 12 else (row.weather_pm, row.rain_probability_pm)
    if "눈" in (label or ""):
        return "눈"
    if "비" in (label or "") or "소나기" in (label or "") or (probability is not None and probability >= RAIN_PROBABILITY_THRESHOLD):
        return "비"
    return None


def _hour_word(start: datetime) -> str:
    """14:00 → '14시', 14:30 → '14시 30분'."""
    return f"{start.hour}시" + (f" {start.minute}분" if start.minute else "")


def build_weekly_message(region: str, results: list[tuple[datetime, str | None]]) -> tuple[str, str]:
    """results: 다음 주 일정마다 (시작, '비'|'눈'|None). (제목, 본문)."""
    wet = [(start, hazard) for start, hazard in sorted(results) if hazard]
    names = "·".join(dict.fromkeys(hazard for _start, hazard in wet))
    title = f"[주간] 일정 {len(wet)}개 {names}" if wet else "[주간] 일정 비·눈 없음"
    if not wet:
        return title, f"{region} | 다음 주 일정 {len(results)}개 모두 비·눈 소식은 없겠습니다."
    lines = [f"{region} | 다음 주에는 일정 {len(results)}개 가운데 {len(wet)}개에 비나 눈 소식이 있겠습니다."]
    lines.append(" · ".join(f"{WEEKDAYS[start.weekday()]} {start:%H:%M} {hazard}" for start, hazard in wet[:4]) + (" 등" if len(wet) > 4 else ""))
    return title, "\n".join(lines)


def send_weekly_event_weather_summary(now: datetime | None = None, dry_run: bool = False, force: bool = False, write: Callable[[str], None] | None = None) -> WeatherMorningResult:
    write = write or (lambda _message: None)
    now = now or timezone.now()
    local_now = timezone.localtime(now)
    if not force and (local_now.weekday(), local_now.hour) != WEEKLY_SEND_AT:
        return WeatherMorningResult()
    week_start = local_now.date() + timedelta(days=1)
    week_days = [week_start + timedelta(days=offset) for offset in range(7)]
    sent = failed = skipped = 0
    for device in NotificationDevice.objects.filter(enabled=True, weather_morning_alerts=True):
        if not device.city or not device.region:
            continue
        starts = []
        for event in device.calendar_events or []:
            start = _event_start(event) if isinstance(event, dict) else None
            if start and timezone.localtime(start).date() in week_days:
                starts.append((timezone.localtime(start), _event_hours(event)))
        if not starts:  # 일정이 없으면 보내지 않는다.
            skipped += 1
            continue
        hourly = {day: weather_points_for_region(device.city, device.region, day) or [] for day in {start.date() for start, _hours in starts}}
        midterm = _midterm_for_region(device.city, device.region, [day for day, points in hourly.items() if not points])
        results = []
        for start, hours in starts:
            points = [point for point in hourly[start.date()] if _hour(point) in hours]
            row = midterm.get(start.date())
            results.append((start, _hazard(points) if points else (_midterm_hazard(row, start.hour) if row else None)))
        title, body = build_weekly_message(f"{device.city} {device.region}", results)
        basis = f"{week_start:%Y%m%d}"
        log_key = {"device": device, "notification_type": WEEKLY_NOTIFICATION_TYPE, "city": device.city, "region": device.region, "basis_key": basis}
        if dry_run:
            write(f"[dry-run] {title} - {body}")
            sent += 1
            continue
        if not force and not claim_notification(**log_key):
            skipped += 1
            continue
        outcome = _push(device, title, body, {"type": WEEKLY_NOTIFICATION_TYPE, "city": device.city, "region": device.region}, write)
        if outcome == "sent":
            sent += 1
            continue
        failed += 1
        if outcome == "failed" and not force:
            DustNotificationLog.objects.filter(**log_key).delete()
    return WeatherMorningResult(sent=sent, failed=failed, skipped=skipped)
