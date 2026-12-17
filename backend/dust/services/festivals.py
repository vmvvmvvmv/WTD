import logging
from datetime import date, timedelta

from django.core.cache import cache

from dust.config import AIRKOREA_SERVICE_KEY, KMA_API_KEY, PUBLIC_DATA_API_KEY, _public_data_service_key
from dust.current_dust_service import canonical_sido_name
from dust.external_api import public_api_get
from dust.services.common import _to_float

logger = logging.getLogger(__name__)

# 한국관광공사 국문 관광정보(축제·공연·행사). 공공데이터포털 키에 '활용신청'이 돼 있어야 함.
FESTIVAL_URL = "https://apis.data.go.kr/B551011/KorService2/searchFestival2"
FESTIVAL_CACHE_SECONDS = 6 * 60 * 60
# 전국 행사는 한 달에 100건 안팎이라 한 번에 다 받아 시·도로 거름(호출은 6시간에 한 번, 모든 사용자가 함께 씀)
FESTIVAL_ROWS = 500
FESTIVAL_AHEAD_DAYS = 14


def _yyyymmdd(value):
    return f"{value[:4]}-{value[4:6]}-{value[6:8]}" if value and len(value) == 8 and value.isdigit() else ""


def _parse_items(data):
    body = ((data or {}).get("response") or {}).get("body") or {}
    items = (body.get("items") or {}) if isinstance(body.get("items"), dict) else {}
    raw = items.get("item") or []
    raw = raw if isinstance(raw, list) else [raw]
    events = []
    for item in raw:
        start, end = _yyyymmdd(item.get("eventstartdate")), _yyyymmdd(item.get("eventenddate"))
        lat, lng = _to_float(item.get("mapy")), _to_float(item.get("mapx"))
        title = (item.get("title") or "").strip()
        if not (title and start and end):
            continue
        image = (item.get("firstimage") or item.get("firstimage2") or "").strip()
        events.append({
            "id": str(item.get("contentid") or title),
            "title": title,
            "start": start,
            "end": end,
            "address": " ".join(f"{item.get('addr1') or ''} {item.get('addr2') or ''}".split()),
            "lat": lat,
            "lng": lng,
            # 앱 이미지는 https만 받음
            "image": image.replace("http://", "https://", 1),
            "tel": (item.get("tel") or "").strip(),
        })
    return events


def fetch_national_festivals(today):
    """오늘 이후로 열리는(이미 시작해 진행 중인 것 포함) 전국 행사. 실패하면 빈 목록(캐시 안 함)."""
    key = _public_data_service_key(PUBLIC_DATA_API_KEY) or AIRKOREA_SERVICE_KEY or KMA_API_KEY
    if not key:
        return []
    cache_key = f"festivals_v1_{today.isoformat()}"
    cached = cache.get(cache_key)
    if cached is not None:
        return cached
    params = {"serviceKey": key, "MobileOS": "ETC", "MobileApp": "WeatherTodo", "_type": "json",
              "numOfRows": FESTIVAL_ROWS, "pageNo": 1, "arrange": "C", "eventStartDate": today.strftime("%Y%m%d")}
    try:
        response = public_api_get(FESTIVAL_URL, params=params, timeout=10)
        response.raise_for_status()
        events = _parse_items(response.json())
    except Exception as exc:  # noqa: BLE001 - 바깥 API 실패는 빈 목록으로
        logger.warning("festival fetch failed: %s", type(exc).__name__)
        return []
    cache.set(cache_key, events, FESTIVAL_CACHE_SECONDS)
    return events


def _in_area(address, area):
    first = (address or "").split(" ")[0]
    # '전남광주통합특별시'처럼 새 이름도 시·도 이름이 들어 있으면 같은 곳으로 봄
    return bool(area) and (canonical_sido_name(first) == area or area in first)


def festivals_for_area(events, area, today, ahead_days=FESTIVAL_AHEAD_DAYS, limit=10):
    """그 시·도에서 오늘부터 ahead_days 안에 열려 있는 행사. 진행 중인 것 먼저, 그다음 시작일 순."""
    last = (today + timedelta(days=ahead_days)).isoformat()
    now = today.isoformat()
    picked = [event for event in events if _in_area(event["address"], area) and event["start"] <= last and event["end"] >= now]
    # 1년 내내 하는 상설 행사는 뒤로(이번 주 소식이 먼저 보이게)
    long_running = lambda event: (date.fromisoformat(event["end"]) - date.fromisoformat(event["start"])).days > 90  # noqa: E731
    picked.sort(key=lambda event: (long_running(event), event["start"] > now, event["start"], event["title"]))
    return picked[:limit]
