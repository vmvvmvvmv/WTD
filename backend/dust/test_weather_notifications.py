from datetime import datetime, timedelta
from types import SimpleNamespace

from django.test import SimpleTestCase
from django.utils import timezone

from dust.weather_morning_notifications import build_early_event_message, build_soon_message, build_weather_morning_message, hour_blocks_text, hour_range_text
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
        self.assertEqual(hour_blocks_text([6, 7, 15, 16, 17]), '오전 6~8시, 오후 3~6시')
        self.assertEqual(hour_blocks_text([6, 9, 12]), '오전 6~7시, 오전 9~10시 등')

    def test_noon_midnight_and_minutes(self):
        self.assertEqual(hour_range_text((11, 0), (13, 0)), '오전 11시~오후 1시')
        self.assertEqual(hour_range_text((12, 0), (15, 0)), '오후 12~3시')
        self.assertEqual(hour_range_text((21, 0), (24, 0)), '오후 9시~밤 12시')
        self.assertEqual(hour_range_text((0, 0), (1, 30)), '오전 0시~1시 30분')


class WeatherMorningMessageTests(SimpleTestCase):
    def test_title_is_region_and_body_has_weather_and_items(self):
        points = [point(7, temperature=12.0), point(8, label='비', rain_probability=80), point(9, label='비'),
                  point(13, wind_speed=9.4), point(14, temperature=19.0, wind_speed=8.2)]
        title, body = build_weather_morning_message('강남구', points, [])
        self.assertEqual(title, '강남구')
        self.assertEqual(body, '오전 8~10시에 비가 와요.\n우산과 바람막이를 챙기면 좋아요.\n최저 기온은 12°, 최고 기온은 19°예요.')

    def test_snow_comes_before_rain(self):
        points = [point(7, temperature=-3.0), point(8, label='눈', pty='3', temperature=-1.0), point(14, temperature=4.0)]
        _, body = build_weather_morning_message('강남구', points, [])
        self.assertEqual(body, '오전 8~9시에 눈이 와요.\n우산, 두꺼운 겉옷과 미끄럽지 않은 신발을 챙기면 좋아요.\n최저 기온은 -3°, 최고 기온은 4°예요.')

    def test_snow_with_high_probability_is_not_called_rain(self):
        _, body = build_weather_morning_message('강남구', [point(9, label='눈', pty='3', rain_probability=80)], [{'time': '09:00'}])
        self.assertEqual(body.splitlines()[-1], '오전 9시 일정에 눈 예보가 있어요.')

    def test_thunder_is_the_main_weather(self):
        _, body = build_weather_morning_message('강남구', [point(15, label='천둥번개')], [])
        self.assertEqual(body, '오후 3~4시에 천둥·번개가 쳐요.\n기온은 18°예요.')

    def test_calm_day_shows_sky(self):
        _, body = build_weather_morning_message('강남구', [point(9, temperature=20.0), point(15, label='흐림', temperature=23.0), point(16, label='흐림', temperature=21.0)], [])
        self.assertEqual(body, '오늘은 흐려요.\n최저 기온은 20°, 최고 기온은 23°예요.')

    def test_big_range_and_heat(self):
        _, body = build_weather_morning_message('강남구', [point(7, temperature=19.0), point(14, temperature=31.0)], [])
        self.assertEqual(body, '오늘은 맑아요.\n겉옷과 물·양산을 챙기면 좋아요.\n최저 기온은 19°, 최고 기온은 31°예요.')

    def test_events_are_one_line(self):
        points = [point(9), point(15, label='비', rain_probability=80), point(16)]
        _, body = build_weather_morning_message('강남구', points, [{'time': '09:00'}, {'time': '15:30', 'title': '병원'}])
        self.assertEqual(body.splitlines()[-1], '일정 2개 중 1개(오후 3시 30분)에 비 예보가 있어요.')
        self.assertNotIn('병원', body)  # 일정 제목은 서버에 두지 않으므로 문구에도 쓰지 않는다.
        _, dry = build_weather_morning_message('강남구', [point(9), point(10)], [{'time': '09:00'}, {'time': '10:00'}])
        self.assertEqual(dry.splitlines()[-1], '일정 2개 모두 큰 날씨 변화는 없어요.')

    def test_single_event_keeps_its_weather_and_end_time(self):
        points = [point(10, temperature=17.0), point(11, label='비', temperature=16.0), point(12, temperature=19.0)]
        _, body = build_weather_morning_message('강남구', points, [{'time': '10:00', 'endTime': '12:00'}])
        # 10:00에 시작해도 11시 비까지 본다. 12:00에 끝나므로 12시는 넣지 않는다.
        self.assertEqual(body.splitlines()[-1], '오전 10시~오후 12시 일정에 비 예보가 있어요. 기온은 16~17°예요.')
        _, clear = build_weather_morning_message('강남구', [point(9)], [{'time': '09:00'}])
        # 한 시간짜리 일정은 윗줄 기온과 같아서 기온을 두 번 쓰지 않는다.
        self.assertEqual(clear, '오늘은 맑아요.\n기온은 18°예요.\n오전 9시 일정 때는 맑아요.')

    def test_past_event_without_forecast_is_skipped(self):
        _, body = build_weather_morning_message('강남구', [point(9)], [{'time': '06:00', 'endTime': '07:00'}])
        self.assertNotIn('일정', body)


class OtherMessageTests(SimpleTestCase):
    """제목은 지역, 본문은 날씨와 챙길 것."""

    def test_early_event(self):
        start = datetime(2026, 10, 11, 6, 30)
        self.assertEqual(build_early_event_message('강남구', start, [point(6, label='비', rain_probability=80)]),
                         ('강남구', '오전 6시 30분 일정에 비 예보가 있어요.\n우산을 챙기면 좋아요.\n기온은 18°예요.'))
        self.assertEqual(build_early_event_message('강남구', start, [point(6)])[1], '오전 6시 30분 일정 때는 맑아요.\n기온은 18°예요.')

    def test_soon(self):
        self.assertEqual(build_soon_message('강남구', [(14, 'rain', '비가 와요')]), ('강남구', '오후 2시쯤 비가 와요.\n우산을 챙기면 좋아요.'))
        self.assertEqual(build_soon_message('강남구', [(15, 'wind', '바람이 강해져요'), (14, 'snow', '눈이 와요')])[1],
                         '오후 2시쯤 눈이 와요. 오후 3시쯤 바람이 강해져요.\n우산, 미끄럽지 않은 신발과 바람막이를 챙기면 좋아요.')

    def test_warning(self):
        self.assertEqual(build_warning_message('강남구', SimpleNamespace(kind='강풍', level='주의보')),
                         ('강남구', '강풍주의보가 발효 중이에요.\n외출과 운전에 주의해 주세요.'))
