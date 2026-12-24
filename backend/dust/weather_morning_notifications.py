from __future__ import annotations

import logging
import os
from collections import Counter
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from time import sleep
from typing import Callable

import requests
from django.utils import timezone

from dust.models import AirQualityStation, DustNotificationLog, ExpoPushTicket, NotificationDevice, WeatherHourlyMeasurement
from dust.services.common import _dfs_grid_from_lat_lng
from dust.services.stations import _current_station_location, _find_air_quality_station, _resolve_station_name
from dust.services.weather import collected_weather_grid


logger = logging.getLogger(__name__)
EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"


def expo_request_headers() -> dict:
    """Expo 대시보드에서 'Enhanced Security for Push Notifications'를 켜면, 이 접근 토큰이 있어야만 푸시를 보낼 수 있다.
    토큰이 없으면 머리글을 붙이지 않는다(보안 설정을 켜기 전과 같은 동작)."""
    token = os.getenv("EXPO_ACCESS_TOKEN", "").strip()
    return {"Authorization": f"Bearer {token}"} if token else {}
LATE_MORNING_HOUR = 10
RAIN_PROBABILITY_THRESHOLD = 60
LOW_TEMPERATURE_THRESHOLD = 0
HIGH_TEMPERATURE_THRESHOLD = 30
STRONG_WIND_THRESHOLD = 8
NOTIFICATION_TYPE = "weather_morning"


@dataclass(frozen=True)
class WeatherMorningResult:
    sent: int = 0
    failed: int = 0
    skipped: int = 0


def parse_target_date(value: str | None) -> date:
    if value:
        return datetime.strptime(value, "%Y-%m-%d").date()
    return timezone.localdate()


def _clock(value) -> tuple[int, int] | None:
    text = str(value or "").strip()[:5]
    if len(text) != 5 or text[2] != ":" or not (text[:2].isdigit() and text[3:].isdigit()):
        return None
    return int(text[:2]), int(text[3:])


def _event_hours(event: dict) -> list[int]:
    """일정이 걸친 시(時). 10:30~12:00이면 10·11시. 끝 시각이 없거나 이상하면 시작한 시만."""
    start = _clock(event.get("time"))
    if not start:
        return []
    end = _clock(event.get("endTime"))
    if not end or end <= start:
        return [start[0]]
    last_hour = end[0] if end[1] else end[0] - 1
    return list(range(start[0], max(start[0], last_hour) + 1))


def hour_text(hour: int, minute: int = 0) -> str:
    """14 → '오후 2시', 14, 30 → '오후 2시 30분'. 0시는 '오전 0시', 하루의 끝(24시)은 '밤 12시'."""
    if hour == 24:
        return "밤 12시"
    text = f"{'오전' if hour < 12 else '오후'} {hour if hour <= 12 else hour - 12}시"
    return f"{text} {minute}분" if minute else text


def hour_range_text(start: tuple[int, int], end: tuple[int, int]) -> str:
    """(14, 0), (16, 0) → '오후 2~4시'. 오전·오후가 갈리거나 분이 있으면 '오전 11시~오후 1시'처럼 다 쓴다."""
    first, last = hour_text(*start), hour_text(*end)
    if first[:2] == last[:2]:
        last = last[3:]
        if not start[1] and not end[1]:
            first = first[:-1]
    return f"{first}~{last}"


def _event_time_range(event: dict) -> str:
    start, end = _clock(event.get("time")), _clock(event.get("endTime"))
    if not start:
        return ""
    return hour_range_text(start, end) if end and end > start else hour_text(*start)


def events_for_date(device: NotificationDevice, target_date: date) -> list[dict]:
    target = target_date.isoformat()
    events = []
    for event in device.calendar_events or []:
        if isinstance(event, dict) and str(event.get("date") or "")[:10] == target:
            events.append(event)
    return events[:3]


def _station_for_region(city: str, region: str) -> AirQualityStation | None:
    station_name = _resolve_station_name(city, region)
    if not station_name:
        return None
    return _find_air_quality_station(city, station_name)


def _grid_for_region(city: str, region: str) -> dict | None:
    station = _station_for_region(city, region)
    if not station:
        return None
    location = _current_station_location(station.sido, station.name)
    if not location:
        return None
    # 이 측정소 격자를 모으지 않으면 가장 가까운 모으는 격자(collected_weather_grid 참고).
    return collected_weather_grid(_dfs_grid_from_lat_lng(location["lat"], location["lng"]))


def _is_rain(point: WeatherHourlyMeasurement) -> bool:
    label = point.label or ""
    pty = str(point.precipitation_type or "").strip()
    return (
        "\ube44" in label
        or pty in {"1", "2", "4", "5", "6"}
        or (point.rain_mm is not None and point.rain_mm > 0)
        or (point.rain_probability is not None and point.rain_probability >= RAIN_PROBABILITY_THRESHOLD)
    )


def _is_windy(point: WeatherHourlyMeasurement) -> bool:
    return point.wind_speed is not None and point.wind_speed >= STRONG_WIND_THRESHOLD


def _is_thunder(point: WeatherHourlyMeasurement) -> bool:
    label = point.label or ""
    lower_label = label.lower()
    return (
        "\ucc9c\ub465" in label
        or "\ubc88\uac1c" in label
        or "\ub099\ub8b0" in label
        or "\ub1cc\uc6b0" in label
        or "thunder" in lower_label
        or "lightning" in lower_label
        or "storm" in lower_label
    )


def _is_snow(point: WeatherHourlyMeasurement) -> bool:
    label = point.label or ""
    pty = str(point.precipitation_type or "").strip()
    return "눈" in label or pty in {"2", "3", "6", "7"}


def weather_points_for_region(city: str, region: str, target_date: date, from_time: datetime | None = None) -> list[WeatherHourlyMeasurement] | None:
    """그날 시간별 예보. from_time을 주면 그 시각(정시) 이후만 — 아침에 보낼 때 지난 새벽 시간은 빼려고."""
    grid = _grid_for_region(city, region)
    if not grid:
        return None
    start = timezone.make_aware(datetime.combine(target_date, time.min))
    if from_time is not None:
        start = max(start, timezone.localtime(from_time).replace(minute=0, second=0, microsecond=0))
    end = timezone.make_aware(datetime.combine(target_date, time.min)) + timedelta(days=1)
    points = list(
        WeatherHourlyMeasurement.objects
        .filter(nx=grid["nx"], ny=grid["ny"], measured_at__gte=start, measured_at__lt=end)
        .order_by("measured_at")
    )
    return points or None


def _hour(point: WeatherHourlyMeasurement) -> int:
    return timezone.localtime(point.measured_at).hour


def hour_blocks_text(hours: list[int], limit: int = 2) -> str:
    """[6, 7, 15, 16, 17] → '오전 6~8시, 오후 3~6시'. 떨어진 시간대를 하나로 부풀리지 않는다."""
    blocks: list[list[int]] = []
    for hour in sorted(set(hours)):
        if blocks and hour == blocks[-1][-1] + 1:
            blocks[-1].append(hour)
        else:
            blocks.append([hour])
    texts = [hour_range_text((block[0], 0), (block[-1] + 1, 0)) for block in blocks[:limit]]
    return ", ".join(texts) + (" 등" if len(blocks) > limit else "")


# 중요한 순서. 첫 줄에는 가장 중요한 한 가지만 쓴다.
HAZARDS = (("천둥·번개", _is_thunder), ("눈", _is_snow), ("비", lambda point: _is_rain(point) and not _is_snow(point)), ("강한 바람", _is_windy))
WEATHER_PHRASES = {
    "천둥·번개": "천둥·번개가 쳐요", "눈": "눈이 와요", "비": "비가 와요", "강한 바람": "바람이 강해요",
    "맑음": "맑아요", "흐림": "흐려요", "구름많음": "구름이 많아요",
}


def _main_weather(points: list) -> tuple[str, list[int]]:
    """(이름, 시들). 비·눈 등이 없으면 가장 많은 하늘 상태(시들은 빈 목록)."""
    for name, matches in HAZARDS:
        hours = [_hour(point) for point in points if matches(point)]
        if hours:
            return name, hours
    sky = Counter(point.label for point in points if point.label).most_common(1)
    return (sky[0][0] if sky else ""), []


def _degrees(low: int, high: int) -> str:
    return f"{low}°" if low == high else f"{low}~{high}°"


def temperature_line(points: list) -> str:
    """'최저 기온은 9°, 최고 기온은 16°예요.' 접힌 알림은 두 줄만 보여서 날씨·챙길 것 다음 줄에 쓴다(12-24 사용자 결정)."""
    values = [round(point.temperature) for point in points if point.temperature is not None]
    if not values:
        return ""
    low, high = min(values), max(values)
    return f"기온은 {low}°예요." if low == high else f"최저 기온은 {low}°, 최고 기온은 {high}°예요."


def _and_join(items: list[str]) -> str:
    """['우산', '바람막이'] → '우산과 바람막이', 셋이면 '우산, 겉옷과 바람막이'. 받침에 따라 과/와."""
    if len(items) == 1:
        return items[0]
    code = ord(items[-2][-1]) - 0xAC00
    josa = "과" if 0 <= code < 11172 and code % 28 else "와"
    return f"{', '.join(items[:-1])}{josa} {items[-1]}"


def bring_text(items: list[str]) -> str:
    """['우산', '바람막이'] → '우산과 바람막이를 챙기면 좋아요.' 앱의 조언 문구(constants/copy.ts)와 같은 말투."""
    code = ord(items[-1][-1]) - 0xAC00
    josa = "을" if 0 <= code < 11172 and code % 28 else "를"
    return f"{_and_join(items)}{josa} 챙기면 좋아요."


def _bring_items(points: list) -> list[str]:
    snow = any(_is_snow(point) for point in points)
    temperatures = [point.temperature for point in points if point.temperature is not None]
    low = round(min(temperatures)) if temperatures else None
    high = round(max(temperatures)) if temperatures else None
    return [item for item, needed in (
        ("우산", snow or any(_is_rain(point) for point in points)),
        ("두꺼운 겉옷", low is not None and low <= LOW_TEMPERATURE_THRESHOLD),
        ("겉옷", low is not None and high is not None and low > LOW_TEMPERATURE_THRESHOLD and high - low >= 10),
        ("바람막이", any(_is_windy(point) for point in points)),
        ("물·양산", high is not None and high >= HIGH_TEMPERATURE_THRESHOLD),
        ("미끄럽지 않은 신발", snow),
    ) if needed]


def build_early_event_message(region: str, start: datetime, points: list) -> tuple[str, str]:
    """7시 전 일정 알림. 예: '오전 6시 일정에 비 예보가 있어요. / '우산을 챙기면 좋아요.' / '기온은 8°예요.'"""
    name, hours = _main_weather(points)
    when = hour_text(start.hour, start.minute)
    first = (f"{when} 일정에 {name} 예보가 있어요." if hours
             else f"{when} 일정 때는 {WEATHER_PHRASES[name]}." if name in WEATHER_PHRASES else f"{when} 일정이 있어요.")
    bring = _bring_items(points)
    return region, "\n".join(line for line in (first, bring_text(bring) if bring else "", temperature_line(points)) if line)


def build_weather_morning_message(region: str, points: list[WeatherHourlyMeasurement], events: list[dict]) -> tuple[str, str]:
    """(제목, 본문). 모든 서버 알림의 제목은 지역, 본문은 날씨와 챙길 것(12-24 사용자 결정). 아침에는 일정 한 줄을 더한다."""
    main, main_hours = _main_weather(points)
    first = (f"{hour_blocks_text(main_hours)}에 {WEATHER_PHRASES[main]}." if main_hours
             else f"오늘은 {WEATHER_PHRASES[main]}." if main in WEATHER_PHRASES else "")
    temperatures = [point.temperature for point in points if point.temperature is not None]
    low = round(min(temperatures)) if temperatures else None
    high = round(max(temperatures)) if temperatures else None
    bring = _bring_items(points)
    lines = [line for line in (first, bring_text(bring) if bring else "", temperature_line(points)) if line]

    # 일정: 시작~끝 시간대 날씨. 같은 시간대는 하나로, 예보가 없는 일정(이미 지남)은 뺀다.
    found = []
    for time_text, start, event_hours in dict.fromkeys((_event_time_range(event), _clock(event.get("time")), tuple(_event_hours(event))) for event in events):
        event_points = [point for point in points if _hour(point) in event_hours]
        if time_text and event_points:
            kinds = [name for name, matches in HAZARDS if any(matches(point) for point in event_points)]
            found.append((time_text, start, kinds, event_points))
    wet = [(start, kinds) for _text, start, kinds, _points in found if kinds]
    if len(found) == 1:
        time_text, _start, kinds, event_points = found[0]
        event_temperatures = [round(point.temperature) for point in event_points if point.temperature is not None]
        temperature_text = ""
        if event_temperatures:
            event_low, event_high = min(event_temperatures), max(event_temperatures)
            if (event_low, event_high) != (low, high):  # 윗줄 기온과 같으면(일정 한 시간짜리 알림) 두 번 쓰지 않는다.
                temperature_text = f" 기온은 {_degrees(event_low, event_high)}예요."
        sky = _main_weather(event_points)[0]
        weather = (f"{time_text} 일정에 {'·'.join(kinds)} 예보가 있어요." if kinds
                   else f"{time_text} 일정 때는 {WEATHER_PHRASES[sky]}." if sky in WEATHER_PHRASES else f"{time_text} 일정이 있어요.")
        lines.append(weather + temperature_text)
    elif found and wet:
        names = "·".join(dict.fromkeys(name for _start, kinds in wet for name in kinds))
        times = ", ".join(hour_text(*start) for start, _kinds in wet[:2]) + (" 등" if len(wet) > 2 else "")
        lines.append(f"일정 {len(found)}개 중 {len(wet)}개({times})에 {names} 예보가 있어요.")
    elif found:
        lines.append(f"일정 {len(found)}개 모두 큰 날씨 변화는 없어요.")
    return region, "\n".join(lines)


class ExpoDeviceNotRegistered(RuntimeError):
    """앱 삭제·토큰 만료로 다시 보내도 성공할 수 없는 기기."""


PUSH_RETRY_DELAYS = (2, 5)  # 초. 아침 알림은 하루 한 번만 돌아, 순간 끊김에 그날 알림을 잃지 않게 그 자리에서 다시 보낸다.


def _post_with_retry(payload: dict):
    """연결 실패·Expo 서버 오류(429·5xx)는 잠깐 쉬고 다시 보낸다. 보낸 뒤 응답만 늦은 것(ReadTimeout)은 다시 보내지 않고 None."""
    for delay in (*PUSH_RETRY_DELAYS, None):
        try:
            response = requests.post(EXPO_PUSH_URL, json=payload, headers=expo_request_headers(), timeout=10)
        except requests.exceptions.ReadTimeout:
            logger.warning("Expo push response timed out; treating as sent to avoid a duplicate")
            return None
        except requests.exceptions.ConnectionError:
            if delay is None:
                raise
        else:
            status = response.status_code
            if delay is None or not (isinstance(status, int) and (status == 429 or status >= 500)):
                return response
        sleep(delay)


def send_expo_push(token: str, title: str, body: str, data: dict) -> None:
    payload = {
        "to": token,
        "title": title,
        "body": body,
        "channelId": "dust-alerts",
        "sound": "default",
        "priority": "high",
        "data": data,
    }
    response = _post_with_retry(payload)
    if response is None:
        return  # 응답이 늦었다: Expo가 이미 보냈을 수 있어 보낸 걸로 친다(두 번 가는 것보다 낫다, 12-20 A안).
    response.raise_for_status()
    response_data = response.json()
    ticket = response_data.get("data") if isinstance(response_data, dict) else None
    if not isinstance(ticket, dict) or ticket.get("status") != "ok":
        details = ticket.get("details") if isinstance(ticket, dict) else None
        if isinstance(details, dict) and details.get("error") == "DeviceNotRegistered":
            raise ExpoDeviceNotRegistered(f"Expo push failed: {response_data}")
        raise RuntimeError(f"Expo push failed: {response_data}")
    # 접수됐다는 뜻일 뿐이다. 실제 전달 여부는 check_push_receipts가 영수증으로 확인한다.
    if ticket.get("id"):
        ExpoPushTicket.objects.get_or_create(ticket_id=ticket["id"], defaults={"expo_push_token": token})


def send_weather_morning_notifications(target_date: date, dry_run: bool = False, force: bool = False, write: Callable[[str], None] | None = None) -> WeatherMorningResult:
    write = write or (lambda _message: None)
    # 서버가 꺼져 있다가 늦게 켜지면 타이머가 놓친 실행을 따라잡는다. 오후에 "아침 날씨"가 가지 않게 막는다.
    if not force and target_date == timezone.localdate() and timezone.localtime().hour >= LATE_MORNING_HOUR:
        write(f"Past {LATE_MORNING_HOUR}:00; morning notifications skipped.")
        return WeatherMorningResult()
    sent = 0
    skipped = 0
    failed = 0
    devices = NotificationDevice.objects.filter(enabled=True, weather_morning_alerts=True)

    for device in devices:
        # 한 기기에서 오류가 나도(날씨 읽기·문장 만들기) 뒤의 기기들은 계속 받게 한다.
        try:
            city = device.city
            region = device.region
            if not city or not region:
                skipped += 1
                continue
            # 오늘 보내는 알림은 지금 시각 이후만 본다(이미 지난 새벽 비는 알리지 않는다).
            from_time = timezone.now() if target_date == timezone.localdate() else None
            points = weather_points_for_region(city, region, target_date, from_time=from_time)
            if not points:
                skipped += 1
                continue
            basis_key = target_date.strftime("%Y%m%d")
            if not force and DustNotificationLog.objects.filter(
                device=device,
                notification_type=NOTIFICATION_TYPE,
                city=city,
                region=region,
                basis_key=basis_key,
            ).exists():
                skipped += 1
                continue

            events = events_for_date(device, target_date)
            title, body = build_weather_morning_message(f"{city} {region}", points, events)
            if dry_run:
                write(f"[dry-run] {title} - {body}")
                sent += 1
                continue
            # 보내기 전에 기록부터 잡는다(claim_notification). 겹쳐 도는 다른 작업이 먼저 잡았으면 보내지 않는다.
            log_key = {"device": device, "notification_type": NOTIFICATION_TYPE, "city": city, "region": region, "basis_key": basis_key}
            if not force and not claim_notification(**log_key):
                skipped += 1
                continue

            try:
                send_expo_push(device.expo_push_token, title, body, {
                    "type": NOTIFICATION_TYPE,
                    "city": city,
                    "region": region,
                    "date": target_date.isoformat(),
                    "hasEvents": bool(events),
                })
            except ExpoDeviceNotRegistered:
                # 매일 실패를 반복하지 않도록 끄고, 더 쓰지 않을 일정 요약도 비운다.
                failed += 1
                device.enabled = False
                device.calendar_events = []
                device.save(update_fields=["enabled", "calendar_events", "updated_at"])
                write(f"Expo device is no longer registered; disabled device for {city} {region}.")
                continue
            except Exception as exc:
                failed += 1
                if not force:
                    DustNotificationLog.objects.filter(**log_key).delete()  # 다음에 다시 보내게 잡은 기록을 푼다.
                write(f"Expo push request failed for {city} {region}: {exc}")
                continue

            DustNotificationLog.objects.update_or_create(
                device=device,
                notification_type=NOTIFICATION_TYPE,
                city=city,
                region=region,
                basis_key=basis_key,
                defaults={"pm10_value": None},
            )
            device.last_sent_at = timezone.now()
            device.save(update_fields=["last_sent_at", "updated_at"])
            sent += 1
        except Exception as exc:
            failed += 1
            write(f"Morning notification failed for {device.city} {device.region}: {exc}")

    return WeatherMorningResult(sent=sent, failed=failed, skipped=skipped)


EARLY_EVENT_NOTIFICATION_TYPE = "weather_early_event"
EARLY_EVENT_BEFORE_HOUR = 7  # 아침 7시 알림보다 먼저 시작하는 일정만 따로 알린다.
# 날씨 수집(매시 45분)과 함께 돈다. 지금부터 45분~1시간 45분 뒤 시작하는 일정을 고르면, 매시간 한 번씩 돌 때 일정마다 약 1시간 전에 한 번 걸린다.
EARLY_EVENT_WINDOW = (timedelta(minutes=45), timedelta(minutes=105))


def _event_start(event: dict) -> datetime | None:
    try:
        start = datetime.strptime(f"{str(event.get('date') or '')[:10]} {str(event.get('time') or '')[:5]}", "%Y-%m-%d %H:%M")
    except ValueError:
        return None
    return timezone.make_aware(start, timezone.get_current_timezone())


def send_early_event_weather_notifications(now: datetime | None = None, dry_run: bool = False, force: bool = False, write: Callable[[str], None] | None = None) -> WeatherMorningResult:
    """7시 전에 시작하는 일정마다, 시작 약 1시간 전에 그 시간 날씨를 한 번 보낸다."""
    write = write or (lambda _message: None)
    now = now or timezone.now()
    sent = skipped = failed = 0
    for device in NotificationDevice.objects.filter(enabled=True, weather_morning_alerts=True):
        if not device.city or not device.region:
            continue
        for event in device.calendar_events or []:
            start = _event_start(event) if isinstance(event, dict) else None
            if not start or timezone.localtime(start).hour >= EARLY_EVENT_BEFORE_HOUR:
                continue
            if not (now + EARLY_EVENT_WINDOW[0] <= start < now + EARLY_EVENT_WINDOW[1]):
                continue
            local_start = timezone.localtime(start)
            basis_key = local_start.strftime("%Y%m%d%H%M")
            if not force and DustNotificationLog.objects.filter(
                device=device, notification_type=EARLY_EVENT_NOTIFICATION_TYPE, city=device.city, region=device.region, basis_key=basis_key,
            ).exists():
                skipped += 1
                continue
            points = [
                point for point in (weather_points_for_region(device.city, device.region, local_start.date()) or [])
                if _hour(point) == local_start.hour
            ]
            if not points:
                skipped += 1
                continue
            title, body = build_early_event_message(f"{device.city} {device.region}", local_start, points)
            if dry_run:
                write(f"[dry-run] {title} - {body}")
                sent += 1
                continue
            log_key = {"device": device, "notification_type": EARLY_EVENT_NOTIFICATION_TYPE, "city": device.city, "region": device.region, "basis_key": basis_key}
            if not force and not claim_notification(**log_key):  # 겹쳐 도는 다른 작업이 먼저 잡았으면 보내지 않는다.
                skipped += 1
                continue
            try:
                send_expo_push(device.expo_push_token, title, body, {
                    "type": EARLY_EVENT_NOTIFICATION_TYPE, "city": device.city, "region": device.region, "date": local_start.date().isoformat(),
                })
            except ExpoDeviceNotRegistered:
                failed += 1
                device.enabled = False
                device.calendar_events = []
                device.save(update_fields=["enabled", "calendar_events", "updated_at"])
                write(f"Expo device is no longer registered; disabled device for {device.city} {device.region}.")
                break
            except Exception as exc:
                failed += 1
                if not force:
                    DustNotificationLog.objects.filter(**log_key).delete()
                write(f"Expo push request failed for {device.city} {device.region}: {exc}")
                continue
            DustNotificationLog.objects.update_or_create(
                device=device, notification_type=EARLY_EVENT_NOTIFICATION_TYPE, city=device.city, region=device.region, basis_key=basis_key,
                defaults={"pm10_value": None},
            )
            sent += 1
    return WeatherMorningResult(sent=sent, failed=failed, skipped=skipped)


def claim_notification(**key) -> bool:
    """보내기 전에 보낸 기록을 먼저 만든다. 고유 키(기기·종류·지역·기준) 덕분에 작업 두 개가 겹쳐도 한쪽만 True를 받는다.
    '기록 확인 → 보내기 → 기록'이면 둘 다 '기록 없음'을 보고 같은 알림이 두 번 갔다(test_concurrency)."""
    return DustNotificationLog.objects.get_or_create(**key, defaults={"pm10_value": None})[1]


SOON_NOTIFICATION_TYPE = "weather_soon"
SOON_QUIET_HOURS = (22, 7)  # 밤 10시~아침 7시는 보내지 않는다(기상특보 알림과 같음).
SOON_KINDS = (
    ("snow", _is_snow, "눈이 와요"),
    ("rain", lambda point: _is_rain(point) and not _is_snow(point), "비가 와요"),
    ("wind", _is_windy, "바람이 강해져요"),
)


def soon_weather_changes(points: list[WeatherHourlyMeasurement], now: datetime) -> list[tuple[int, str, str]]:
    """앞으로 2시간(지금 다음 시·그다음 시) 안에 새로 시작하는 비·눈·강풍. [(시, 종류, 문구)].
    날씨 수집(매시 45분) 직후 돌므로, 다음다음 시는 약 1시간 전에 알리고 다음 시는 예보가 새로 바뀐 경우 바로 알린다.
    바로 앞 시간에도 같은 날씨면 이미 오는 중이라 알리지 않는다."""
    local_now = timezone.localtime(now).replace(minute=0, second=0, microsecond=0)
    by_hour = {timezone.localtime(point.measured_at).replace(minute=0, second=0, microsecond=0): point for point in points}
    changes = []
    for kind, matches, phrase in SOON_KINDS:
        for offset in (1, 2):
            at = local_now + timedelta(hours=offset)
            point, before = by_hour.get(at), by_hour.get(at - timedelta(hours=1))
            if point is not None and matches(point) and not (before is not None and matches(before)):
                changes.append((at.hour, kind, phrase))
                break
    return changes


SOON_BRING = {"rain": ["우산"], "snow": ["우산", "미끄럽지 않은 신발"], "wind": ["바람막이"]}


def build_soon_message(region: str, changes: list[tuple[int, str, str]]) -> tuple[str, str]:
    """예: '오후 2시쯤 비가 와요.' / '우산을 챙기면 좋아요.' 여럿이면 이른 것부터 쓴다."""
    changes = sorted(changes)
    items = list(dict.fromkeys(item for _hour_value, kind, _phrase in changes for item in SOON_BRING[kind]))
    return region, " ".join(f"{hour_text(hour)}쯤 {phrase}." for hour, _kind, phrase in changes) + "\n" + bring_text(items)


def send_weather_soon_notifications(now: datetime | None = None, dry_run: bool = False, force: bool = False, write: Callable[[str], None] | None = None) -> WeatherMorningResult:
    """알림 지역에 곧 비·눈·강풍이 시작될 것 같으면 알린다. 기상특보 알림을 켠 기기에 보낸다."""
    write = write or (lambda _message: None)
    now = now or timezone.now()
    local_now = timezone.localtime(now)
    if not force and (local_now.hour >= SOON_QUIET_HOURS[0] or local_now.hour < SOON_QUIET_HOURS[1]):
        write("Quiet hours; weather soon notifications skipped.")
        return WeatherMorningResult()
    sent = skipped = failed = 0
    points_cache: dict[tuple[str, str], list[WeatherHourlyMeasurement]] = {}
    for device in NotificationDevice.objects.filter(enabled=True, weather_warning_alerts=True):
        city, region = device.city, device.region
        if not city or not region:
            skipped += 1
            continue
        if (city, region) not in points_cache:
            # 자정을 넘는 2시간도 보도록 오늘·내일 예보를 합친다.
            points_cache[(city, region)] = [
                point
                for day in (local_now.date(), local_now.date() + timedelta(days=1))
                for point in (weather_points_for_region(city, region, day) or [])
            ]
        changes = soon_weather_changes(points_cache[(city, region)], now)
        # 같은 날 같은 시에 시작하는 같은 날씨는 한 번만(다음 수집에서 다시 걸려도 보내지 않음).
        fresh = [
            change for change in changes
            if force or not DustNotificationLog.objects.filter(
                device=device, notification_type=SOON_NOTIFICATION_TYPE, city=city, region=region,
                basis_key=f"{local_now:%Y%m%d}{change[0]:02d}{change[1]}",
            ).exists()
        ]
        if not fresh:
            skipped += 1
            continue
        soon_key = lambda change: {"device": device, "notification_type": SOON_NOTIFICATION_TYPE, "city": city, "region": region, "basis_key": f"{local_now:%Y%m%d}{change[0]:02d}{change[1]}"}
        if not dry_run and not force:
            # 겹쳐 도는 다른 작업이 먼저 잡은 알림은 빼고 보낸다.
            fresh = [change for change in fresh if claim_notification(**soon_key(change))]
            if not fresh:
                skipped += 1
                continue
        # 보내지 못하면 잡아 둔 기록을 풀어서 다음 수집 때 다시 보낸다.
        release = lambda: None if force else [DustNotificationLog.objects.filter(**soon_key(change)).delete() for change in fresh]
        first_hour = fresh[0][0]
        title, body = build_soon_message(f"{city} {region}", fresh)
        if dry_run:
            write(f"[dry-run] {title} - {body}")
            sent += 1
            continue
        try:
            send_expo_push(device.expo_push_token, title, body, {
                "type": SOON_NOTIFICATION_TYPE, "city": city, "region": region, "hour": first_hour,
            })
        except ExpoDeviceNotRegistered:
            failed += 1
            device.enabled = False
            device.calendar_events = []
            device.save(update_fields=["enabled", "calendar_events", "updated_at"])
            write(f"Expo device is no longer registered; disabled device for {city} {region}.")
            continue
        except Exception as exc:
            failed += 1
            release()
            write(f"Expo push request failed for {city} {region}: {exc}")
            continue
        for hour, kind, _phrase in fresh:
            DustNotificationLog.objects.update_or_create(
                device=device, notification_type=SOON_NOTIFICATION_TYPE, city=city, region=region,
                basis_key=f"{local_now:%Y%m%d}{hour:02d}{kind}", defaults={"pm10_value": None},
            )
        device.last_sent_at = timezone.now()
        device.save(update_fields=["last_sent_at", "updated_at"])
        sent += 1
    return WeatherMorningResult(sent=sent, failed=failed, skipped=skipped)
