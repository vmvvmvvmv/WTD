from datetime import date, timedelta
from unittest.mock import patch

from django.core.cache import cache
from django.core.management import CommandError, call_command
from django.test import SimpleTestCase, TestCase
from django.utils import timezone

from dust.models import GuidePlace
from dust.services import place_guide as guide

NAMES = {"51820": "고성군", "26140": "서구", "11110": "종로구"}


def item(content_id, title, code, district="51820", lat=38.38, lng=128.46, content_type="12"):
    return {"contentid": content_id, "contenttypeid": content_type, "title": title, "lclsSystm3": code, "firstimage": "https://x/a.jpg", "addr1": "주소",
            "mapx": str(lng), "mapy": str(lat), "lDongRegnCd": district[:2], "lDongSignguCd": district[2:]}


def hub(name, rank, lat=38.38, lng=128.46):
    return {"hubTatsNm": name, "hubRank": str(rank), "mapX": str(lng), "mapY": str(lat)}


class PickPlacesTests(SimpleTestCase):
    def pick(self, items, hubs=(), cafes=(), foods=(), district="51820"):
        rows = guide.pick_places(items, {district: (list(hubs), list(cafes), list(foods))}, {}, NAMES)
        return {row["title"]: row for row in rows}

    def test_name_keys_ignore_region_and_beach_word(self):
        for one, other, district in (("부산 송도해수욕장", "송도해변", "서구"), ("거창 수승대", "수승대", "거창군"), ("청주 상당산성", "상당산성", "청주시 상당구"),
                                     ("마이산도립공원", "마이산", "진안군"), ("수성못 유원지", "수성못", "대구 수성구")):
            self.assertTrue(guide.name_keys(one, district) & guide.name_keys(other, district), one)
        # 이름이 지역 이름뿐이면 지우지 않는다
        self.assertEqual(guide.name_keys("부산역"), {"부산역"})

    def test_longer_name_is_matched_only_right_next_to_it(self):
        items = [item("1", "서동공원과 궁남지", "NA020400"), item("2", "부산역 풍물거리", "VE040100")]
        self.assertEqual(list(self.pick(items, [hub("궁남지", 2), hub("부산역", 1)])), ["서동공원과 궁남지"])
        self.assertEqual(self.pick(items, [hub("궁남지", 2, lat=38.39)]), {})

    def test_only_ranked_places_of_outing_kinds(self):
        items = [item("1", "건봉사", "HS030100"), item("2", "고성도서관", "VE090300"), item("3", "이름 없는 절", "HS030100"), item("4", "순위 밖 절", "HS030100")]
        found = self.pick(items, [hub("건봉사", 16), hub("고성도서관", 2), hub("순위 밖 절", 101)])
        self.assertEqual(list(found), ["건봉사"])
        self.assertEqual((found["건봉사"]["theme"], found["건봉사"]["rank"]), ("전통·역사", 16))

    def test_same_name_far_away_or_partial_name_is_not_matched(self):
        items = [item("1", "송정해수욕장", "NA020900", lat=35.17, lng=129.2), item("2", "화진포 콘도 앞 시장", "SH060200", lat=38.39)]
        self.assertEqual(self.pick(items, [hub("송정해수욕장", 1), hub("화진포", 2)]), {})

    def test_closed_places_are_skipped(self):
        items = [item("1", "백섬해상전망대", "VE010200")]
        self.assertEqual(self.pick(items, [hub("백섬해상전망대/공사중(2027년01월개장예정)", 33)]), {})

    def test_cafes_need_visits_in_the_same_district_and_no_chains(self):
        items = [item("1", "바다정원", "FD050100", content_type="39"), item("2", "안 알려진 카페", "FD050100"), item("3", "스타벅스 고성점", "FD050100"), item("4", "온더버튼", "FD050100")]
        found = self.pick(items, cafes=[("바다정원", "51820")] * 3 + [("스타벅스/고성점", "51820"), ("온더버튼", "26140")])
        self.assertEqual(list(found), ["바다정원"])
        self.assertEqual((found["바다정원"]["visits"], found["바다정원"]["rank"], found["바다정원"]["indoor"]), (3, None, True))

    def test_food_needs_photo_match_and_visits(self):
        items = [item("1", "가람집옹심이", "FD010100", content_type="39"), item("2", "안 가본 국밥", "FD010100"), item("3", "맥도날드 고성점", "FD030200"), item("4", "밤술집", "FD040200")]
        found = self.pick(items, foods=[("가람집옹심이", "51820")] * 2 + [("맥도날드/고성점", "51820"), ("밤술집", "51820")])
        self.assertEqual(list(found), ["가람집옹심이"])
        food = found["가람집옹심이"]
        self.assertEqual((food["theme"], food["visits"], food["rank"], food["indoor"]), ("한식", 2, None, True))

    def test_sejong_code_comes_twice(self):
        sejong = {**item("1", "국립세종수목원", "NA040500"), "lDongRegnCd": "36110", "lDongSignguCd": "36110"}
        found = self.pick([sejong], [hub("국립세종수목원", 1)], district="36110")
        self.assertEqual(found["국립세종수목원"]["district"], "36110")

    def test_food_and_cafe_never_match_each_other(self):
        items = [item("1", "바다정원", "FD050100"), item("2", "솔밭", "FD010100")]
        self.assertEqual(self.pick(items, cafes=[("솔밭", "51820")], foods=[("바다정원", "51820")]), {})

    def test_sight_hub_never_matches_a_restaurant(self):
        self.assertEqual(self.pick([item("1", "경포대횟집", "FD010100")], [hub("경포대", 1)]), {})


class FetchRanksTests(SimpleTestCase):
    def test_related_places_split_into_cafes_and_food(self):
        related = [{"rlteTatsNm": name, "rlteSignguCd": "51820", "rlteCtgryMclsNm": middle, "rlteCtgrySclsNm": small}
                   for name, middle, small in (("바다정원", "음식", "카페/찻집"), ("가람집", "음식", "한식"), ("건봉사", "관광지", "사찰"))]
        with patch.object(guide, "_get", side_effect=lambda path, **params: (3, related if path.startswith("TarRlte") else [])):
            self.assertEqual(guide.fetch_ranks("202611", ["51820"]), {"51820": ([], [("바다정원", "51820")], [("가람집", "51820")])})


def row(content_id, **extra):
    return {"content_id": content_id, "content_type": "12", "district": "51820", "title": f"곳{content_id}", "address": "", "lat": 38.38, "lng": 128.46, "image": "https://x/a.jpg",
            "kind": "사찰", "theme": "전통·역사", "indoor": False, "rank": 1, "visits": 0, **extra}


class CollectTests(TestCase):
    def collect(self, rows, districts=("51820",), ranked=("51820",)):
        with patch.object(guide, "_codes", return_value=({code: "고성군" for code in districts}, {})), patch.object(guide, "fetch_photo_places", return_value=[]), \
                patch.object(guide, "latest_month", return_value="202611"), patch.object(guide, "fetch_ranks", return_value={code: ([], [], []) for code in ranked}), \
                patch.object(guide, "pick_places", return_value=rows):
            return guide.collect(date(2026, 12, 21))

    def test_replaces_list_and_keeps_saved_info(self):
        self.collect([row("1"), row("2"), row("3"), row("4")])
        GuidePlace.objects.filter(content_id="1").update(info={"overview": "소개"}, info_at=timezone.now())
        self.collect([row("1", rank=9), row("2"), row("5")])
        self.assertEqual(sorted(GuidePlace.objects.values_list("content_id", flat=True)), ["1", "2", "5"])
        first = GuidePlace.objects.get(content_id="1")
        self.assertEqual((first.rank, first.info), (9, {"overview": "소개"}))

    def test_much_smaller_list_is_refused(self):
        self.collect([row(str(number)) for number in range(10)])
        with self.assertRaises(guide.GuideCollectError):
            self.collect([row("1")])
        self.assertEqual(GuidePlace.objects.count(), 10)

    def test_failed_district_keeps_its_places(self):
        codes = [str(number) for number in range(10000, 10020)]
        self.collect([row("1", district=codes[0]), row("2", district=codes[1]), row("3", district=codes[1]), row("4", district=codes[1])], codes, codes)
        self.collect([row("2", district=codes[1]), row("3", district=codes[1]), row("4", district=codes[1])], codes, codes[1:])
        self.assertTrue(GuidePlace.objects.filter(content_id="1").exists())

    def test_many_failed_districts_are_refused(self):
        with self.assertRaises(guide.GuideCollectError):
            self.collect([row("1")], ("51820", "26140"), ("51820",))

    def test_command_skips_fresh_list_and_reports_failure(self):
        GuidePlace.objects.create(**row("1"), updated_at=timezone.now())
        with patch("dust.management.commands.collect_guide_places.collect") as collect:
            call_command("collect_guide_places", verbosity=0)
            collect.assert_not_called()
        GuidePlace.objects.update(updated_at=timezone.now() - timedelta(days=26))
        with patch("dust.management.commands.collect_guide_places.collect", side_effect=guide.GuideCollectError("x")), self.assertRaises(CommandError):
            call_command("collect_guide_places", verbosity=0)


@patch.dict("os.environ", {"APP_TEST_TOKEN": ""})
class GuideEndpointTests(TestCase):
    def setUp(self):
        for data in (row("1", rank=5), row("2", rank=1), row("3", lat=38.38 + 21 / 111), row("4", theme="카페", rank=None, visits=2), row("5", theme="카페", rank=None, visits=7)):
            GuidePlace.objects.create(**data, updated_at=timezone.now())

    def test_places_within_20km_in_rank_order(self):
        places = self.client.get("/dust/places/guide/", {"lat": 38.38, "lng": 128.46}).json()["places"]
        self.assertEqual([place["id"] for place in places if place["theme"] == "전통·역사"], ["2", "1"])
        self.assertEqual([place["id"] for place in places if place["theme"] == "카페"], ["5", "4"])

    def test_home_list_has_no_restaurants(self):
        GuidePlace.objects.all().delete()
        GuidePlace.objects.create(**row("9", theme="한식", kind="관광식당"), updated_at=timezone.now())
        self.assertEqual(guide.places_near(38.38, 128.46), [])

    def test_bad_position_is_400(self):
        for params in ({}, {"lat": "x", "lng": 1}, {"lat": "nan", "lng": "nan"}, {"lat": "inf", "lng": 128}, {"lat": 90, "lng": 128}):
            self.assertEqual(self.client.get("/dust/places/guide/", params).status_code, 400, params)

    def test_info_is_fetched_once_and_failure_is_not_saved(self):
        with patch.object(guide, "_tour_info", side_effect=[{}, {"overview": "소개"}]) as fetch:
            answers = [self.client.get("/dust/places/guide/info/", {"id": "1"}).json()["info"] for _ in range(3)]
        self.assertEqual(answers, [{}, {"overview": "소개"}, {"overview": "소개"}])
        self.assertEqual(fetch.call_count, 2)

    def test_info_requests_are_limited_per_ip(self):
        with patch("dust.views._place_search_allowed", return_value=False), patch.object(guide, "_tour_info") as fetch:
            self.assertEqual(self.client.get("/dust/places/guide/info/", {"id": "1"}).json()["info"], {})
            fetch.assert_not_called()

    def test_unknown_or_bad_id(self):
        with patch.object(guide, "_tour_info") as fetch:
            self.assertEqual(self.client.get("/dust/places/guide/info/", {"id": "999"}).status_code, 404)
            self.assertEqual(self.client.get("/dust/places/guide/info/", {"id": "1;x"}).status_code, 400)
            fetch.assert_not_called()


@patch.dict("os.environ", {"APP_TEST_TOKEN": ""})
class GuideListTests(TestCase):
    def setUp(self):
        cache.clear()
        for data in (
            row("1", address="강원특별자치도 고성군 거진읍 1", rank=5), row("2", address="강원특별자치도 속초시 2", rank=1),
            row("3", address="강원특별자치도 속초시 3", theme="카페", rank=None, visits=9),
            row("4", address="강원특별자치도 속초시 4", theme="한식", rank=None, visits=2), row("5", address="강원특별자치도 고성군 5", theme="일식", rank=None, visits=7),
            row("6", address="전남광주통합특별시 동구 6", theme="한식", rank=None, visits=1), row("7", address="전남광주통합특별시 여수시 7", theme="한식", rank=None, visits=1),
        ):
            GuidePlace.objects.create(**data, updated_at=timezone.now())

    def ids(self, city, group):
        response = self.client.get("/dust/places/guide/list/", {"city": city, "group": group})
        self.assertEqual(response.status_code, 200)
        return [place["id"] for place in response.json()["places"]]

    def test_sido_of(self):
        for address, sido in (("전남광주통합특별시 동구 금남로 1", "광주"), ("전남광주통합특별시 여수시 1", "전남"), ("강원특별자치도 고성군", "강원"), ("서울특별시 종로구", "서울"), ("", "")):
            self.assertEqual(guide.sido_of(address), sido, address)

    def test_groups_and_order(self):
        self.assertEqual(self.ids("강원", "spot"), ["2", "1", "3"])
        self.assertEqual(self.ids("강원특별자치도", "food"), ["5", "4"])
        place = self.client.get("/dust/places/guide/list/", {"city": "강원", "group": "food"}).json()["places"][0]
        self.assertEqual((place["district_name"], place["theme"]), ("고성군", "일식"))

    def test_gwangju_and_jeonnam_do_not_mix(self):
        self.assertEqual((self.ids("광주", "food"), self.ids("전남", "food")), (["6"], ["7"]))

    def test_sejong_road_name_is_not_a_district(self):
        GuidePlace.objects.create(**row("8", address="세종특별자치시 갈매로 388"), updated_at=timezone.now())
        self.assertEqual([place["district_name"] for place in self.client.get("/dust/places/guide/list/", {"city": "세종", "group": "spot"}).json()["places"]], [""])

    def test_unknown_city_or_group_is_400(self):
        for params in ({"city": "없는곳", "group": "food"}, {"city": "서울", "group": "x"}, {}):
            self.assertEqual(self.client.get("/dust/places/guide/list/", params).status_code, 400, params)
