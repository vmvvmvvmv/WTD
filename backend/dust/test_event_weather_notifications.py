from datetime import date, datetime
from types import SimpleNamespace
from unittest.mock import patch

from django.test import TestCase
from django.utils import timezone

from dust import event_weather_notifications as module
from dust.models import NotificationDevice


def at(day, hour, minute=0):
    return timezone.make_aware(datetime(2026, 11, day, hour, minute), timezone.get_current_timezone())


def points(day, rainy=()):
    return [
        SimpleNamespace(measured_at=at(day, hour), label="비" if hour in rainy else "맑음", precipitation_type="1" if hour in rainy else "0",
                        rain_mm=2 if hour in rainy else 0, rain_probability=80 if hour in rainy else 10, temperature=15, wind_speed=2)
        for hour in range(24)
    ]


class EventWeatherChangeTests(TestCase):
    def setUp(self):
        # 11월 10일(화) 14:00~16:00 일정. 9일 15시에 확인한다.
        self.device = NotificationDevice.objects.create(
            expo_push_token="ExponentPushToken[change]", city="부산", region="대신동", enabled=True, weather_morning_alerts=True,
            calendar_events=[{"date": "2026-11-10", "time": "14:00", "endTime": "16:00"}],
        )
        self.sent = []

    def run_with(self, forecast, now):
        with patch.object(module, "weather_points_for_region", side_effect=lambda city, region, day: forecast if day.day == 10 else []), \
                patch.object(module, "send_expo_push", side_effect=lambda token, title, body, data: self.sent.append((title, body))):
            return module.send_event_weather_change_notifications(now=now)

    def test_alerts_once_when_a_dry_event_gets_rain(self):
        self.run_with(points(10), at(9, 15))
        self.assertEqual(self.sent, [])
        self.run_with(points(10, rainy={15}), at(9, 16))
        self.assertEqual(len(self.sent), 1)
        self.assertEqual(self.sent[0][0], "[일정 날씨] 부산 대신동 | 내일 14:00 일정에 비 예보")
        self.assertIn("내일 14:00 일정 시간에 비 소식이 새로 들어왔습니다.", self.sent[0][1])
        self.run_with(points(10, rainy={15}), at(9, 17))
        self.assertEqual(len(self.sent), 1)

    def test_event_that_was_rainy_from_the_start_is_not_a_change(self):
        self.run_with(points(10, rainy={14}), at(9, 15))
        self.run_with(points(10, rainy={14}), at(9, 16))
        self.assertEqual(self.sent, [])

    def test_rain_outside_the_event_hours_is_ignored(self):
        self.run_with(points(10), at(9, 15))
        self.run_with(points(10, rainy={18}), at(9, 16))
        self.assertEqual(self.sent, [])

    def test_quiet_hours_send_nothing(self):
        self.run_with(points(10), at(9, 15))
        self.run_with(points(10, rainy={15}), at(9, 23))
        self.assertEqual(self.sent, [])


class WeeklyEventWeatherTests(TestCase):
    def setUp(self):
        # 2026-11-08은 일요일. 다음 주(9~15일) 일정 3개, 그 밖 1개.
        self.device = NotificationDevice.objects.create(
            expo_push_token="ExponentPushToken[weekly]", city="부산", region="대신동", enabled=True, weather_morning_alerts=True,
            calendar_events=[
                {"date": "2026-11-09", "time": "09:00"},
                {"date": "2026-11-10", "time": "14:00"},
                {"date": "2026-11-14", "time": "10:00"},
                {"date": "2026-11-20", "time": "10:00"},
            ],
        )
        self.sent = []

    def run_at(self, now):
        hourly = {9: points(9), 10: points(10, rainy={14})}
        far = {date(2026, 11, 14): SimpleNamespace(weather_am="흐리고 비", weather_pm="흐림", rain_probability_am=70, rain_probability_pm=30)}
        with patch.object(module, "weather_points_for_region", side_effect=lambda city, region, day: hourly.get(day.day, [])), \
                patch.object(module, "_midterm_for_region", return_value=far), \
                patch.object(module, "send_expo_push", side_effect=lambda token, title, body, data: self.sent.append((title, body))):
            return module.send_weekly_event_weather_summary(now=now)

    def test_sunday_evening_summary_counts_wet_events(self):
        self.run_at(at(8, 20, 45))
        self.assertEqual(self.sent, [("[주간 날씨] 부산 대신동 | 다음 주 일정 2개 비", "다음 주에는 일정 3개 가운데 2개에 비나 눈 소식이 있겠습니다.\n화 14:00 비 · 토 10:00 비")])

    def test_sends_once_a_week_and_only_on_sunday_evening(self):
        self.run_at(at(8, 19, 45))
        self.run_at(at(9, 20, 45))
        self.assertEqual(self.sent, [])
        self.run_at(at(8, 20, 45))
        self.run_at(at(8, 20, 50))
        self.assertEqual(len(self.sent), 1)

    def test_dry_week_message(self):
        title, body = module.build_weekly_message("대신동", [(at(9, 9), None), (at(10, 14), None)])
        self.assertEqual(title, "[주간 날씨] 대신동 | 다음 주 일정 비·눈 없음")
        self.assertEqual(body, "다음 주 일정 2개 모두 비·눈 소식은 없겠습니다.")
