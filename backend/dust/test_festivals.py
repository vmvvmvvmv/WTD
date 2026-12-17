from datetime import date
from unittest.mock import patch

from django.core.cache import cache
from django.test import SimpleTestCase, override_settings

from dust.services.festivals import _parse_items, festivals_for_area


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

    @override_settings(CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}})
    def test_endpoint_filters_by_city_and_ignores_unknown(self):
        cache.clear()
        events = [_event("트리", "2026-12-01", "2027-01-31", "부산광역시 중구")]
        with patch("dust.views.fetch_national_festivals", return_value=events), patch("dust.views.timezone.localdate", return_value=date(2026, 12, 17)):
            ok = self.client.get("/dust/festivals/", {"city": "부산"}, HTTP_X_APP_TEST_TOKEN="")
            unknown = self.client.get("/dust/festivals/", {"city": "어딘가"})
        if ok.status_code == 403:
            self.skipTest("APP_TEST_TOKEN 설정된 환경")
        self.assertEqual([item["title"] for item in ok.json()["items"]], ["트리"])
        self.assertEqual(unknown.json()["items"], [])
