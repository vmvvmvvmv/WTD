import html
import logging
import re
import unicodedata
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

from django.core.cache import cache

from dust.config import AIRKOREA_SERVICE_KEY, KMA_API_KEY, PUBLIC_DATA_API_KEY, _public_data_service_key
from dust.current_dust_service import canonical_sido_name
from dust.external_api import REQUEST_TIMEOUT, public_api_get
from dust.services.common import _to_float

logger = logging.getLogger(__name__)

# 한국관광공사 국문 관광정보(축제·공연·행사). 공공데이터포털 키에 '활용신청'이 돼 있어야 함.
FESTIVAL_URL = "https://apis.data.go.kr/B551011/KorService2/searchFestival2"
FESTIVAL_CACHE_SECONDS = 6 * 60 * 60
# 바깥 API가 느리거나 멈췄을 때 추천 탭을 여는 사람마다 다시 기다리지 않게, 실패도 잠깐 기억한다.
FAILURE_CACHE_SECONDS = 5 * 60
FAILED = "failed"  # 캐시에 둔 실패 표시. 목록 함수는 None을 돌려줘 앱이 "행사 없음"과 "못 받음"을 가린다.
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
    """그 시·도에서 오늘부터 ahead_days 안에 열려 있는 공연·전시·축제(문화정보원). 실패하면 None(실패는 5분 기억)."""
    key = _service_key()
    if not (key and area):
        return []
    cache_key = f"culture_events_v1_{area}_{today.isoformat()}"
    cached = cache.get(cache_key)
    if cached is not None:
        return None if cached == FAILED else cached
    params = {"serviceKey": key, "from": today.strftime("%Y%m%d"), "to": (today + timedelta(days=ahead_days)).strftime("%Y%m%d"),
              "sido": area, "numOfrows": CULTURE_ROWS, "PageNo": 1}
    try:
        response = public_api_get(CULTURE_AREA_URL, params=params, timeout=REQUEST_TIMEOUT)
        response.raise_for_status()
        events = _parse_culture_xml(response.text, area)
    except Exception as exc:  # noqa: BLE001 - 바깥 API 실패는 빈 목록으로
        logger.warning("culture fetch failed: %s", type(exc).__name__)
        cache.set(cache_key, FAILED, FAILURE_CACHE_SECONDS)
        return None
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
    """오늘 이후로 열리는(이미 시작해 진행 중인 것 포함) 전국 행사. 실패하면 None(실패는 5분 기억)."""
    key = _service_key()
    if not key:
        return []
    cache_key = f"festivals_v2_{today.isoformat()}"
    cached = cache.get(cache_key)
    if cached is not None:
        return None if cached == FAILED else cached
    params = {"serviceKey": key, "MobileOS": "ETC", "MobileApp": "WeatherTodo", "_type": "json",
              "numOfRows": FESTIVAL_ROWS, "pageNo": 1, "arrange": "C", "eventStartDate": today.strftime("%Y%m%d")}
    try:
        response = public_api_get(FESTIVAL_URL, params=params, timeout=REQUEST_TIMEOUT)
        response.raise_for_status()
        events = _parse_items(response.json())
    except Exception as exc:  # noqa: BLE001 - 바깥 API 실패는 빈 목록으로
        logger.warning("festival fetch failed: %s", type(exc).__name__)
        cache.set(cache_key, FAILED, FAILURE_CACHE_SECONDS)
        return None
    cache.set(cache_key, events, FESTIVAL_CACHE_SECONDS)
    return events


# 겨울(11~2월)에만 스키장·눈썰매장(관광공사 레포츠 낱말 검색, 날짜 없는 장소). 앱의 '# 스키·눈썰매' 테마.
SPOT_URL = "https://apis.data.go.kr/B551011/KorService2/searchKeyword2"
WINTER_MONTHS = (11, 12, 1, 2)
WINTER_SPOT_KINDS = ("스키장", "눈썰매장")
SPOT_CACHE_SECONDS = 24 * 60 * 60
SPOT_LIMIT = 25


def _parse_spots(data, kind):
    body = ((data or {}).get("response") or {}).get("body") or {}
    items = (body.get("items") or {}) if isinstance(body.get("items"), dict) else {}
    raw = items.get("item") or []
    raw = raw if isinstance(raw, list) else [raw]
    spots = []
    for item in raw:
        title = (item.get("title") or "").strip()
        # '수상스키장'은 여름 것
        if not title or "수상" in title or kind not in title:
            continue
        spots.append({
            "id": str(item.get("contentid") or title),
            "title": title,
            "start": "",
            "end": "",
            "address": " ".join(f"{item.get('addr1') or ''} {item.get('addr2') or ''}".split()),
            "lat": _to_float(item.get("mapy")),
            "lng": _to_float(item.get("mapx")),
            "image": (item.get("firstimage") or item.get("firstimage2") or "").strip().replace("http://", "https://", 1),
            "tel": (item.get("tel") or "").strip(),
            "kind": kind,
            "place": "",
        })
    return spots


def fetch_winter_spots(today):
    """겨울이면 전국 스키장·눈썰매장, 아니면 빈 목록. 하루 한 번 받음(실패는 5분 기억)."""
    if today.month not in WINTER_MONTHS:
        return []
    key = _service_key()
    if not key:
        return []
    cache_key = f"winter_spots_v1_{today.isoformat()}"
    cached = cache.get(cache_key)
    if cached is not None:
        return cached
    spots = []
    try:
        for kind in WINTER_SPOT_KINDS:
            response = public_api_get(SPOT_URL, params={"serviceKey": key, "MobileOS": "ETC", "MobileApp": "WeatherTodo", "_type": "json",
                                                        "numOfRows": 50, "pageNo": 1, "keyword": kind, "contentTypeId": 28}, timeout=REQUEST_TIMEOUT)
            response.raise_for_status()
            spots += _parse_spots(response.json(), kind)
    except Exception as exc:  # noqa: BLE001 - 바깥 API 실패는 빈 목록으로
        logger.warning("winter spots failed: %s", type(exc).__name__)
        cache.set(cache_key, [], FAILURE_CACHE_SECONDS)
        return []
    cache.set(cache_key, spots, SPOT_CACHE_SECONDS)
    return spots


def spots_for_area(spots, area, limit=SPOT_LIMIT):
    # 내 시·도 것을 먼저, 나머지는 전국(부산엔 스키장이 없음)
    return sorted(spots, key=lambda spot: (not _in_area(spot["address"], area), spot["kind"], spot["title"]))[:limit]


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
    # 관광공사 원문이 '- 평일 16:00~22:00- 주말 11:00~22:00'처럼 줄바꿈 없이 붙어 오면 '- 항목'마다 줄을 나눔
    text = "\n".join(_BULLET_JOIN.sub("\n- ", line) if line.strip().startswith("-") else line for line in text.splitlines())
    return "\n".join(" ".join(line.split()) for line in text.splitlines()).strip()


_BULLET_JOIN = re.compile(r"(?<=[\d)])\s?-\s?(?=[가-힣])")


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
    common = public_api_get(TOUR_COMMON_URL, params=base, timeout=REQUEST_TIMEOUT)
    common.raise_for_status()
    item = _first_item(common.json())
    intro_item = {}
    # 행사(15)가 아니면 그 종류로 소개를 받음(레포츠 28: 이용 시간·요금·문의)
    content_type = str((item or {}).get("contenttypeid") or 15)
    try:
        intro = public_api_get(TOUR_INTRO_URL, params={**base, "contentTypeId": content_type}, timeout=REQUEST_TIMEOUT)
        intro.raise_for_status()
        intro_item = _first_item(intro.json())
    except Exception:  # noqa: BLE001 - 소개(시간·요금)는 없어도 됨
        pass
    if not item:
        return None
    return {
        "overview": _plain(item.get("overview"))[:1200],
        "time": _plain(intro_item.get("playtime") or intro_item.get("usetimeleports")),
        "place": _plain(intro_item.get("eventplace")),
        "address": " ".join(f"{item.get('addr1') or ''} {item.get('addr2') or ''}".split()),
        "price": _plain(intro_item.get("usetimefestival") or intro_item.get("usefeeleports")),
        "tel": _plain(item.get("tel") or intro_item.get("sponsor1tel") or intro_item.get("infocenterleports")),
        "homepage": _web_link(item.get("homepage") or intro_item.get("eventhomepage")),
        "booking": "",
    }


def _culture_detail(seq, key):
    response = public_api_get(CULTURE_DETAIL_URL, params={"serviceKey": key, "seq": seq}, timeout=REQUEST_TIMEOUT)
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


SUMMARY_FETCH_LIMIT = 10
SUMMARY_MAX_CHARS = 70
# 한 줄 소개로 안 쓰는 문장: 주최·주관·문의 안내, 날짜로 시작하는 일정 안내(기간은 배너에 따로 나옴)
_DRY_SENTENCE = re.compile(r"주최|주관|후원|문의|※|^\d{1,4}\s*[년월.]")


def _summary(overview):
    """소개 글의 첫 문장(길면 70자에서 자름). 배너 한 줄 소개용."""
    # 보도자료식 괄호 덧붙임("해운대구(구청장 ○○○)는")은 뺌
    text = re.sub(r"\s+", " ", re.sub(r"\([^()]{1,20}\)", "", overview or "")).strip()
    if not text:
        return ""
    # 보기 좋은 첫 문장: 딱딱한 문장·한글이 절반도 안 되는 문장(영문 홍보 문구·날짜 나열)은 건너뜀, 없으면 소개 없음
    sentences = [part.strip() for part in re.findall(r".+?(?:[.!?。](?=\s|$)|$)", unicodedata.normalize("NFKC", text)) if part.strip()]
    sentence = next((part for part in sentences if not _DRY_SENTENCE.search(part) and _hangul_share(part) >= 0.5), "")
    return sentence if len(sentence) <= SUMMARY_MAX_CHARS else sentence[: SUMMARY_MAX_CHARS - 1].rstrip() + "…"


def _hangul_share(text):
    letters = [char for char in text if char.isalnum()]
    return sum("가" <= char <= "힣" for char in letters) / len(letters) if letters else 0


def attach_summaries(events, fetch_limit=SUMMARY_FETCH_LIMIT):
    """목록 행사마다 한 줄 소개(summary)를 붙임. 하루 캐시된 상세를 쓰고, 없는 것은 한 번에 앞에서부터 10건만 새로 받음.
    shortcut: 공공데이터 하루 호출 한도 때문에 한 요청에 10건씩만 채움, 목록을 몇 번 열면 다 채워짐(한도가 넉넉하면 늘리기)."""
    details = {event["id"]: cache.get(f"event_detail_v1_{event['id']}") for event in events}
    missing = [event_id for event_id, detail in details.items() if detail is None][:fetch_limit]
    if missing:
        with ThreadPoolExecutor(max_workers=5) as pool:
            for event_id, detail in zip(missing, pool.map(fetch_event_detail, missing)):
                details[event_id] = detail
    return [{**event, "summary": _summary((details.get(event["id"]) or {}).get("overview"))} for event in events]


def fetch_event_detail(event_id):
    """추천 탭 행사 상세(소개·시간·요금·전화·홈페이지·예매). 모르는 id나 실패는 None(실패는 5분 기억)."""
    event_id = (event_id or "").strip()
    culture = _CULTURE_ID.match(event_id)
    if not (culture or _TOUR_ID.match(event_id)):
        return None
    cache_key = f"event_detail_v1_{event_id}"
    cached = cache.get(cache_key)
    if cached is not None:
        # 하루 캐시에 옛 모양으로 남은 시간 줄도 바로 나눠 보이게
        return {**cached, "time": _plain(cached.get("time"))}
    key = _service_key()
    if not key or cache.get(f"{cache_key}:failed"):
        return None
    try:
        detail = _culture_detail(culture.group(1), key) if culture else _tour_detail(event_id, key)
    except Exception as exc:  # noqa: BLE001 - 바깥 API 실패
        logger.warning("event detail failed: %s", type(exc).__name__)
        cache.set(f"{cache_key}:failed", True, FAILURE_CACHE_SECONDS)
        return None
    if detail:
        cache.set(cache_key, detail, DETAIL_CACHE_SECONDS)
    return detail
