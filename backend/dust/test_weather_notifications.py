from datetime import datetime, timedelta
from types import SimpleNamespace

from django.test import SimpleTestCase
from django.utils import timezone

from dust.weather_morning_notifications import build_weather_morning_message, event_weather_title, hour_blocks_text, soon_title
from dust.weather_warning_notifications import build_warning_message


def point(hour, *, label='맑음', pty='0', rain_mm=None, rain_probability=10, temperature=18.0, wind_speed=2.0):
    measured_at = timezone.make_aware(datetime(2026, 10, 11, 0, 0)) + timedelta(hours=hour)
    return SimpleNamespace(
        label=label,
        measured_at=measured_at,
        precipitation_type=pty,
        rain_mm=rain_mm,
        rain_probability=rain_probability,
        temperature=temperature,
        wind_speed=wind_speed,
    )


class HourBlocksTests(SimpleTestCase):
    def test_separate_blocks_are_not_merged(self):
        self.assertEqual(hour_blocks_text([6, 7, 15, 16, 17]), '6~8시, 15~18시')
        self.assertEqual(hour_blocks_text([6, 9, 12]), '6~7시, 9~10시 등')


class WeatherMorningMessageTests(SimpleTestCase):
    def test_title_has_main_weather_and_body_is_short(self):
        points = [point(7, temperature=12.0), point(8, label='비', rain_probability=80), point(9, label='비'),
                  point(13, wind_speed=9.4), point(14, temperature=19.0, wind_speed=8.2)]
        title, body = build_weather_morning_message('강남구', points, [])
        self.assertEqual(title, '[아침 날씨] 강남구 | 8~10시 비 소식')
        self.assertEqual(body, '기온은 12~19°입니다. 우산과 바람막이 챙기셔야겠습니다.')

    def test_snow_comes_before_rain_in_title(self):
        points = [point(7, temperature=-3.0), point(8, label='눈', pty='3', temperature=-1.0), point(14, temperature=4.0)]
        title, body = build_weather_morning_message('강남구', points, [])
        self.assertEqual(title, '[아침 날씨] 강남구 | 8~9시 눈 소식')
        self.assertEqual(body, '기온은 -3~4°입니다. 두꺼운 겉옷 챙기셔야겠습니다.')

    def test_thunder_is_the_main_weather(self):
        title, _ = build_weather_morning_message('강남구', [point(15, label='천둥번개')], [])
        self.assertEqual(title, '[아침 날씨] 강남구 | 15~16시 천둥·번개 소식')

    def test_calm_day_shows_sky(self):
        title, body = build_weather_morning_message('강남구', [point(9, temperature=20.0), point(15, label='흐림', temperature=23.0), point(16, label='흐림', temperature=21.0)], [])
        self.assertEqual(title, '[아침 날씨] 강남구 | 흐림')
        self.assertEqual(body, '기온은 20~23°입니다.')

    def test_big_range_and_heat(self):
        _, body = build_weather_morning_message('강남구', [point(7, temperature=19.0), point(14, temperature=31.0)], [])
        self.assertEqual(body, '기온은 19~31°입니다. 겉옷과 물·양산 챙기셔야겠습니다.')

    def test_events_are_one_line(self):
        points = [point(9), point(15, label='비', rain_probability=80), point(16)]
        _, body = build_weather_morning_message('강남구', points, [{'time': '09:00'}, {'time': '15:30', 'title': '병원'}])
        self.assertEqual(body.splitlines()[-1], '일정 2개 가운데 1개(15:30)에 비 소식이 있습니다.')
        self.assertNotIn('병원', body)  # 일정 제목은 서버에 두지 않으므로 문구에도 쓰지 않는다.
        _, dry = build_weather_morning_message('강남구', [point(9), point(10)], [{'time': '09:00'}, {'time': '10:00'}])
        self.assertEqual(dry.splitlines()[-1], '일정 2개 모두 큰 날씨 변화는 없겠습니다.')

    def test_single_event_keeps_its_weather_and_end_time(self):
        points = [point(10, temperature=17.0), point(11, label='비', temperature=16.0), point(12, temperature=19.0)]
        _, body = build_weather_morning_message('강남구', points, [{'time': '10:00', 'endTime': '12:00'}])
        # 10:00에 시작해도 11시 비까지 본다. 12:00에 끝나므로 12시는 넣지 않는다.
        self.assertEqual(body.splitlines()[-1], '10:00~12:00 일정 시간에 비 소식이 있습니다. 기온은 16~17°입니다.')
        _, clear = build_weather_morning_message('강남구', [point(9)], [{'time': '09:00'}])
        # 한 시간짜리 일정(이른 일정 알림)은 윗줄 기온과 같아서 기온을 두 번 쓰지 않는다.
        self.assertEqual(clear, '기온은 18°입니다.\n09:00 일정 시간 날씨는 맑음입니다.')

    def test_past_event_without_forecast_is_skipped(self):
        _, body = build_weather_morning_message('강남구', [point(9)], [{'time': '06:00', 'endTime': '07:00'}])
        self.assertNotIn('06:00', body)


class NewsTitleTests(SimpleTestCase):
    """알림 제목은 뉴스 말머리([아침 날씨] 등) + 짧은 헤드라인."""

    def test_early_event_soon_and_warning_titles(self):
        self.assertEqual(event_weather_title('강남구', '06:00', [point(6, label='비', rain_probability=80)]), '[일정 날씨] 강남구 | 06:00 비 예보')
        self.assertEqual(event_weather_title('강남구', '06:00', [point(6)]), '[일정 날씨] 강남구 | 06:00 맑음')
        self.assertEqual(soon_title('강남구', [(15, 'wind', ''), (14, 'rain', '')]), '[날씨 속보] 강남구 | 14시쯤 비 소식')
        self.assertEqual(build_warning_message('강남구', SimpleNamespace(kind='강풍', level='주의보'))[0], '[기상특보] 강남구 | 강풍주의보 발효')
