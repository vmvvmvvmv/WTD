from unittest.mock import Mock, patch

from django.test import TestCase

from dust.services import places


class NaverPlaceSearchTests(TestCase):
    def setUp(self):
        from django.core.cache import cache
        cache.clear()

    @patch.object(places, "NAVER_API_HUB_CLIENT_ID", "hub-id")
    @patch.object(places, "NAVER_API_HUB_CLIENT_SECRET", "hub-secret")
    @patch.object(places, "public_api_get")
    def test_hub_search_caps_size_and_keeps_result_order_and_links(self, api_get):
        api_get.return_value = Mock(status_code=200, json=Mock(return_value={"items": [
            {"title": "첫 장소", "mapx": "1270000000", "mapy": "375000000", "link": "https://example.com/first"},
            {"title": "둘째 장소", "mapx": "1280000000", "mapy": "355000000", "link": "https://example.com/second"},
        ]}))

        items = places.search_naver_places("서울 은행", 20)

        self.assertEqual(api_get.call_args.args[0], places.NAVER_API_HUB_LOCAL_SEARCH_URL)
        self.assertEqual(api_get.call_args.kwargs["params"], {"query": "서울 은행", "display": 5})
        self.assertEqual(api_get.call_args.kwargs["headers"], {
            "X-NCP-APIGW-API-KEY-ID": "hub-id", "X-NCP-APIGW-API-KEY": "hub-secret",
        })
        self.assertEqual([(item["label"], item["link"]) for item in items], [
            ("첫 장소", "https://example.com/first"),
            ("둘째 장소", "https://example.com/second"),
        ])

    @patch.object(places, "NAVER_API_HUB_CLIENT_ID", "")
    @patch.object(places, "NAVER_API_HUB_CLIENT_SECRET", "")
    @patch.object(places, "NAVER_SEARCH_CLIENT_ID", "legacy-id")
    @patch.object(places, "NAVER_SEARCH_CLIENT_SECRET", "legacy-secret")
    @patch.object(places, "public_api_get")
    def test_legacy_search_remains_available(self, api_get):
        api_get.return_value = Mock(status_code=200, json=Mock(return_value={"items": []}))

        self.assertEqual(places.search_naver_places("은행", 1), [])
        self.assertEqual(api_get.call_args.args[0], places.NAVER_LOCAL_SEARCH_URL)
        self.assertEqual(api_get.call_args.kwargs["headers"], {
            "X-Naver-Client-Id": "legacy-id", "X-Naver-Client-Secret": "legacy-secret",
        })

    @patch.object(places, "NAVER_MAP_CLIENT_ID", "map-id")
    @patch.object(places, "NAVER_MAP_CLIENT_SECRET", "map-secret")
    @patch.object(places, "public_api_get")
    def test_address_like_query_uses_geocode(self, api_get):
        api_get.return_value = Mock(status_code=200, json=Mock(return_value={"status": "OK", "addresses": [
            {"roadAddress": "서울특별시 강남구 영동대로 513", "jibunAddress": "서울특별시 강남구 삼성동 159", "x": "127.0594", "y": "37.5116"},
            {"roadAddress": "", "jibunAddress": "", "x": "127", "y": "37"},
        ]}))

        items = places.geocode_address("영동대로 513")

        self.assertEqual(api_get.call_args.args[0], places.NAVER_GEOCODE_URL)
        self.assertEqual(api_get.call_args.kwargs["headers"], {"X-NCP-APIGW-API-KEY-ID": "map-id", "X-NCP-APIGW-API-KEY": "map-secret"})
        self.assertEqual([(item["label"], item["address"], item["lat"], item["lng"]) for item in items], [
            ("서울특별시 강남구 영동대로 513", "서울특별시 강남구 삼성동 159", 37.5116, 127.0594),
        ])

    @patch.object(places, "NAVER_MAP_CLIENT_ID", "map-id")
    @patch.object(places, "NAVER_MAP_CLIENT_SECRET", "map-secret")
    @patch.object(places, "public_api_get")
    def test_place_names_and_missing_secret_skip_geocode(self, api_get):
        self.assertEqual(places.geocode_address("코엑스"), [])
        with patch.object(places, "NAVER_MAP_CLIENT_SECRET", ""):
            self.assertEqual(places.geocode_address("영동대로 513"), [])
        api_get.assert_not_called()

    @patch.dict("os.environ", {"APP_TEST_TOKEN": ""})
    @patch("dust.views.geocode_address", return_value=[{"label": "서울특별시 강남구 영동대로 513", "lat": 37.5, "lng": 127.0}])
    @patch("dust.views.search_naver_places", side_effect=places.PlaceSearchFailed())
    def test_endpoint_puts_addresses_first_and_survives_place_failure(self, _search, _geocode):
        response = self.client.get("/dust/places/naver-search/", {"query": "영동대로 513"})

        self.assertEqual(response.status_code, 200)
        self.assertEqual([item["label"] for item in response.json()["items"]], ["서울특별시 강남구 영동대로 513"])

    @patch.dict("os.environ", {"APP_TEST_TOKEN": ""})
    @patch("dust.views.search_naver_places", return_value=[])
    def test_http_endpoint_caps_requested_size(self, search):
        response = self.client.get("/dust/places/naver-search/", {"query": "은행", "size": "20"})

        self.assertEqual(response.status_code, 200)
        search.assert_called_once_with("은행", 5)

    @patch.dict("os.environ", {"APP_TEST_TOKEN": ""})
    @patch("dust.views.geocode_address", return_value=[])
    @patch("dust.views.search_naver_places", return_value=[{"label": "코엑스", "lat": 37.5, "lng": 127.0}])
    def test_same_query_is_cached(self, search, _geocode):
        for query in ("코엑스", "  코엑스 ", "코엑스"):
            self.assertEqual(self.client.get("/dust/places/naver-search/", {"query": query}).status_code, 200)
        search.assert_called_once()

    @patch.dict("os.environ", {"APP_TEST_TOKEN": ""})
    @patch("dust.views.PLACE_SEARCH_IP_LIMIT", 2)
    @patch("dust.views.geocode_address", return_value=[])
    @patch("dust.views.search_naver_places", return_value=[])
    def test_too_many_uncached_searches_from_one_ip_get_429(self, search, _geocode):
        codes = [self.client.get("/dust/places/naver-search/", {"query": f"검색{i}"}).status_code for i in range(3)]
        self.assertEqual(codes, [200, 200, 429])
        self.assertEqual(search.call_count, 2)

    @patch.dict("os.environ", {"APP_TEST_TOKEN": ""})
    @patch("dust.views.geocode_address", return_value=[{"label": "서울특별시 강남구 영동대로 513", "lat": 37.5, "lng": 127.0}])
    @patch("dust.views.search_naver_places", side_effect=places.PlaceSearchFailed())
    def test_partial_failure_is_not_cached(self, search, _geocode):
        for _ in range(2):
            self.client.get("/dust/places/naver-search/", {"query": "영동대로 513"})
        self.assertEqual(search.call_count, 2)

    @patch.object(places, "NAVER_SEARCH_CLIENT_ID", "legacy-id")
    @patch.object(places, "NAVER_SEARCH_CLIENT_SECRET", "legacy-secret")
    @patch.object(places, "public_api_get")
    def test_comment_sort_is_sent_only_when_asked(self, api_get):
        api_get.return_value = Mock(status_code=200, json=Mock(return_value={"items": []}))
        places.search_naver_places("대신동 카페", 5, sort="comment")
        self.assertEqual(api_get.call_args.kwargs["params"]["sort"], "comment")
        places.search_naver_places("대신동 카페", 5)
        self.assertNotIn("sort", api_get.call_args.kwargs["params"])

    @patch.dict("os.environ", {"APP_TEST_TOKEN": ""})
    @patch("dust.views.geocode_address", return_value=[])
    @patch("dust.views.search_naver_places", return_value=[{"label": "카페", "lat": 35.1, "lng": 129.0}])
    def test_popular_search_skips_geocode_and_caches_apart(self, search, geocode):
        self.client.get("/dust/places/naver-search/", {"query": "대신동 카페", "sort": "comment"})
        self.client.get("/dust/places/naver-search/", {"query": "대신동 카페"})
        search.assert_any_call("대신동 카페", 5, sort="comment")
        self.assertEqual(search.call_count, 2)
        geocode.assert_called_once()

    @patch.object(places, "NAVER_SEARCH_CLIENT_ID", "legacy-id")
    @patch.object(places, "NAVER_SEARCH_CLIENT_SECRET", "legacy-secret")
    @patch.object(places, "public_api_get")
    def test_place_image_takes_first_https_thumbnail(self, api_get):
        api_get.return_value = Mock(status_code=200, json=Mock(return_value={"items": [
            {"thumbnail": "http://insecure.example/a.jpg"}, {"thumbnail": "https://search.pstatic.net/b.jpg"},
        ]}))
        self.assertEqual(places.search_place_image("민주공원"), "https://search.pstatic.net/b.jpg")
        api_get.return_value = Mock(status_code=200, json=Mock(return_value={"items": [
            {"title": "광안리 <b>조개구이</b> 맛집", "thumbnail": "https://x/other.jpg"}, {"title": "조개 대표 광안본점 후기", "thumbnail": "https://x/mine.jpg"},
        ]}))
        self.assertEqual(places.search_place_image("부산 조개대표 광안본점", name="조개대표 광안본점"), "https://x/mine.jpg")
        self.assertEqual(places.search_place_image("부산 해목", name="해목"), "")
        api_get.return_value = Mock(status_code=200, json=Mock(return_value={"items": [
            {"title": "후스후무무 베이커리", "link": "https://ldb/1_%B7%CE%B0%ED_%B0%A5.jpeg", "thumbnail": "https://x/logo.jpg"},
            {"title": "후스후무무 빵", "link": "https://ldb/%EB%B9%B5.jpg", "thumbnail": "https://x/bread.jpg"},
        ]}))
        self.assertEqual(places.search_place_image("부산 후스후무무", name="후스후무무"), "")
        api_get.return_value = Mock(status_code=200, json=Mock(return_value={"items": [
            {"title": "무무 로고", "link": "https://ldb/Logo_main.png", "thumbnail": "https://x/logo2.jpg"},
        ]}))
        self.assertEqual(places.search_place_image("부산 무무", name="무무"), "")
        # 핀터레스트 그림은 건너뛰고 다음 사진
        api_get.return_value = Mock(status_code=200, json=Mock(return_value={"items": [
            {"title": "프릳츠 커피", "link": "https://i.pinimg.com/474x/a.jpg", "thumbnail": "https://x/pin.jpg"},
            {"title": "프릳츠 도화점", "link": "http://imgnews.naver.net/b.jpg", "thumbnail": "https://x/shop.jpg"},
        ]}))
        self.assertEqual(places.search_place_image("서울 프릳츠 도화점", name="프릳츠 도화점"), "https://x/shop.jpg")
        # 이름 낱말이 다 있어야 하고(대회 뉴스 X), 호텔 조감도 같은 뉴스 사진은 건너뜀
        api_get.return_value = Mock(status_code=200, json=Mock(return_value={"items": [
            {"title": "고성군, 오픈워터스위밍 국가대표 선발", "link": "http://n/1.jpg", "thumbnail": "https://x/swim.jpg"},
            {"title": "고성 송지호에 호텔 리조트 들어선다", "link": "http://n/2.jpg", "thumbnail": "https://x/hotel.jpg"},
            {"title": "송지호 둘레길을 걸어요", "link": "http://n/3.jpg", "thumbnail": "https://x/lake.jpg"},
        ]}))
        self.assertEqual(places.search_place_image("강원 고성군 스위밍 터틀", name="스위밍 터틀"), "")
        self.assertEqual(places.search_place_image("강원 고성군 송지호", name="송지호"), "https://x/lake.jpg")
        # 집회·사건 기사 사진도 건너뛰고, 그런 말이 장소 이름이면 그대로 씀
        api_get.return_value = Mock(status_code=200, json=Mock(return_value={"items": [
            {"title": "설악 케이블카 반대 기자회견 열려", "link": "http://n/1.jpg", "thumbnail": "https://x/press.jpg"},
            {"title": "설악 케이블카, 자연과 반자연의 싸움...목숨 걸어야", "link": "http://n/2.jpg", "thumbnail": "https://x/protest.jpg"},
        ]}))
        self.assertEqual(places.search_place_image("강원 고성군 설악케이블카", name="설악케이블카"), "")
        api_get.return_value = Mock(status_code=200, json=Mock(return_value={"items": [
            {"title": "제주 호텔난타 전경", "link": "http://n/1.jpg", "thumbnail": "https://x/nanta.jpg"},
        ]}))
        self.assertEqual(places.search_place_image("제주 호텔난타", name="호텔난타"), "https://x/nanta.jpg")
        api_get.return_value = Mock(status_code=200, json=Mock(return_value={"items": [
            {"title": "송지호 둘레길을 걸어요", "link": "http://n/3.jpg", "thumbnail": "https://x/lake.jpg"},
        ]}))
        self.assertEqual(places.search_place_image("강원 고성군 카페 송지호", name="카페 송지호"), "https://x/lake.jpg")
        self.assertEqual(places.search_place_image("강원 고성군 고성 송지호", name="고성 송지호"), "https://x/lake.jpg")
        api_get.side_effect = RuntimeError("down")
        self.assertEqual(places.search_place_image("민주공원"), "")

    @patch("dust.services.festivals._service_key", return_value="k")
    @patch.object(places, "public_api_get")
    def test_tour_place_image_takes_same_name_only(self, api_get, _key):
        def reply(*titles):
            items = [{"title": title, "firstimage": f"http://tong.visitkorea.or.kr/{i}.jpg"} for i, title in enumerate(titles)]
            return Mock(status_code=200, json=Mock(return_value={"response": {"body": {"items": {"item": items}}}}))
        api_get.return_value = reply("감천문화마을 어린왕자 전시관", "부산 감천문화마을")
        self.assertEqual(places.tour_place_image("감천문화마을"), "https://tong.visitkorea.or.kr/1.jpg")
        api_get.return_value = reply("교보문고 해운대 팝업스토어", "닷노트 해운대")
        self.assertEqual(places.tour_place_image("해운대"), "")
        api_get.return_value = Mock(status_code=200, json=Mock(return_value={"response": {"body": {"items": ""}}}))
        self.assertEqual(places.tour_place_image("아쿠아플레이하우스"), "")
        api_get.side_effect = RuntimeError("down")
        self.assertEqual(places.tour_place_image("광안리해수욕장"), "")

    @patch("dust.services.festivals._service_key", return_value="k")
    @patch.object(places, "public_api_get")
    def test_tour_place_info_takes_overview_and_intro(self, api_get, _key):
        def body(*items):
            return Mock(status_code=200, json=Mock(return_value={"response": {"body": {"items": {"item": list(items)}}}}))
        api_get.side_effect = [
            body({"title": "씨라이프부산아쿠아리움", "firstimage": "https://t/a.jpg", "contentid": "1", "contenttypeid": "14"}),
            body({"overview": "누적 1,500만 명이 다녀간<br>명소"}),
            body({"usetimeculture": "10:00~19:00", "restdateculture": "연중무휴", "usefee": "대인 32,000원", "kidsfacility": "0", "infocenterculture": "051-740-1700"}),
        ]
        self.assertEqual(places.tour_place("씨라이프부산아쿠아리움"), {"image": "https://t/a.jpg", "info": {
            "overview": "누적 1,500만 명이 다녀간 명소", "hours": "10:00~19:00", "rest": "연중무휴", "fee": "대인 32,000원", "tel": "051-740-1700"}})
        # 소개·이용 정보 요청이 실패해도 사진은 그대로
        api_get.side_effect = [body({"title": "수월경화", "firstimage": "https://t/b.jpg", "contentid": "2", "contenttypeid": "39"}), RuntimeError("down")]
        self.assertEqual(places.tour_place("수월경화"), {"image": "https://t/b.jpg", "info": {}})

    @patch.dict("os.environ", {"APP_TEST_TOKEN": ""})
    @patch("dust.views.tour_place", return_value={"image": "https://tong.visitkorea.or.kr/a.jpg", "info": {"hours": "09:00~18:00"}})
    @patch("dust.views.search_place_review", return_value={"text": "바다가 예뻐요", "link": "https://blog.naver.com/a/2"})
    @patch("dust.views.search_place_image", return_value="https://search.pstatic.net/b.jpg")
    def test_place_image_prefers_tour_photo(self, image, review, tour):
        response = self.client.get("/dust/places/naver-image/", {"name": "광안리해수욕장", "query": "부산 광안리해수욕장"})
        self.assertEqual(response.json()["url"], "https://tong.visitkorea.or.kr/a.jpg")
        self.assertEqual(response.json()["info"], {"hours": "09:00~18:00"})
        image.assert_not_called()

    @patch.dict("os.environ", {"APP_TEST_TOKEN": ""})
    @patch("dust.views.tour_place", return_value={"image": "", "info": {}})
    @patch("dust.views.search_place_review", return_value={"text": "산책하기 좋아요", "link": "https://blog.naver.com/a/1"})
    @patch("dust.views.search_place_image", return_value="https://search.pstatic.net/b.jpg")
    def test_place_image_endpoint_is_cached(self, image, review, _tour):
        for _ in range(2):
            response = self.client.get("/dust/places/naver-image/", {"name": "민주공원", "query": "민주공원"})
            self.assertEqual(response.json(), {"info": {}, "url": "https://search.pstatic.net/b.jpg", "review": "산책하기 좋아요", "reviewLink": "https://blog.naver.com/a/1"})
        image.assert_called_once_with("민주공원", name="민주공원")
        review.assert_called_once_with("민주공원", name="민주공원")

    @patch.object(places, "NAVER_SEARCH_CLIENT_ID", "legacy-id")
    @patch.object(places, "NAVER_SEARCH_CLIENT_SECRET", "legacy-secret")
    @patch.object(places, "public_api_get")
    def test_place_review_takes_matching_unsponsored_blog(self, api_get):
        api_get.return_value = Mock(status_code=200, json=Mock(return_value={"items": [
            {"title": "광안리 맛집", "description": "다른 가게 이야기인데 아주 길게 씁니다", "link": "https://blog.naver.com/a/1"},
            {"title": "<b>조개대표</b> 후기", "description": "업체로부터 제품을 제공받아 작성한 글입니다", "link": "https://blog.naver.com/a/2"},
            {"title": "조개대표", "description": "조개대표 광안본점 부산 수영구 광안해변로 21 2층 영업시간", "link": "https://blog.naver.com/a/4"},
            {"title": "조개대표", "description": "출처: 조개대표 공식 홈페이지 사진 모음입니다", "link": "https://blog.naver.com/a/5"},
            {"title": "조개대표 근처", "description": "제목에만 이름이 있는 근처 스튜 가게 이야기입니다", "link": "https://blog.naver.com/a/6"},
            {"title": "다녀옴", "description": "ㅎㅎㅎ 조개 대표는 조개구이가 &amp; 신선하고 사장님이 친절해요 ^^", "link": "https://blog.naver.com/a/3"},
        ]}))
        self.assertEqual(places.search_place_review("부산 조개대표", name="조개대표 광안본점"), {"text": "조개 대표는 조개구이가 & 신선하고 사장님이 친절해요", "link": "https://blog.naver.com/a/3"})
        self.assertEqual(places.search_place_review("부산 해목", name="해목"), {"text": "", "link": ""})
        api_get.side_effect = RuntimeError("down")
        self.assertEqual(places.search_place_review("부산 해목", name="해목"), {"text": "", "link": ""})

    def test_has_name_ignores_generic_words_and_guards_short_names(self):
        self.assertTrue(places._has_name("지금 영도 복합문화공간 '피아크'에서는", "피아크 카페&베이커리", "부산 피아크 카페&베이커리"))
        self.assertFalse(places._has_name("[부산/초량] 모듬생선구이, 덕미생선구이", "덕미 기장점", "부산 덕미 기장점"))
        self.assertTrue(places._has_name("네이버 플레이스 덕미 : 네이버", "덕미 기장점", "부산 덕미 기장점"))
        self.assertTrue(places._has_name("덕미는 바다가 보여요", "덕미 기장점", "부산 덕미 기장점"))
        self.assertFalse(places._has_name("아무 글", "카페 베이커리", "부산 카페 베이커리"))

    def test_place_names_unescape_html(self):
        self.assertEqual(places._strip_html("<b>KT&amp;G</b> 상상마당 &lt;부산&gt;"), "KT&G 상상마당 <부산>")
