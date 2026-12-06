from unittest.mock import Mock, patch

from django.core.cache import cache
from django.test import TestCase

from dust.services import news


def _raw(title, pub, link="https://n.news.naver.com/a/1", original="https://www.example.com/a/1"):
    return {"title": title, "description": "<b>미세먼지</b> &quot;나쁨&quot;", "link": link, "originallink": original, "pubDate": pub}


@patch.object(news, "NAVER_SEARCH_CLIENT_ID", "id")
@patch.object(news, "NAVER_SEARCH_CLIENT_SECRET", "secret")
class WeatherNewsTests(TestCase):
    def setUp(self):
        cache.clear()

    @patch.object(news, "public_api_get")
    def test_merges_queries_dedupes_titles_and_sorts_newest_first(self, api_get):
        api_get.side_effect = [
            Mock(status_code=200, json=Mock(return_value={"items": [_raw("<b>내일</b> 비", "Sat, 06 Dec 2026 09:00:00 +0900")]})),
            Mock(status_code=200, json=Mock(return_value={"items": [_raw("<b>내일</b> 비", "Sat, 06 Dec 2026 10:00:00 +0900"), _raw("먼지 나쁨", "Sat, 06 Dec 2026 11:00:00 +0900")]})),
            Mock(status_code=500, json=Mock(return_value={})),
        ]
        items = news.search_weather_news(limit=5)
        self.assertEqual([item["title"] for item in items], ["먼지 나쁨", "내일 비"])
        self.assertEqual(items[0]["description"], '미세먼지 "나쁨"')
        self.assertEqual(items[0]["source"], "example.com")
        self.assertEqual(api_get.call_args.kwargs["params"]["sort"], "date")

    @patch.object(news, "public_api_get", side_effect=RuntimeError("down"))
    def test_all_queries_failing_raises_unavailable(self, _api_get):
        with self.assertRaises(news.NewsUnavailable):
            news.search_weather_news()

    @patch.dict("os.environ", {"APP_TEST_TOKEN": ""})
    @patch.object(news, "public_api_get")
    def test_view_caches_result(self, api_get):
        api_get.return_value = Mock(status_code=200, json=Mock(return_value={"items": [_raw("한파 특보", "Sat, 06 Dec 2026 09:00:00 +0900")]}))
        first = self.client.get("/dust/news/weather/")
        second = self.client.get("/dust/news/weather/")
        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.json(), first.json())
        self.assertEqual(api_get.call_count, len(news.WEATHER_NEWS_QUERIES))
