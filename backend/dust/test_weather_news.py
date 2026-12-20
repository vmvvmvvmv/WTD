from unittest.mock import Mock, patch

from django.core.cache import cache
from django.test import TestCase

from dust.services import news


def _raw(title, pub, link="https://n.news.naver.com/a/1", original="https://www.example.com/a/1"):
    return {"title": title, "description": "<b>미세먼지</b> &quot;나쁨&quot;", "link": link, "originallink": original, "pubDate": pub}


@patch.object(news, "NAVER_SEARCH_CLIENT_ID", "id")
@patch.object(news, "NAVER_SEARCH_CLIENT_SECRET", "secret")
@patch.object(news, "_article_image", lambda url: "")
class WeatherNewsTests(TestCase):
    def setUp(self):
        cache.clear()

    @patch.object(news, "public_api_get")
    def test_merges_queries_dedupes_titles_and_sorts_newest_first(self, api_get):
        api_get.side_effect = [
            Mock(status_code=200, json=Mock(return_value={"items": [_raw("<b>내일</b> 비", "Sat, 06 Dec 2026 09:00:00 +0900")]})),
            Mock(status_code=200, json=Mock(return_value={"items": [_raw("<b>내일</b> 비", "Sat, 06 Dec 2026 10:00:00 +0900"), _raw("미세먼지 나쁨", "Sat, 06 Dec 2026 11:00:00 +0900")]})),
            Mock(status_code=500, json=Mock(return_value={})),
        ]
        items = news.search_weather_news(limit=5)
        self.assertEqual([item["title"] for item in items], ["미세먼지 나쁨", "내일 비"])
        self.assertEqual(items[0]["description"], '미세먼지 "나쁨"')
        self.assertEqual(items[0]["source"], "example.com")
        self.assertEqual(api_get.call_args.kwargs["params"]["sort"], "date")

    def test_major_outlet_photo_and_urgent_rank_first(self):
        now = news.datetime(2026, 12, 6, 12, tzinfo=news.timezone.utc)
        local = news._news_item(_raw("내일 비", "Sat, 06 Dec 2026 20:50:00 +0900", original="https://www.localnews.kr/1"))
        major = news._news_item(_raw("내일 비 소식", "Sat, 06 Dec 2026 18:00:00 +0900", original="https://news.kbs.co.kr/1"))
        urgent = news._news_item(_raw("강원 한파특보", "Sat, 06 Dec 2026 18:00:00 +0900", original="https://news.kbs.co.kr/2"))
        self.assertEqual(major["source"], "KBS")
        ranked = sorted([local, major, urgent], key=lambda item: news._news_score(item, now), reverse=True)
        self.assertEqual([item["title"] for item in ranked], ["강원 한파특보", "내일 비 소식", "내일 비"])
        local["imageUrl"] = "https://img.localnews.kr/1.jpg"
        self.assertGreater(news._news_score(local, now), news._news_score({**local, "imageUrl": ""}, now))

    def test_keeps_only_titles_with_weather_words(self):
        kept = ["잦은 비에 우박까지", "내일 눈 소식", "비 그치고 기온 뚝", "강원 한파특보", "주말 미세먼지 '나쁨'…외출 땐 마스크"]
        dropped = ["[AI야 나랑 놀자] 믿을 수 있는 비서", "사천, 녹색쌈지숲 조성 완료", "눈길 끄는 신제품", "\"관측 이래 최악\" 3000억 지원",
                   # 날씨 낱말은 있지만 정책·업계 기사
                   "전북환경청, 미세먼지 계절관리제", "부산시, 미세먼지 저감 대책 추진", "한파 특수에 패딩 매출 껑충", "폭염 관련주 강세"]
        for title in kept:
            self.assertIsNotNone(news._news_item(_raw(title, "Sat, 06 Dec 2026 09:00:00 +0900")), title)
        for title in dropped:
            self.assertIsNone(news._news_item(_raw(title, "Sat, 06 Dec 2026 09:00:00 +0900")), title)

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


class ArticleImageTests(TestCase):
    @patch.object(news.requests, "get")
    def test_reads_og_image_and_keeps_only_https(self, get):
        page = b'<html><head><meta property="og:image" content="https://img.example.com/a.jpg?x=1&amp;y=2"></head>'
        get.return_value.__enter__.return_value = Mock(status_code=200, encoding="utf-8", iter_content=Mock(return_value=[page]))
        self.assertEqual(news._article_image("https://news.example.com/1"), "https://img.example.com/a.jpg?x=1&y=2")
        page = b'<meta content="http://img.example.com/a.jpg" property="og:image"></head>'
        get.return_value.__enter__.return_value = Mock(status_code=200, encoding="utf-8", iter_content=Mock(return_value=[page]))
        self.assertEqual(news._article_image("https://news.example.com/1"), "")
        page = b'<meta property="og:image" content="https://jtv.co.kr/kakao_logo.jpg"></head>'
        get.return_value.__enter__.return_value = Mock(status_code=200, encoding="utf-8", iter_content=Mock(return_value=[page]))
        self.assertEqual(news._article_image("https://news.example.com/1"), "")

    @patch.object(news.requests, "get")
    def test_does_not_open_local_addresses(self, get):
        self.assertEqual(news._article_image("http://127.0.0.1/admin"), "")
        self.assertEqual(news._article_image("http://localhost/x"), "")
        get.assert_not_called()


@patch.object(news, "NAVER_SEARCH_CLIENT_ID", "id")
@patch.object(news, "NAVER_SEARCH_CLIENT_SECRET", "secret")
@patch.object(news, "_article_image", lambda url: "")
class RegionalWeatherNewsTests(TestCase):
    def setUp(self):
        cache.clear()

    def test_user_area_ranks_first_and_other_areas_drop(self):
        now = news.datetime(2026, 12, 6, 12, tzinfo=news.timezone.utc)
        pub = "Sat, 06 Dec 2026 18:00:00 +0900"
        national = news._news_item(_raw("내일 전국 비", pub, original="https://news.kbs.co.kr/1"))
        local = news._news_item(_raw("부산 밤부터 비", pub, original="https://www.busannews.kr/1"))
        busan_paper = news._news_item(_raw("내일 오전까지 비", pub, original="https://www.busan.com/1"))
        self.assertEqual(busan_paper["source"], "부산일보")
        # 제목에 '부산'이 없어도 부산 사용자에겐 내 지역 기사, 대구 사용자에겐 전국 기사로 친다.
        self.assertEqual(news._area_rank(busan_paper, "부산"), 2)
        self.assertEqual(news._area_rank(busan_paper, "대구"), 1)
        self.assertEqual(news._news_item(_raw("부산 비", pub, original="https://busanmbc.co.kr/1"))["source"], "부산MBC")
        # '남부'는 부산 사용자에게 내 지역, 서울 사용자에겐 아님. 그래서 큰 언론사 '남부' 기사가 작은 매체 '부산' 기사보다 앞.
        south = news._news_item(_raw("내일 남부·동해안에 비", pub, original="https://news.kbs.co.kr/9"))
        self.assertEqual(news._area_rank(south, "부산"), 2)
        self.assertEqual(news._area_rank(south, "서울"), 1)
        self.assertGreater(news._sort_key(south, now, "부산"), news._sort_key(local, now, "부산"))
        other = news._news_item(_raw("대구 밤부터 비", pub, original="https://news.kbs.co.kr/2"))
        local_major = news._news_item(_raw("부산 내일 비 그쳐", "Sat, 06 Dec 2026 12:00:00 +0900", original="https://news.kbs.co.kr/3"))
        local["imageUrl"] = "https://img.busannews.kr/1.jpg"  # 사진·최신이어도 큰 언론사가 먼저
        ranked = sorted([national, other, local, local_major], key=lambda item: news._sort_key(item, now, "부산"), reverse=True)
        self.assertEqual([item["title"] for item in ranked], ["부산 내일 비 그쳐", "부산 밤부터 비", "내일 전국 비", "대구 밤부터 비"])

    @patch.dict("os.environ", {"APP_TEST_TOKEN": ""})
    @patch.object(news, "public_api_get")
    def test_view_adds_area_query_and_ignores_unknown_city(self, api_get):
        api_get.return_value = Mock(status_code=200, json=Mock(return_value={"items": []}))
        self.client.get("/dust/news/weather/", {"city": "부산광역시"})
        queries = [call.kwargs["params"]["query"] for call in api_get.call_args_list]
        self.assertIn("부산 날씨", queries)
        api_get.reset_mock()
        self.client.get("/dust/news/weather/", {"city": "아무거나"})
        queries = [call.kwargs["params"]["query"] for call in api_get.call_args_list]
        self.assertEqual(queries, list(news.WEATHER_NEWS_QUERIES))


@patch.dict("os.environ", {"APP_TEST_TOKEN": ""})
class NewsFailureMemoTests(TestCase):
    """네이버가 멈췄을 때 뉴스 탭을 여는 사람마다 다시 기다리지 않게 실패를 2분 기억한다."""

    def setUp(self):
        cache.clear()

    def test_failure_is_remembered(self):
        with patch("dust.views.search_weather_news", side_effect=news.NewsUnavailable()) as search:
            first = self.client.get("/dust/news/weather/")
            second = self.client.get("/dust/news/weather/")
        self.assertEqual((first.status_code, second.status_code), (503, 503))
        self.assertEqual(search.call_count, 1)
