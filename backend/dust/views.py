"""화면용 API: 요청 값을 읽고 서비스 결과를 응답으로 바꾼다. 업무 로직은 dust.services, 설정은 dust.config에 있다."""
import hashlib
import json
import logging
import math
import re
from datetime import datetime, time, timedelta
from django.conf import settings
from django.core.cache import cache
from django.db import connection
from django.http import JsonResponse
from django.shortcuts import render
from django.utils import timezone
from dust.api_errors import error_response
from dust.airkorea_forecast import build_forecast_prediction, build_hourly_forecast_items
from dust.config import AIRKOREA_SERVICE_KEY, KMA_API_KEY, KMA_ASOS_DAILY_URL, NAVER_MAP_CLIENT_ID
from dust.current_dust_service import SIDO_ALIASES, canonical_sido_name, select_current_dust
from dust.external_api import public_api_get
from dust.map_presentation import build_map_css_variables, build_map_ui_config
from dust.midterm_weather import midterm_region_from_lat_lng
from dust.models import WeatherHourlyMeasurement, WeatherMidTermForecast
from dust.notification_registry import notification_device_response, upsert_notification_device
from dust.services.common import _dfs_grid_from_lat_lng, _parse_measure_date, _to_float
from dust.services.weather import collected_weather_grid
from dust.services.dust_history import _fetch_past_dust_items_by_station, _latest_past_item_date, _load_recent_realtime_hourly_dust, _load_stored_past_dust, _load_stored_realtime_daily_dust, _load_stored_realtime_hourly_dust, _merge_past_items, _store_past_dust_items
from dust.services.festivals import attach_summaries, fetch_culture_events, fetch_event_detail, fetch_winter_spots, spots_for_area, fetch_national_festivals, festivals_for_area, merge_events
from dust.services.holidays import holidays_for_year
from dust.services.news import NewsUnavailable, search_weather_news
from dust.services.places import PlaceSearchFailed, PlaceSearchUnavailable, geocode_address, search_naver_places, search_place_image, search_place_review, tour_place
from dust.services.stations import dust_cache_version, _find_air_quality_station, _find_current_realtime_value, _load_latest_daily_station_values, _load_realtime_station_values, _load_station_locations, _resolve_station_name, _station_lookup_name
from dust.services.weather import _latest_weather_by_grid_for_locations, _nearest_asos_station, _serialize_asos_daily_item, _serialize_midterm_forecast, _weather_measurement_to_response, map_weather_forecast
from rest_framework.decorators import api_view
from rest_framework.response import Response

logger = logging.getLogger(__name__)


_SCRIPT_JSON_ESCAPES = str.maketrans({'<': '\\u003C', '>': '\\u003E', '&': '\\u0026'})


def _script_json(value):
    """Serialize a value for inline <script> so request input cannot close the tag."""
    return json.dumps(value, ensure_ascii=False).translate(_SCRIPT_JSON_ESCAPES)


def health(request):
    """바깥 업타임 체크용(토큰 없이 공개). DB까지 되는지 보고, 안 되면 503."""
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
    except Exception:
        logger.exception("Health check failed")
        return JsonResponse({"ok": False}, status=503)
    return JsonResponse({"ok": True})


def mobile_map(request):
    initial_mode = "dust" if request.GET.get("mode") == "dust" else "weather"
    picker_mode = request.GET.get("picker") == "1"
    view_mode = request.GET.get("view") or ("picker" if picker_mode else "unknown")
    basic_mode = request.GET.get("basic") == "1"
    initial_lat = _coordinate(request.GET.get("lat"), 90)
    initial_lng = _coordinate(request.GET.get("lng"), 180)
    try:
        initial_zoom = int(request.GET.get("zoom") or 7)
    except (TypeError, ValueError):
        initial_zoom = 7
    initial_zoom = max(6, min(initial_zoom, 18))
    return render(request, 'dust/mobile_map.html', {
        'client_id_js': _script_json(NAVER_MAP_CLIENT_ID),
        'initial_mode': initial_mode,
        'picker_mode_js': _script_json(picker_mode),
        'view_mode_js': _script_json(view_mode),
        'basic_mode_js': _script_json(basic_mode),
        'initial_lat_js': _script_json(initial_lat),
        'initial_lng_js': _script_json(initial_lng),
        'initial_zoom': initial_zoom,
        'app_test_token_js': _script_json(request.GET.get("app_test_token", "")),
        'map_ui_js': _script_json(build_map_ui_config()),
        'map_css_variables': build_map_css_variables(),
    })



def _coordinate(value, limit):
    """요청으로 받은 위도·경도. 숫자가 아니거나(NaN·무한대 포함) 범위를 벗어나면 없는 값으로 본다(격자 계산이 수학 오류로 터지지 않게)."""
    number = _to_float(value)
    return number if number is not None and math.isfinite(number) and abs(number) <= limit else None

@api_view(['POST'])
def register_notification_device(request):
    try:
        device = upsert_notification_device(request.data)
    except ValueError as exc:
        return error_response(400, str(exc))
    return Response(notification_device_response(device))


@api_view(['POST'])
def mobile_map_client_log(request):
    """Print WebView map diagnostics without storing API keys or token values."""
    if not getattr(settings, "ENABLE_MOBILE_MAP_LOG", settings.DEBUG):
        return error_response(404, "지도 로그 수집이 꺼져 있어요.", "feature_disabled")

    body = request.data if isinstance(request.data, dict) else {}
    event = str(body.get("event") or "unknown")[:80].replace("\r", " ").replace("\n", " ")
    details = body.get("details") if isinstance(body.get("details"), dict) else {}
    safe_details = {
        str(key)[:50]: str(value)[:200]
        for key, value in details.items()
        if "token" not in str(key).lower() and "key" not in str(key).lower()
    }
    href = re.sub(r"app_test_token=[^&]+", "app_test_token=[hidden]", str(body.get("href") or ""))[:300].replace("\r", " ").replace("\n", " ")
    user_agent = str(body.get("userAgent") or "")[:200].replace("\r", " ").replace("\n", " ")
    print(f"[mobile-map] event={event} details={safe_details} href={href} userAgent={user_agent}", flush=True)
    return Response({"ok": True})


@api_view(['GET'])
def current_dust(request):
    city = request.GET.get('city') or '서울'
    region = request.GET.get('region') or '송파구'
    lookup_city = canonical_sido_name(city)
    station_name = _resolve_station_name(lookup_city, region)

    try:
        realtime_values, _ = _load_realtime_station_values(with_debug=True)
        latest_daily_values = _load_latest_daily_station_values()
        current = _find_current_realtime_value(lookup_city, region, station_name, realtime_values)
        latest_daily = latest_daily_values.get(f'{lookup_city}:{_station_lookup_name(station_name)}')
        payload, status_code = select_current_dust(city, region, station_name, current, latest_daily)
        return Response(payload, status=status_code)
    except Exception:
        logger.exception('Failed to load current dust for %s %s', city, region)
        return error_response(500, "현재 미세먼지 데이터를 불러오지 못했어요.")


@api_view(['GET'])
def korea_station_dust(request):
    def station_response(data, status=None):
        response = Response(data, status=status)
        response["Cache-Control"] = "public, max-age=30"
        return response

    try:
        cache_key = f'korea_station_dust_response_v3:{dust_cache_version()}'
        cached_response = cache.get(cache_key)
        if cached_response is not None:
            return station_response(cached_response)

        station_locations, location_debug = _load_station_locations()
        realtime_values, realtime_debug = _load_realtime_station_values(with_debug=True)
        latest_daily_values = _load_latest_daily_station_values()
        latest_weather_by_grid = _latest_weather_by_grid_for_locations(station_locations)
        location_by_sido = {}
        realtime_by_sido = {}
        station_by_sido = {}

        for location in station_locations.values():
            location_by_sido[location["sido"]] = location_by_sido.get(location["sido"], 0) + 1

        for value in realtime_values.values():
            realtime_by_sido[value["sido"]] = realtime_by_sido.get(value["sido"], 0) + 1

        realtime_values_by_name = {}
        for value in realtime_values.values():
            lookup_name = _station_lookup_name(value.get("name") or value.get("stationName"))
            if lookup_name and lookup_name not in realtime_values_by_name:
                realtime_values_by_name[lookup_name] = value

        stations = []
        matched_by_key = 0
        matched_by_name = 0
        for key, location in station_locations.items():
            grid = _dfs_grid_from_lat_lng(location["lat"], location["lng"])
            weather_values = latest_weather_by_grid.get((grid["nx"], grid["ny"]), {})
            values = realtime_values.get(key)
            if values:
                matched_by_key += 1
            else:
                values = realtime_values_by_name.get(_station_lookup_name(location["name"]))
                if values:
                    matched_by_name += 1
            if not values:
                values = latest_daily_values.get(f'{location["sido"]}:{_station_lookup_name(location["name"])}')
            if not values:
                values = {
                    "name": location["name"],
                    "sido": location["sido"],
                    "aqi": None,
                    "pm10": "-",
                    "pm25": "-",
                    "no2": "-",
                    "o3": "-",
                    "temp": "-",
                    "humidity": "-",
                    "time": "",
                }
            stations.append({
                **location,
                **values,
                **weather_values,
                "city": location["name"],
            })
            station_by_sido[location["sido"]] = station_by_sido.get(location["sido"], 0) + 1

        response_data = {
            "count": len(stations),
            "items": stations,
            "basis": "nearest_airkorea_station",
            "debug": {
                "station_locations": len(station_locations),
                "realtime_values": len(realtime_values),
                "matched_by_key": matched_by_key,
                "matched_by_name": matched_by_name,
                "location_by_sido": location_by_sido,
                "realtime_by_sido": realtime_by_sido,
                "station_by_sido": station_by_sido,
                "station_location_requests": location_debug[:12],
                "realtime_requests": realtime_debug[:12],
                "airkorea_key_configured": bool(AIRKOREA_SERVICE_KEY),
                "latest_daily_values": len(latest_daily_values),
                "latest_weather_grids": len(latest_weather_by_grid),
            },
        }
        cache.set(cache_key, response_data, 30)
        return station_response(response_data)
    except Exception:
        logger.exception("Failed to load korea station dust")
        return error_response(500, "전국 측정소 데이터를 불러오지 못했어요.")


@api_view(['GET'])
def map_forecast(request):
    # 저장된 예보만 읽는다. 전국 값이라 요청마다 같으므로 10분 동안 캐시에 둔다(수집은 1시간마다).
    try:
        data = cache.get('map_forecast_v1')
        if data is None:
            data = map_weather_forecast(_load_station_locations()[0])
            if data["times"] and data["stations"]:
                cache.set('map_forecast_v1', data, 600)
        return Response(data)
    except Exception:
        logger.exception("Failed to load map forecast")
        return error_response(500, "전국 예보를 불러오지 못했어요.")


@api_view(['GET'])
def midterm_weather(request):
    # This endpoint reads stored forecasts only. KMA traffic stays in the scheduled collection command.
    lat = _coordinate(request.GET.get("lat"), 90)
    lng = _coordinate(request.GET.get("lng"), 180)
    start_date = _parse_measure_date(request.GET.get("startDate")) if request.GET.get("startDate") else timezone.localdate()
    end_date = _parse_measure_date(request.GET.get("endDate")) if request.GET.get("endDate") else timezone.localdate() + timedelta(days=14)
    if lat is None or lng is None:
        return error_response(400, "lat과 lng 파라미터가 필요해요.")
    if not start_date or not end_date:
        return error_response(400, "startDate와 endDate는 YYYYMMDD 또는 YYYY-MM-DD 형식이어야 해요.")
    today = timezone.localdate()
    if start_date < today:
        start_date = today
    if end_date < start_date:
        return Response({"region": midterm_region_from_lat_lng(lat, lng), "startDate": start_date.isoformat(), "endDate": end_date.isoformat(), "items": []})

    region = midterm_region_from_lat_lng(lat, lng)
    latest_announced = (
        WeatherMidTermForecast.objects
        .filter(land_reg_id=region["land_reg_id"], temp_reg_id=region["temp_reg_id"])
        .order_by("-announced_at")
        .values_list("announced_at", flat=True)
        .first()
    )
    queryset = WeatherMidTermForecast.objects.filter(
        land_reg_id=region["land_reg_id"],
        temp_reg_id=region["temp_reg_id"],
        forecast_date__gte=start_date,
        forecast_date__lte=end_date,
    )
    if latest_announced:
        queryset = queryset.filter(announced_at=latest_announced)
    items = queryset.order_by("forecast_date")
    return Response({
        "region": region,
        "startDate": start_date.isoformat(),
        "endDate": end_date.isoformat(),
        "items": [_serialize_midterm_forecast(item) for item in items],
    })


# 장소·주소 검색은 네이버 호출 한도를 쓴다. 같은 검색어는 10분 동안 캐시 결과를 쓰고,
# 캐시에 없어 네이버까지 가는 검색은 IP마다 10분에 PLACE_SEARCH_IP_LIMIT번까지만 허용한다(남이 반복 호출해 한도를 다 쓰지 않게).
PLACE_SEARCH_CACHE_SECONDS = 600
PLACE_SEARCH_IP_LIMIT = 120
PLACE_SEARCH_QUERY_MAX = 60
PAST_DUST_FETCH_DAYS = 31


def _place_search_allowed(request, kind="place"):
    from django.db import transaction
    from django.db.models import F
    from dust.memo_views import _client_ip
    from dust.models import LlmDailyUsage
    from dust.services.memo_events import _digest

    # 횟수는 DB에서 한 번에 +1 한다. 캐시 incr는 파일 캐시에서 '읽고 더해 쓰기'라 동시 요청이 서로 덮어쓰고,
    # 메모리 캐시면 gunicorn 워커마다 따로 세서 한도가 새었다(test_concurrency). AI 하루 한도와 같은 표·방식을 쓰고,
    # 열쇠에 10분 창 번호를 넣어 창마다 따로 센다. IP 원문은 남기지 않는다(비밀키를 섞은 해시만).
    window = int(timezone.now().timestamp() // PLACE_SEARCH_CACHE_SECONDS)
    day, digest = timezone.localdate(), _digest(kind, f"{_client_ip(request)}:{window}")
    LlmDailyUsage.objects.get_or_create(day=day, client_digest=digest)
    rows = LlmDailyUsage.objects.filter(day=day, client_digest=digest)
    with transaction.atomic():
        rows.update(count=F("count") + 1)
        return rows.values_list("count", flat=True).get() <= PLACE_SEARCH_IP_LIMIT


@api_view(['GET'])
def naver_place_search(request):
    query = " ".join((request.GET.get("query") or "").split())[:PLACE_SEARCH_QUERY_MAX]
    if len(query) < 1:
        return Response({"items": []})
    try:
        display = max(1, min(int(request.GET.get("size") or 5), 5))
    except (TypeError, ValueError):
        display = 5
    # sort=comment: 리뷰 많은 순(홈 추천 가이드의 동네 핫플). 주소 검색은 필요 없어 건너뜀.
    popular = request.GET.get("sort") == "comment"
    # 캐시 키는 검색어 해시라 검색어 원문은 저장하지 않는다. 값은 공개된 장소 정보뿐이다.
    cache_key = f"place_search_v1_{display}{'_comment' if popular else ''}_{hashlib.sha256(query.lower().encode('utf-8')).hexdigest()}"
    cached = cache.get(cache_key)
    if cached is not None:
        return Response(cached)
    if not _place_search_allowed(request):
        return error_response(429, "검색이 너무 잦아요. 잠시 뒤에 다시 시도해 주세요.")
    # 주소처럼 보이면 주소 검색 결과(최대 2개)를 장소 결과 앞에 둔다. 한쪽이 실패해도 다른 쪽 결과는 보여 준다.
    # '대신동'처럼 동네 이름만 치면 전국에 같은 이름이 여럿이라 5개까지 받는다(앱이 가까운 순으로 정렬).
    address_items = [] if popular else geocode_address(query, count=5 if re.fullmatch(r"[가-힣]+(?:동|읍|면|리)", query) else 2)
    place_failed = False
    try:
        place_items = search_naver_places(query, display, sort="comment") if popular else search_naver_places(query, display)
    except PlaceSearchUnavailable:
        if not address_items:
            return error_response(503, "장소 검색을 지금 쓸 수 없어요. 잠시 뒤 다시 시도해 주세요.")
        place_items, place_failed = [], True
    except PlaceSearchFailed:
        if not address_items:
            return error_response(502, "장소를 찾지 못했어요. 잠시 뒤 다시 시도해 주세요.")
        place_items, place_failed = [], True
    result = {"items": address_items + place_items}
    # 장소 검색이 일시 실패한 결과는 캐시하지 않는다(10분 동안 반쪽 결과를 돌려주지 않게).
    if not place_failed:
        cache.set(cache_key, result, PLACE_SEARCH_CACHE_SECONDS)
    return Response(result)


PLACE_IMAGE_CACHE_SECONDS = 24 * 60 * 60


@api_view(['GET'])
def naver_place_image(request):
    # 홈 추천 가이드의 장소 사진(첫 썸네일 주소)과 블로그 리뷰 한 줄. 같은 장소는 하루 동안 한 번만 네이버에 묻는다.
    # 옛 앱은 url만 읽으니 review·reviewLink는 덧붙이기만 한다.
    query = " ".join((request.GET.get("query") or "").split())[:PLACE_SEARCH_QUERY_MAX]
    name = " ".join((request.GET.get("name") or "").split())[:PLACE_SEARCH_QUERY_MAX]
    if len(query) < 1:
        return Response({"url": "", "review": "", "reviewLink": ""})
    cache_key = f"place_image_v13_{hashlib.sha256(f'{query}|{name}'.lower().encode('utf-8')).hexdigest()}"
    cached = cache.get(cache_key)
    if cached is not None:
        return Response(cached)
    if not _place_search_allowed(request):
        return error_response(429, "검색이 너무 잦아요. 잠시 뒤에 다시 시도해 주세요.")
    review = search_place_review(query, name=name)
    # 관광공사 공식 사진이 있으면 그것, 없으면 네이버 이미지 검색(이름이 제목에 든 것). 관광공사에 있으면 소개·이용 정보(info)도
    tour = tour_place(name or query)
    url = tour["image"] or search_place_image(query, name=name)
    body = {"info": tour["info"], "url": url, "review": review["text"], "reviewLink": review["link"]}
    if body["url"] or body["review"]:
        cache.set(cache_key, body, PLACE_IMAGE_CACHE_SECONDS)
    return Response(body)


@api_view(['GET'])
def guide_places(request):
    # 홈 추천 가이드: 그 지역 20km 안의 갈 만한 곳(미리 모아 둔 표에서만 읽어 바깥 요청이 없음).
    from dust.services.place_guide import places_near

    try:
        # 앱이 측정소 위치를 보내지만, 혹시 정확한 위치가 와도 1km 칸으로 뭉개서 쓴다.
        lat, lng = round(float(request.GET["lat"]), 2), round(float(request.GET["lng"]), 2)
    except (KeyError, ValueError, OverflowError):
        return error_response(400, "지역 위치가 필요해요.")
    if not (32 <= lat <= 40 and 123 <= lng <= 133):
        return error_response(400, "우리나라 안의 위치만 볼 수 있어요.")
    return Response({"places": places_near(lat, lng)})


@api_view(['GET'])
def guide_place_list(request):
    # 일정 추천의 관광지·맛집: 고른 시·도의 목록(미리 모아 둔 표에서만 읽음).
    from dust.services.place_guide import places_in

    area, group = canonical_sido_name(request.GET.get("city", "")), request.GET.get("group")
    if area not in SIDO_ALIASES or group not in ("spot", "food"):
        return error_response(400, "시·도와 종류가 필요해요.")
    return Response({"places": places_in(area, group)})


@api_view(['GET'])
def guide_place_info(request):
    from dust.services.place_guide import place_info

    content_id = request.GET.get("id") or ""
    if not re.fullmatch(r"[0-9]{1,20}", content_id):
        return error_response(400, "장소 번호가 필요해요.")
    info = place_info(content_id, may_fetch=lambda: _place_search_allowed(request))
    if info is None:
        return error_response(404, "없는 장소예요.")
    return Response({"info": info})


@api_view(['GET'])
def festivals(request):
    # 추천 탭 '다가오는 행사': 관광공사 전국 행사 + 문화정보원 시·도별 공연·전시를 6시간에 한 번 받아 합침(같은 제목은 하나만).
    # 모르는 시·도는 빈 목록. kind는 축제·공연·전시.
    area = canonical_sido_name(request.GET.get('city', ''))
    if area not in SIDO_ALIASES:
        return Response({"items": []})
    today = timezone.localdate()
    national, culture = fetch_national_festivals(today), fetch_culture_events(area, today)
    items = attach_summaries(festivals_for_area(merge_events(national or [], culture or []), area, today))
    # 바깥 API가 실패해 비었으면 앱이 "행사 없음" 대신 "못 불러왔어요·다시 시도"를 보이게 알린다.
    unavailable = not items and (national is None or culture is None)
    return Response({"items": items, "spots": spots_for_area(fetch_winter_spots(today), area), "unavailable": unavailable})


@api_view(['GET'])
def festival_detail(request):
    # 추천 탭 행사를 눌렀을 때 상세. 모르는 id·실패는 빈 detail(앱은 목록 정보만 보여 줌).
    return Response({"detail": fetch_event_detail(request.GET.get('id', ''))})


WEATHER_NEWS_CACHE_SECONDS = 15 * 60


@api_view(['GET'])
def weather_news(request):
    # 시·도마다 목록이 달라서 시·도별로 15분 동안 한 번만 네이버에 묻는다(17개 시·도 모두 쓰여도 하루 7천 회 안쪽, 한도 2만5천).
    # 모르는 값은 지역 없이(전국) 처리해서 캐시가 아무 값으로나 늘지 않게 한다.
    area = canonical_sido_name(request.GET.get('city', ''))
    area = area if area in SIDO_ALIASES else ''
    cache_key = f'weather_news_v6:{area}'
    cached = cache.get(cache_key)
    if cached is not None:
        return Response(cached)
    # 네이버가 멈췄을 때 뉴스 탭을 여는 사람마다 다시 기다리지 않게, 실패도 2분 기억한다.
    failed_key = f"{cache_key}:failed"
    try:
        if cache.get(failed_key):
            raise NewsUnavailable()
        result = {"items": search_weather_news(area=area)}
    except NewsUnavailable:
        cache.add(failed_key, True, 2 * 60)
        return error_response(503, "뉴스를 지금 불러올 수 없어요. 잠시 뒤 다시 시도해 주세요.")
    cache.set(cache_key, result, WEATHER_NEWS_CACHE_SECONDS)
    return Response(result)


@api_view(['GET'])
def past_weather(request):
    city = request.GET.get('city')
    district = request.GET.get('region')
    start_date = _parse_measure_date(request.GET.get('startDate'))
    end_date = _parse_measure_date(request.GET.get('endDate'))
    if not city or not district:
        return error_response(400, "city와 region 파라미터가 필요해요.")
    if not start_date or not end_date:
        return error_response(400, "startDate와 endDate는 YYYYMMDD 또는 YYYY-MM-DD 형식이어야 해요.")
    if not KMA_API_KEY:
        logger.error("KMA_API_KEY is not configured.")
        return error_response(500, "지난 날씨를 지금 불러올 수 없어요.")

    latest_available_date = timezone.localdate() - timedelta(days=1)
    end_date = min(end_date, latest_available_date)
    if start_date > end_date:
        return Response({"items": [], "notice": "ASOS daily weather data is available through yesterday."})

    station_name = _resolve_station_name(city, district)
    station = _find_air_quality_station(city, station_name)
    if not station:
        return error_response(404, "가까운 측정소를 못 찾았어요. 다른 지역을 골라 주세요.")

    asos_station = _nearest_asos_station(station.lat, station.lng)
    cache_key = f"kma_asos_daily_v1_{asos_station['id']}_{start_date:%Y%m%d}_{end_date:%Y%m%d}"
    cached = cache.get(cache_key)
    if cached is not None:
        return Response(cached)

    params = {
        "serviceKey": KMA_API_KEY,
        "pageNo": "1",
        "numOfRows": "300",
        "dataType": "JSON",
        "dataCd": "ASOS",
        "dateCd": "DAY",
        "startDt": start_date.strftime("%Y%m%d"),
        "endDt": end_date.strftime("%Y%m%d"),
        "stnIds": asos_station["id"],
    }
    try:
        response = public_api_get(KMA_ASOS_DAILY_URL, params=params, timeout=20)
        if response.status_code >= 400:
            logger.warning("KMA ASOS daily API returned %s", response.status_code)
            return error_response(502, "지난 날씨를 불러오지 못했어요.")
        data = response.json()
    except Exception:
        logger.exception("KMA ASOS daily API request failed")
        return error_response(502, "지난 날씨를 불러오지 못했어요.")

    header = data.get("response", {}).get("header", {})
    if response.status_code >= 400 or header.get("resultCode") not in (None, "00"):
        logger.warning("KMA ASOS daily API result %s: %s", header.get("resultCode"), header.get("resultMsg"))
        return error_response(502, "지난 날씨를 불러오지 못했어요.")

    items = data.get("response", {}).get("body", {}).get("items", {}).get("item", [])
    if isinstance(items, dict):
        items = [items]
    result = {
        "city": city,
        "region": district,
        "stationName": station.name,
        "asosStation": asos_station,
        "startDate": start_date.isoformat(),
        "endDate": end_date.isoformat(),
        "items": [_serialize_asos_daily_item(item) for item in items],
    }
    cache.set(cache_key, result, 60 * 60 * 6)
    return Response(result)


@api_view(['GET'])
def current_weather(request):
    lat = _coordinate(request.GET.get("lat"), 90)
    lng = _coordinate(request.GET.get("lng"), 180)
    if lat is None or lng is None:
        return error_response(400, "lat과 lng 파라미터가 필요해요.")

    grid = _dfs_grid_from_lat_lng(lat, lng)
    cache_key = f"weather_current_v1_{grid['nx']}_{grid['ny']}"
    cached = cache.get(cache_key)
    if cached is not None:
        return Response(cached)
    now = timezone.now()
    grid = collected_weather_grid(grid, now)
    measurement = (
        WeatherHourlyMeasurement.objects
        .filter(nx=grid["nx"], ny=grid["ny"], measured_at__lte=now)
        .order_by('-measured_at')
        .first()
    )
    if not measurement:
        measurement = (
            WeatherHourlyMeasurement.objects
            .filter(nx=grid["nx"], ny=grid["ny"])
            .order_by('measured_at')
            .first()
        )
    if not measurement:
        return error_response(404, "이 위치의 저장된 날씨 데이터가 없어요.", grid=grid)
    result = _weather_measurement_to_response(measurement)
    cache.set(cache_key, result, 60)
    return Response(result)



@api_view(['GET'])
def hourly_weather(request):
    lat = _coordinate(request.GET.get("lat"), 90)
    lng = _coordinate(request.GET.get("lng"), 180)
    date_param = request.GET.get("date")
    stored_only = str(request.GET.get("stored_only") or "").lower() in ("1", "true", "yes", "y")
    try:
        forecast_hours = int(request.GET.get("forecast_hours") or 12)
    except (TypeError, ValueError):
        forecast_hours = 12
    # 단기예보 끝(글피 자정)까지 줄 수 있게 96시간까지 받는다(수집기와 같은 상한).
    forecast_hours = max(1, min(forecast_hours, 96))
    if lat is None or lng is None:
        return error_response(400, "lat과 lng 파라미터가 필요해요.")

    measured_date = _parse_measure_date(date_param) if date_param else timezone.localdate()
    if not measured_date:
        return error_response(400, "date는 YYYYMMDD 또는 YYYY-MM-DD 형식이어야 해요.")

    grid = _dfs_grid_from_lat_lng(lat, lng)
    cache_key = f"weather_hourly_v2_{grid['nx']}_{grid['ny']}_{measured_date:%Y%m%d}_{forecast_hours}_{int(stored_only)}"
    cached = cache.get(cache_key)
    if cached is not None:
        return Response(cached)
    local_tz = timezone.get_current_timezone()
    day_start = timezone.make_aware(datetime.combine(measured_date, time.min), local_tz)
    day_end = day_start + timedelta(days=1)
    now = timezone.now()

    def load(grid):
        measurements = (
            WeatherHourlyMeasurement.objects
            .filter(nx=grid["nx"], ny=grid["ny"], measured_at__gte=day_start, measured_at__lt=day_end, measured_at__lte=now)
            .order_by('measured_at')
        )
        stored_measurements = list(measurements)
        items = []
        for measurement in stored_measurements:
            measured_at = timezone.localtime(measurement.measured_at)
            items.append({
                "measuredAt": measured_at.isoformat(),
                "date": measured_at.date().isoformat(),
                "hour": measured_at.strftime("%H:00"),
                "temperature": measurement.temperature,
                "humidity": measurement.humidity,
                "wind_speed": measurement.wind_speed,
                "wind_direction": measurement.wind_direction,
                "rain_mm": measurement.rain_mm,
                "rain_probability": measurement.rain_probability,
                "label": measurement.label,
                "sky": measurement.sky,
                "precipitation_type": measurement.precipitation_type,
                "source": "stored_weather_hourly",
                "phase": "stored",
            })
        current_measurement = stored_measurements[-1] if stored_measurements else None
        forecast_start = current_measurement.measured_at if current_measurement else now
        forecast_measurements = (
            WeatherHourlyMeasurement.objects
            .filter(nx=grid["nx"], ny=grid["ny"], measured_at__gt=forecast_start)
            .order_by('measured_at')[:forecast_hours]
        )
        forecast_items = []
        if not stored_only:
            for measurement in forecast_measurements:
                measured_at = timezone.localtime(measurement.measured_at)
                forecast_items.append({
                    "measuredAt": measured_at.isoformat(),
                    "date": measured_at.date().isoformat(),
                    "hour": measured_at.strftime("%H:00"),
                    "temperature": measurement.temperature,
                    "humidity": measurement.humidity,
                    "wind_speed": measurement.wind_speed,
                    "wind_direction": measurement.wind_direction,
                    "rain_mm": measurement.rain_mm,
                    "rain_probability": measurement.rain_probability,
                    "label": measurement.label,
                    "sky": measurement.sky,
                    "precipitation_type": measurement.precipitation_type,
                    "source": "stored_weather_forecast",
                    "phase": "forecast",
                })
        return items, forecast_items

    requested_grid = grid
    # 고른 곳의 격자를 모으지 않으면(시·군·구 대표 격자만 모음) 가장 가까운 모으는 격자로 보여 준다.
    grid = collected_weather_grid(grid, now)
    items, forecast_items = load(grid)
    result = {
        "date": measured_date.isoformat(),
        "grid": grid,
        "requestedGrid": requested_grid,
        "items": items,
        "forecastItems": forecast_items,
    }
    cache.set(cache_key, result, 300)
    return Response(result)


@api_view(['GET'])
def predict_dust(request):
    city = request.GET.get('city')
    district = request.GET.get('region')

    if not city or not district:
        return error_response(400, "city와 region 파라미터가 필요해요.")

    try:
        # 서버 메모리를 아끼기 위해 Prophet 학습 대신 에어코리아 내일·모레 예보 등급을 쓴다.
        # Prophet 기반 _build_prediction_for_region은 챗봇 등 선택 기능용으로 남겨 둔다.
        result = build_forecast_prediction(AIRKOREA_SERVICE_KEY, city)
    except Exception:
        logger.exception('Failed to build dust prediction for %s %s', city, district)
        return error_response(500, "미세먼지 예측을 불러오지 못했어요.")
    return Response({city: {district: result}})


@api_view(['GET'])
def hourly_dust(request):
    city = request.GET.get('city')
    district = request.GET.get('region')
    date_param = request.GET.get('date')

    if not city or not district:
        return error_response(400, "city와 region 파라미터가 필요해요.")

    measured_date = _parse_measure_date(date_param) if date_param else timezone.localdate()
    if not measured_date:
        return error_response(400, "date는 YYYYMMDD 또는 YYYY-MM-DD 형식이어야 해요.")

    cache_key = f"dust_hourly_v2_{city}_{district}_{measured_date:%Y%m%d}"
    cached = cache.get(cache_key)
    if cached is not None:
        return Response(cached)

    station_name = _resolve_station_name(city, district)
    station = _find_air_quality_station(city, station_name)
    items = _load_stored_realtime_hourly_dust(city, district, station_name, measured_date, station=station)
    source = "date"
    if not items and measured_date >= timezone.localdate() - timedelta(days=1):
        items = _load_recent_realtime_hourly_dust(city, district, station_name, station=station)
        source = "recent_24h"
    # 앞으로 12시간 미세먼지는 에어코리아 공식 예보(하루 단위 등급)를 쓴다.
    # 직접 만든 시간별 예측 모델은 generate_hourly_dust_predictions 명령으로 따로 돌려 비교용으로만 남긴다.
    forecast_items = build_hourly_forecast_items(AIRKOREA_SERVICE_KEY, city)
    result = {
        "city": city,
        "region": district,
        "stationName": station_name,
        "date": measured_date.isoformat(),
        "source": source,
        "items": items,
        "forecastItems": forecast_items,
        "predictionModel": {
            "name": "airkorea_forecast_grade",
            "source": "airkorea",
            "note": "에어코리아 미세먼지 예보 등급(오늘·내일)을 등급별 대표 PM10 값으로 바꾼 값이에요.",
        },
    }
    cache.set(cache_key, result, 300)
    return Response(result)


@api_view(['GET'])
def past_dust(request):
    city = request.GET.get('city')
    district = request.GET.get('region')
    start_date = request.GET.get('startDate')
    end_date = request.GET.get('endDate')

    if not city or not district:
        return error_response(400, "city와 region 파라미터가 필요해요.")
    # DB 칸 길이를 넘으면 저장할 때 500이 나므로 먼저 막는다.
    if len(city) > 40 or len(district) > 80:
        return error_response(400, "city나 region 값이 너무 길어요.")

    station_name = _resolve_station_name(city, district)

    parsed_start = _parse_measure_date(start_date)
    parsed_end = _parse_measure_date(end_date)
    yesterday = timezone.localdate() - timedelta(days=1)
    if parsed_end and parsed_end > yesterday:
        parsed_end = yesterday
    effective_start_date = parsed_start.strftime('%Y%m%d') if parsed_start else start_date
    effective_end_date = parsed_end.strftime('%Y%m%d') if parsed_end else end_date

    stored_items = _load_stored_past_dust(city, district, station_name, effective_start_date, effective_end_date)
    realtime_daily_items = _load_stored_realtime_daily_dust(city, district, station_name, effective_start_date, effective_end_date)
    merged_items = _merge_past_items(stored_items, realtime_daily_items)
    api_items = []
    saved_count = 0

    latest_merged_date = _latest_past_item_date(merged_items)
    should_fetch_api = (
        parsed_start
        and parsed_end
        and parsed_start <= parsed_end
        and (
            not merged_items
            or latest_merged_date is None
            or latest_merged_date < parsed_end
        )
        # 남이 아무 지역·기간이나 넣어 에어코리아 하루 한도를 쓰지 못하게, 아는 측정소만 IP 제한 안에서 묻는다.
        # 걸려도 오류를 내지 않고 저장된 값만 돌려준다.
        and _find_air_quality_station(canonical_sido_name(city), station_name) is not None
        and _place_search_allowed(request, "past_dust")
    )
    if should_fetch_api:
        fetch_start = max(parsed_start, parsed_end - timedelta(days=PAST_DUST_FETCH_DAYS - 1))
        api_items, _ = _fetch_past_dust_items_by_station(station_name, fetch_start, parsed_end, allow_api=True)
        if api_items:
            saved_count = _store_past_dust_items(city, district, station_name, api_items)
            stored_items = _load_stored_past_dust(city, district, station_name, effective_start_date, effective_end_date)
            realtime_daily_items = _load_stored_realtime_daily_dust(city, district, station_name, effective_start_date, effective_end_date)
            merged_items = _merge_past_items(stored_items, realtime_daily_items, api_items)

    return Response({
        "items": merged_items,
        "api_count": len(api_items),
        "stored_count": len(stored_items),
        "realtime_daily_count": len(realtime_daily_items),
        "saved_count": saved_count,
        "source": "stored_first",
    })


@api_view(['GET'])
def holidays(request):
    # 저장된 공휴일만 읽는다. 천문연구원 API 호출은 collect_holidays(매일 아침)가 맡는다.
    try:
        year = int(request.GET.get("year") or timezone.localdate().year)
    except ValueError:
        year = 0
    if not 2000 <= year <= 2100:
        return error_response(400, "year는 2000~2100 사이 숫자여야 해요.")
    response = Response({"year": year, "items": holidays_for_year(year)})
    response["Cache-Control"] = "public, max-age=3600"
    return response
