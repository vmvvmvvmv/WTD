import html
import logging
import re
import xml.etree.ElementTree as ET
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
# 한국문화정보원 '한눈에보는문화정보'(공연·전시·축제, 시·도별). 같은 공공데이터포털 키, 따로 활용신청.
CULTURE_AREA_URL = "https://apis.data.go.kr/B553457/cultureinfo/area2"
CULTURE_ROWS = 100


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
            "kind": "축제",
            "place": "",
        })
    return events


def _service_key():
    return _public_data_service_key(PUBLIC_DATA_API_KEY) or AIRKOREA_SERVICE_KEY or KMA_API_KEY


def _culture_kind(realm):
    if "전시" in realm:
        return "전시"
    if "축제" in realm or "행사" in realm:
        return "축제"
    return "공연"


def _parse_culture_xml(text, area):
    root = ET.fromstring(text)
    events = []
    for item in root.iter("item"):
        get = lambda tag: (item.findtext(tag) or "").strip()  # noqa: E731
        # 제목이 '&amp;lt;' 처럼 두 번 감싸여 옴
        title = html.unescape(html.unescape(get("title")))
        # 앞에 붙은 '[부산] ' 같은 지역 꼬리표는 뺌(다른 꼬리표는 둠)
        title = re.sub(rf"^\[{re.escape(area)}\]\s*", "", title)
        start, end = _yyyymmdd(get("startDate")), _yyyymmdd(get("endDate"))
        if not (title and start and end):
            continue
        image = get("thumbnail")
        events.append({
            "id": f"culture-{get('seq') or title}",
            "title": title,
            "start": start,
            "end": end,
            "address": " ".join(f"{get('area') or area} {get('sigungu')} {get('place')}".split()),
            "lat": _to_float(get("gpsY")),
            "lng": _to_float(get("gpsX")),
            "image": image.replace("http://", "https://", 1) if image.startswith("http") else "",
            "tel": "",
            "kind": _culture_kind(get("realmName")),
            "place": html.unescape(get("place")),
        })
    return events


def fetch_culture_events(area, today, ahead_days=FESTIVAL_AHEAD_DAYS):
    """그 시·도에서 오늘부터 ahead_days 안에 열려 있는 공연·전시·축제(문화정보원). 실패하면 빈 목록(캐시 안 함)."""
    key = _service_key()
    if not (key and area):
        return []
    cache_key = f"culture_events_v1_{area}_{today.isoformat()}"
    cached = cache.get(cache_key)
    if cached is not None:
        return cached
    params = {"serviceKey": key, "from": today.strftime("%Y%m%d"), "to": (today + timedelta(days=ahead_days)).strftime("%Y%m%d"),
              "sido": area, "numOfrows": CULTURE_ROWS, "PageNo": 1}
    try:
        response = public_api_get(CULTURE_AREA_URL, params=params, timeout=10)
        response.raise_for_status()
        events = _parse_culture_xml(response.text, area)
    except Exception as exc:  # noqa: BLE001 - 바깥 API 실패는 빈 목록으로
        logger.warning("culture fetch failed: %s", type(exc).__name__)
        return []
    cache.set(cache_key, events, FESTIVAL_CACHE_SECONDS)
    return events


def _title_key(title):
    # '[부산] 그때, 변홍례'와 '그때 변홍례'처럼 같은 행사가 두 곳에서 오면 하나만
    return re.sub(r"\[[^\]]*\]|[^0-9A-Za-z가-힣]", "", title).lower()


# 놀러 갈 행사가 아닌 회의·강연류(문화정보원 '행사/축제'에 섞여 옴)
_NOT_OUTING = re.compile(r"토론회|세미나|포럼|설명회|공청회|간담회|심포지엄|워크숍|학술대회|컨퍼런스|콘퍼런스|교육생|모집")


def merge_events(*lists):
    seen, merged = set(), []
    for events in lists:
        for event in events:
            key = _title_key(event["title"])
            if _NOT_OUTING.search(event["title"]):
                continue
            if key and key not in seen:
                seen.add(key)
                merged.append(event)
    return merged


def fetch_national_festivals(today):
    """오늘 이후로 열리는(이미 시작해 진행 중인 것 포함) 전국 행사. 실패하면 빈 목록(캐시 안 함)."""
    key = _service_key()
    if not key:
        return []
    cache_key = f"festivals_v2_{today.isoformat()}"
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


def festivals_for_area(events, area, today, ahead_days=FESTIVAL_AHEAD_DAYS, limit=40):
    """그 시·도에서 오늘부터 ahead_days 안에 열려 있는 행사. 진행 중인 것 먼저, 그다음 시작일 순."""
    last = (today + timedelta(days=ahead_days)).isoformat()
    now = today.isoformat()
    picked = [event for event in events if _in_area(event["address"], area) and event["start"] <= last and event["end"] >= now]
    # 1년 내내 하는 상설 행사는 뒤로(이번 주 소식이 먼저 보이게)
    long_running = lambda event: (date.fromisoformat(event["end"]) - date.fromisoformat(event["start"])).days > 90  # noqa: E731
    picked.sort(key=lambda event: (long_running(event), event["start"] > now, event["start"], event["title"]))
    return picked[:limit]


TOUR_COMMON_URL = "https://apis.data.go.kr/B551011/KorService2/detailCommon2"
TOUR_INTRO_URL = "https://apis.data.go.kr/B551011/KorService2/detailIntro2"
CULTURE_DETAIL_URL = "https://apis.data.go.kr/B553457/cultureinfo/detail2"
DETAIL_CACHE_SECONDS = 24 * 60 * 60
_TOUR_ID = re.compile(r"^\d{1,12}$")
_CULTURE_ID = re.compile(r"^culture-(\d{1,12})$")


def _plain(text):
    # <br>·태그를 줄바꿈/빈칸으로, 엔티티는 풀기
    text = re.sub(r"<br\s*/?>", "\n", text or "", flags=re.I)
    text = html.unescape(html.unescape(re.sub(r"<[^>]+>", "", text)))
    return "\n".join(" ".join(line.split()) for line in text.splitlines()).strip()


def _web_link(value):
    """'<a href="https://...">' 나 'www.x.go.kr' 에서 https 주소 하나. 없으면 빈 값."""
    value = html.unescape(value or "")
    match = re.search(r"""href=["']([^"']+)""", value) or re.search(r"(https?://[^\s\"'<>]+|www\.[^\s\"'<>]+)", value)
    if not match:
        return ""
    link = match.group(1)
    link = link if link.startswith("http") else f"https://{link}"
    return link.replace("http://", "https://", 1)


def _first_item(data):
    items = ((((data or {}).get("response") or {}).get("body") or {}).get("items") or {})
    raw = items.get("item") if isinstance(items, dict) else None
    raw = raw if isinstance(raw, list) else [raw] if raw else []
    return raw[0] if raw else {}


def _tour_detail(content_id, key):
    base = {"serviceKey": key, "MobileOS": "ETC", "MobileApp": "WeatherTodo", "_type": "json", "contentId": content_id}
    common = public_api_get(TOUR_COMMON_URL, params=base, timeout=10)
    common.raise_for_status()
    item = _first_item(common.json())
    intro_item = {}
    try:
        intro = public_api_get(TOUR_INTRO_URL, params={**base, "contentTypeId": 15}, timeout=10)
        intro.raise_for_status()
        intro_item = _first_item(intro.json())
    except Exception:  # noqa: BLE001 - 소개(시간·요금)는 없어도 됨
        pass
    if not item:
        return None
    return {
        "overview": _plain(item.get("overview"))[:1200],
        "time": _plain(intro_item.get("playtime")),
        "place": _plain(intro_item.get("eventplace")),
        "address": " ".join(f"{item.get('addr1') or ''} {item.get('addr2') or ''}".split()),
        "price": _plain(intro_item.get("usetimefestival")),
        "tel": _plain(item.get("tel") or intro_item.get("sponsor1tel")),
        "homepage": _web_link(item.get("homepage") or intro_item.get("eventhomepage")),
        "booking": "",
    }


def _culture_detail(seq, key):
    response = public_api_get(CULTURE_DETAIL_URL, params={"serviceKey": key, "seq": seq}, timeout=10)
    response.raise_for_status()
    item = ET.fromstring(response.text).find(".//item")
    if item is None:
        return None
    get = lambda tag: (item.findtext(tag) or "").strip()  # noqa: E731
    return {
        "overview": _plain(get("contents1"))[:1200],
        "time": "",
        "place": _plain(get("place")),
        "address": _plain(get("placeAddr")),
        "price": _plain(get("price")),
        "tel": _plain(get("phone")),
        "homepage": _web_link(get("placeUrl")),
        "booking": _web_link(get("url")),
    }


def fetch_event_detail(event_id):
    """추천 탭 행사 상세(소개·시간·요금·전화·홈페이지·예매). 모르는 id나 실패는 None(실패는 캐시 안 함)."""
    event_id = (event_id or "").strip()
    culture = _CULTURE_ID.match(event_id)
    if not (culture or _TOUR_ID.match(event_id)):
        return None
    cache_key = f"event_detail_v1_{event_id}"
    cached = cache.get(cache_key)
    if cached is not None:
        return cached
    key = _service_key()
    if not key:
        return None
    try:
        detail = _culture_detail(culture.group(1), key) if culture else _tour_detail(event_id, key)
    except Exception as exc:  # noqa: BLE001 - 바깥 API 실패
        logger.warning("event detail failed: %s", type(exc).__name__)
        return None
    if detail:
        cache.set(cache_key, detail, DETAIL_CACHE_SECONDS)
    return detail
