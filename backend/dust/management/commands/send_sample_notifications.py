"""알림 모양을 폰에서 보려고 서버 알림 종류마다 예시 하나씩 보낸다. 실제 날씨·기록과 상관없다.
기기 번호 없이 돌리면 기기 목록만 보여 준다."""
import time
from datetime import datetime
from types import SimpleNamespace

from django.core.management.base import BaseCommand
from django.utils import timezone

from dust.event_weather_notifications import build_weekly_message
from dust.models import NotificationDevice
from dust.dust_spike_notifications import build_dust_spike_message
from dust.weather_morning_notifications import build_weather_morning_message, event_weather_title, send_expo_push, soon_title
from dust.weather_warning_notifications import build_warning_message


def sample_messages(region: str) -> list[tuple[str, str]]:
    tz = timezone.get_current_timezone()
    today = timezone.localdate()

    def point(hour, label="맑음", rainy=False, temperature=14.0, wind=2.0):
        return SimpleNamespace(
            label=label, measured_at=timezone.make_aware(datetime(today.year, today.month, today.day, hour), tz),
            precipitation_type="1" if rainy else "0", rain_mm=2 if rainy else 0, rain_probability=80 if rainy else 10,
            temperature=temperature, wind_speed=wind,
        )

    points = [point(7, temperature=9.0), point(8, "비", True), point(9, "비", True), point(10, "흐림"),
              point(13, "흐림", temperature=15.0, wind=9.0), point(14, "흐림", temperature=16.0), point(18, "구름많음", temperature=12.0)]
    early = [point(6, "비", True, temperature=8.0)]
    _title, early_body = build_weather_morning_message(region, early, [{"time": "06:00"}])
    at = lambda hour: timezone.make_aware(datetime(today.year, today.month, today.day, hour), tz)
    return [
        build_weather_morning_message(region, points, [{"time": "09:00", "endTime": "10:00"}, {"time": "14:00"}, {"time": "18:00"}]),
        (event_weather_title(region, "06:00", early), early_body),
        (soon_title(region, [(14, "rain", "")]), "14시쯤 비가 내리겠습니다. 외출하신다면 우산 챙기셔야겠습니다."),
        (f"[일정 날씨] {region} | 내일 14:00 일정에 비 예보", "내일 14:00 일정 시간에 비 소식이 새로 들어왔습니다.\n우산 챙기시면 좋겠습니다."),
        build_weekly_message(region, [(at(9), "비"), (at(14), None), (at(18), "눈")]),
        build_dust_spike_message(region, "", SimpleNamespace(pm10_value=100, pm25_value=None), (None, None)),
        build_warning_message(region, SimpleNamespace(kind="강풍", level="주의보")),
    ]


class Command(BaseCommand):
    help = "Send one sample of every server push type to a device, to check how they look."

    def add_arguments(self, parser):
        parser.add_argument("--device", type=int, help="NotificationDevice id. Without it, list devices.")

    def handle(self, *args, **options):
        if not options["device"]:
            for device in NotificationDevice.objects.filter(enabled=True).order_by("-updated_at")[:20]:
                self.stdout.write(f"{device.id}\t{device.city} {device.region}\t마지막 갱신 {timezone.localtime(device.updated_at):%Y-%m-%d %H:%M}")
            self.stdout.write("보낼 기기 번호를 --device 로 주세요. 앱을 방금 연 기기가 맨 위예요.")
            return
        device = NotificationDevice.objects.get(id=options["device"])
        for title, body in sample_messages(f"{device.city} {device.region}".strip() or "우리 동네"):
            send_expo_push(device.expo_push_token, title, body, {"type": "sample"})
            self.stdout.write(f"sent: {title}")
            time.sleep(1)  # 알림창에 순서대로 쌓이게.
