from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Callable

from django.utils import timezone

from dust.airkorea_forecast import forecast_for
from dust.current_dust_service import canonical_sido_name
from dust.models import DustNotificationLog, NotificationDevice, RealtimeDustMeasurement
from dust.weather_morning_notifications import ExpoDeviceNotRegistered, _station_for_region, claim_notification, send_expo_push


NOTIFICATION_TYPE = "dust_spike"
BAD_PM10 = 80  # 에어코리아 PM10 '나쁨' 시작(81 이상)
VERY_BAD_PM10 = 150
MEASUREMENT_MAX_AGE = timedelta(hours=2)
# 밤에는 깨우지 않는다. 밤사이 나빠졌으면 아침 첫 수집 때 한 번 알린다.
QUIET_START_HOUR = 22
QUIET_END_HOUR = 7


@dataclass(frozen=True)
class DustSpikeResult:
    sent: int = 0
    failed: int = 0
    skipped: int = 0


# 에어코리아(환경부) 등급 기준. 미세먼지(PM10) 나쁨 81~150·매우나쁨 151~, 초미세먼지(PM2.5) 나쁨 36~75·매우나쁨 76~.
BAD_PM25 = 35
VERY_BAD_PM25 = 75


def _pm_grade(value: float, bad: float, very_bad: float) -> str | None:
    if value > very_bad:
        return "매우 나쁨"
    if value > bad:
        return "나쁨"
    return None



def build_dust_spike_message(region: str, sido: str, measurement, forecast: tuple[str | None, str | None]) -> tuple[str, str] | None:
    """(제목, 본문). 지금 측정값이 나쁨 이상이면 지금 기준, 아니면 에어코리아 오늘 예보(시도 단위) 기준. 짧게."""
    if measurement is not None:
        names = []
        if measurement.pm10_value is not None and _pm_grade(measurement.pm10_value, BAD_PM10, VERY_BAD_PM10):
            names.append("미세먼지")
        if measurement.pm25_value is not None and _pm_grade(measurement.pm25_value, BAD_PM25, VERY_BAD_PM25):
            names.append("초미세먼지")
        if names:
            worst = max((_pm_grade(v, b, vb) for v, b, vb in ((measurement.pm10_value, BAD_PM10, VERY_BAD_PM10), (measurement.pm25_value, BAD_PM25, VERY_BAD_PM25)) if v is not None and _pm_grade(v, b, vb)), key=lambda grade: grade == "매우 나쁨")
            label = "·".join(names)
            what = "" if label == "미세먼지" else f"{label} "  # 말머리가 이미 '미세먼지'라 겹치지 않게
            return f"[미세먼지] {region} | {what}'{worst}'", f"현재 {label} 농도가 '{worst}' 수준입니다. 외출하실 때는 마스크 챙기시는 게 좋겠습니다."
    grade, _announced = forecast
    if grade in ("나쁨", "매우나쁨"):
        grade_text = "매우 나쁨" if grade == "매우나쁨" else "나쁨"
        return f"[미세먼지] {sido} | 예보 '{grade_text}'",f"오늘 {sido}의 미세먼지 예보는 '{grade_text}'입니다. 외출하실 때는 마스크 챙기시는 게 좋겠습니다."
    return None


def _latest_measurement(station, now: datetime):
    return (
        RealtimeDustMeasurement.objects
        .filter(station=station, measured_at__gte=now - MEASUREMENT_MAX_AGE)
        .exclude(pm10_value__isnull=True, pm25_value__isnull=True)
        .order_by("-measured_at")
        .first()
    )


def _today_forecast(city: str, now: datetime) -> tuple[str | None, str | None]:
    from dust.config import AIRKOREA_SERVICE_KEY  # views가 이 모듈보다 늦게 준비될 수 있어 여기서 가져온다.

    return forecast_for(AIRKOREA_SERVICE_KEY, city, now.date())


def send_dust_spike_notifications(now: datetime | None = None, dry_run: bool = False, force: bool = False, write: Callable[[str], None] | None = None) -> DustSpikeResult:
    write = write or (lambda _message: None)
    now = timezone.localtime(now or timezone.now())
    if not force and (now.hour >= QUIET_START_HOUR or now.hour < QUIET_END_HOUR):
        write("Quiet hours; dust spike notifications skipped.")
        return DustSpikeResult()

    basis_key = now.strftime("%Y%m%d")
    sent = failed = skipped = 0
    message_by_region: dict[tuple[str, str], tuple[str, str] | None] = {}

    for device in NotificationDevice.objects.filter(enabled=True, dust_spike_alerts=True):
        city, region = device.city, device.region
        if not city or not region:
            skipped += 1
            continue
        # 하루 한 번만: 나쁨으로 바뀐 첫 알림 뒤에는 오르내려도 다시 보내지 않는다.
        if not force and DustNotificationLog.objects.filter(
            device=device, notification_type=NOTIFICATION_TYPE, city=city, region=region, basis_key=basis_key,
        ).exists():
            skipped += 1
            continue

        key = (city, region)
        if key not in message_by_region:
            station = _station_for_region(city, region)
            message_by_region[key] = build_dust_spike_message(
                f"{city} {region}",
                canonical_sido_name(city),
                _latest_measurement(station, now) if station else None,
                _today_forecast(city, now),
            )
        message = message_by_region[key]
        if not message:
            skipped += 1
            continue

        title, body = message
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
            send_expo_push(device.expo_push_token, title, body, {"type": NOTIFICATION_TYPE, "city": city, "region": region})
        except ExpoDeviceNotRegistered:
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
            device=device, notification_type=NOTIFICATION_TYPE, city=city, region=region, basis_key=basis_key,
            defaults={"pm10_value": None},
        )
        device.last_sent_at = timezone.now()
        device.save(update_fields=["last_sent_at", "updated_at"])
        sent += 1

    return DustSpikeResult(sent=sent, failed=failed, skipped=skipped)
