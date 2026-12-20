from datetime import date
from unittest.mock import patch

from django.core.cache import cache
from django.test import SimpleTestCase, override_settings

from dust.services.festivals import _parse_spots, _plain, _summary, attach_summaries, fetch_winter_spots, spots_for_area, _web_link, fetch_event_detail, _parse_culture_xml, _parse_items, festivals_for_area, merge_events


def _event(title, start, end, address):
    return {"id": title, "title": title, "start": start, "end": end, "address": address, "lat": 35.1, "lng": 129.0, "image": "", "tel": ""}


class FestivalTests(SimpleTestCase):
    def test_parse_keeps_dated_items_and_https_image(self):
        data = {"response": {"body": {"items": {"item": [
            {"title": "온천천 빛축제", "eventstartdate": "20261218", "eventenddate": "20270210", "addr1": "부산광역시 동래구", "mapy": "35.2", "mapx": "129.08", "firstimage": "http://tong.visitkorea.or.kr/a.jpg", "contentid": "1"},
            {"title": "날짜 없음", "eventstartdate": "", "eventenddate": "", "addr1": "부산광역시"},
        ]}}}}
        events = _parse_items(data)
        self.assertEqual([event["title"] for event in events], ["온천천 빛축제"])
        self.assertEqual(events[0]["start"], "2026-12-18")
        self.assertTrue(events[0]["image"].startswith("https://"))

    def test_area_filter_orders_current_then_upcoming_and_long_running_last(self):
        today = date(2026, 12, 17)
        events = [
            _event("상설 드론쇼", "2026-01-01", "2026-12-31", "부산광역시 수영구"),
            _event("다음 주 축제", "2026-12-24", "2026-12-25", "부산광역시 중구"),
            _event("진행 중 트리", "2026-12-04", "2027-01-31", "부산광역시 중구"),
            _event("한 달 뒤", "2027-01-20", "2027-01-21", "부산광역시 중구"),
            _event("서울 행사", "2026-12-18", "2026-12-19", "서울특별시 중구"),
            _event("끝난 행사", "2026-12-01", "2026-12-10", "부산광역시 중구"),
        ]
        self.assertEqual([event["title"] for event in festivals_for_area(events, "부산", today)], ["진행 중 트리", "다음 주 축제", "상설 드론쇼"])
        self.assertEqual([event["title"] for event in festivals_for_area([_event("ACC", "2026-12-18", "2026-12-27", "전남광주통합특별시 동구")], "광주", today)], ["ACC"])

    def test_culture_xml_parses_kind_and_double_escaped_title_and_merge_drops_duplicates(self):
        xml = (
            "<response><body><items>"
            "<item><seq>1</seq><title>뮤직드라마 &amp;amp;lt;불편한 편의점&amp;amp;gt;</title><startDate>20261204</startDate><endDate>20261227</endDate>"
            "<place>어댑터씨어터</place><realmName>뮤지컬/오페라</realmName><area>부산</area><sigungu>수영구</sigungu>"
            "<thumbnail>http://www.culture.go.kr/a.jpg</thumbnail><gpsX>129.11</gpsX><gpsY>35.15</gpsY></item>"
            "<item><seq>2</seq><title>[부산] 크리스마스 빌리지 부산 2026</title><startDate>20261126</startDate><endDate>20261225</endDate>"
            "<place>영화의 전당</place><realmName>행사/축제</realmName><area>부산</area><sigungu>해운대구</sigungu></item>"
            "<item><seq>3</seq><title>전시</title><startDate>20261201</startDate><endDate>20261231</endDate><realmName>전시</realmName></item>"
            "</items></body></response>"
        )
        culture = _parse_culture_xml(xml, "부산")
        self.assertEqual([(event["title"], event["kind"]) for event in culture], [("뮤직드라마 <불편한 편의점>", "공연"), ("크리스마스 빌리지 부산 2026", "축제"), ("전시", "전시")])
        self.assertEqual(culture[0]["address"], "부산 수영구 어댑터씨어터")
        self.assertTrue(culture[0]["image"].startswith("https://"))
        tour = [_event("크리스마스 빌리지 부산 2026", "2026-11-26", "2026-12-25", "부산광역시 해운대구")]
        self.assertEqual([event["title"] for event in merge_events(tour, culture)], ["크리스마스 빌리지 부산 2026", "뮤직드라마 <불편한 편의점>", "전시"])
        forum = _event("부산공립미술관 세계화 전략수립을 위한 정책토론회", "2026-12-18", "2026-12-18", "부산 해운대구")
        self.assertEqual(merge_events([forum], tour)[0]["title"], "크리스마스 빌리지 부산 2026")

    def test_detail_helpers_and_unknown_id(self):
        self.assertEqual(_web_link('<a href="http://www.dongnae.go.kr/x" target="_blank">동래구</a>'), "https://www.dongnae.go.kr/x")
        self.assertEqual(_web_link("www.dongnae.go.kr"), "https://www.dongnae.go.kr")
        self.assertEqual(_web_link("없음"), "")
        self.assertEqual(_plain("첫 줄<br>둘째 &amp;lt;줄&amp;gt;"), "첫 줄\n둘째 <줄>")
        self.assertEqual(_plain("- 평일 16:00~22:00- 주말/크리스마스시즌 11:00~22:00"), "- 평일 16:00~22:00\n- 주말/크리스마스시즌 11:00~22:00")
        self.assertEqual(_plain("- 하절기(3월~9월) 20:00 / 22:00- 동절기(10월~2월) 19:00"), "- 하절기(3월~9월) 20:00 / 22:00\n- 동절기(10월~2월) 19:00")
        # '-'로 시작하지 않는 줄, 지명 사이 '-'는 그대로
        self.assertEqual(_plain("10:00~18:00 (입장 17:00-폐장)"), "10:00~18:00 (입장 17:00-폐장)")
        self.assertEqual(_plain("- 서울-부산 구간 운행"), "- 서울-부산 구간 운행")
        self.assertIsNone(fetch_event_detail("../etc"))
        self.assertIsNone(fetch_event_detail("culture-abc"))

    def test_winter_spots_skip_water_ski_and_put_my_area_first(self):
        data = {"response": {"body": {"items": {"item": [
            {"contentid": "1", "title": "남한강수상스키장", "addr1": "경기도 양평군"},
            {"contentid": "2", "title": "비발디파크 스키장", "addr1": "강원특별자치도 홍천군", "firstimage": "http://x/a.jpg"},
            {"contentid": "3", "title": "곤지암리조트 스키장", "addr1": "경기도 광주시"},
        ]}}}}
        spots = _parse_spots(data, "스키장")
        self.assertEqual([spot["id"] for spot in spots], ["2", "3"])
        self.assertEqual(spots[0]["image"], "https://x/a.jpg")
        self.assertEqual([spot["id"] for spot in spots_for_area(spots, "경기")], ["3", "2"])
        self.assertEqual(fetch_winter_spots(date(2026, 7, 1)), [])

    def test_summary_takes_first_sentence_and_fills_ten_uncached_per_call(self):
        self.assertEqual(_summary("온천천이 빛으로 물든다.  둘째 문장."), "온천천이 빛으로 물든다.")
        self.assertEqual(_summary(""), "")
        self.assertEqual(_summary("해운대구(구청장 김성수)는 빛축제를 연다."), "해운대구는 빛축제를 연다.")
        # 딱딱한 첫 문장(날짜 안내·주최 안내)은 건너뛰고, 영문·숫자뿐인 홍보 문구는 소개로 안 씀
        self.assertEqual(_summary("12월 4일부터 영화의전당에서 열린다. 부산시가 주최한다. 산타 마을이 열린다."), "산타 마을이 열린다.")
        self.assertEqual(_summary("𝙍𝙊𝙎𝘼 𝙇𝙀𝙀 | Touch Me More 2026.12.4 – 12.26 OPENING"), "")
        long = "가" * 100
        self.assertEqual(len(_summary(long)), 70)
        self.assertTrue(_summary(long).endswith("…"))
        events = [_event(f"e{i}", "2026-12-01", "2026-12-31", "부산") for i in range(12)]
        with patch("dust.services.festivals.fetch_event_detail", side_effect=lambda event_id: {"overview": f"{event_id} 소개. 끝"}) as fetch, \
                patch("dust.services.festivals.cache.get", return_value=None):
            result = attach_summaries(events)
        self.assertEqual(fetch.call_count, 10)
        self.assertEqual(result[0]["summary"], "e0 소개.")
        self.assertEqual(result[11]["summary"], "")

    @override_settings(CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}})
    def test_endpoint_filters_by_city_and_ignores_unknown(self):
        cache.clear()
        events = [_event("트리", "2026-12-01", "2027-01-31", "부산광역시 중구")]
        with patch("dust.views.fetch_national_festivals", return_value=events), patch("dust.views.fetch_culture_events", return_value=[]), patch("dust.views.timezone.localdate", return_value=date(2026, 12, 17)):
            ok = self.client.get("/dust/festivals/", {"city": "부산"}, HTTP_X_APP_TEST_TOKEN="")
            unknown = self.client.get("/dust/festivals/", {"city": "어딘가"})
        if ok.status_code == 403:
            self.skipTest("APP_TEST_TOKEN 설정된 환경")
        self.assertEqual([item["title"] for item in ok.json()["items"]], ["트리"])
        self.assertEqual(unknown.json()["items"], [])


class SlowApiTests(SimpleTestCase):
    """관광공사·문화정보원이 느리거나 멈췄을 때: 짧게 기다리고, 실패를 5분 기억해 여는 사람마다 다시 기다리지 않는다."""

    def setUp(self):
        cache.clear()

    def test_failed_list_is_remembered_and_wait_is_short(self):
        from dust.external_api import REQUEST_TIMEOUT
        from dust.services.festivals import fetch_national_festivals
        with patch("dust.services.festivals._service_key", return_value="key"), \
                patch("dust.services.festivals.public_api_get", side_effect=TimeoutError("slow")) as api:
            self.assertIsNone(fetch_national_festivals(date(2026, 12, 20)))
            self.assertIsNone(fetch_national_festivals(date(2026, 12, 20)))
        self.assertEqual(api.call_count, 1)
        self.assertEqual(api.call_args.kwargs["timeout"], REQUEST_TIMEOUT)

    def test_failed_detail_is_remembered(self):
        with patch("dust.services.festivals._service_key", return_value="key"), \
                patch("dust.services.festivals.public_api_get", side_effect=TimeoutError("slow")) as api:
            self.assertIsNone(fetch_event_detail("123"))
            self.assertIsNone(fetch_event_detail("123"))
        self.assertEqual(api.call_count, 1)

    @patch.dict("os.environ", {"APP_TEST_TOKEN": ""})
    def test_view_marks_unavailable_only_when_failure_left_it_empty(self):
        with patch("dust.views.fetch_national_festivals", return_value=None), patch("dust.views.fetch_culture_events", return_value=[]), \
                patch("dust.views.fetch_winter_spots", return_value=[]):
            failed = self.client.get("/dust/festivals/", {"city": "부산"}).json()
        with patch("dust.views.fetch_national_festivals", return_value=[]), patch("dust.views.fetch_culture_events", return_value=[]), \
                patch("dust.views.fetch_winter_spots", return_value=[]):
            empty = self.client.get("/dust/festivals/", {"city": "부산"}).json()
        self.assertEqual((failed["unavailable"], empty["unavailable"]), (True, False))
