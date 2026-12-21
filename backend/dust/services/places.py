"""네이버 지역 검색과 결과를 화면용으로 다듬는 보조 함수."""
import html
import logging
import re
from urllib.parse import unquote_to_bytes

from dust.config import (NAVER_API_HUB_CLIENT_ID, NAVER_API_HUB_CLIENT_SECRET,
                         NAVER_API_HUB_LOCAL_SEARCH_URL, NAVER_GEOCODE_URL, NAVER_LOCAL_SEARCH_URL,
                         NAVER_MAP_CLIENT_ID, NAVER_MAP_CLIENT_SECRET,
                         NAVER_SEARCH_CLIENT_ID, NAVER_SEARCH_CLIENT_SECRET)
from dust.external_api import public_api_get
from dust.services.common import _to_float

logger = logging.getLogger(__name__)


class PlaceSearchUnavailable(RuntimeError):
    pass


class PlaceSearchFailed(RuntimeError):
    pass


def _strip_html(value):
    # 네이버는 이름의 & 를 &amp; 로 보내서 태그를 지운 뒤 HTML 문자도 풂(KT&amp;G → KT&G)
    return html.unescape(re.sub(r"<[^>]+>", "", value or "")).strip()


def _naver_coord(value):
    number = _to_float(value)
    if number is None:
        return None
    return number / 10000000 if abs(number) > 1000 else number


# 숫자가 있거나 '~로·~길·~동·~읍·~면·~리·~가'로 끝나는 말이 있으면 주소일 수 있어 주소 검색도 한다.
# ('코엑스'·'강남역' 같은 장소 이름에는 주소 검색을 부르지 않아 호출 수를 아낀다.)
_ADDRESS_HINT = re.compile(r"\d|[가-힣](?:로|길|동|읍|면|리|가)(?:\s|$)")


def looks_like_address(query):
    return bool(_ADDRESS_HINT.search(query or ""))


def geocode_address(query, count=2, timeout=4):
    """네이버 지도 주소 검색. 장소 검색 결과와 같은 모양으로 돌려준다. 키가 없거나 실패하면 빈 목록."""
    if not (NAVER_MAP_CLIENT_ID and NAVER_MAP_CLIENT_SECRET) or not looks_like_address(query):
        return []
    try:
        response = public_api_get(NAVER_GEOCODE_URL, params={"query": query, "count": count}, headers={
            "X-NCP-APIGW-API-KEY-ID": NAVER_MAP_CLIENT_ID,
            "X-NCP-APIGW-API-KEY": NAVER_MAP_CLIENT_SECRET,
        }, timeout=timeout)
        data = response.json() if response.status_code < 400 else {}
    except Exception:
        # 주소 검색이 안 돼도 장소 검색은 그대로 보여 준다.
        logger.warning("Naver geocode request failed")
        return []
    if response.status_code >= 400:
        logger.warning("Naver geocode returned %s", response.status_code)
    addresses = data.get("addresses") if isinstance(data, dict) else None
    items = []
    for index, address in enumerate(addresses if isinstance(addresses, list) else []):
        if not isinstance(address, dict):
            continue
        lat = _to_float(address.get("y"))
        lng = _to_float(address.get("x"))
        road = address.get("roadAddress") or ""
        jibun = address.get("jibunAddress") or ""
        if lat is None or lng is None or not (road or jibun):
            continue
        items.append({
            "id": f"geocode:{address.get('x')}:{address.get('y')}:{index}",
            "label": road or jibun,
            "address": jibun if road and jibun else "",
            "category": "주소",
            "link": "",
            "lat": lat,
            "lng": lng,
            "source": "naver_geocode",
        })
    return items[:count]


# sort="comment"면 리뷰 많은 순(홈 추천 가이드의 동네 핫플). 없으면 네이버 정확도 순.
def search_naver_places(query, display=5, timeout=6, sort=None):
    display = max(1, min(int(display), 5))
    if NAVER_API_HUB_CLIENT_ID and NAVER_API_HUB_CLIENT_SECRET:
        url = NAVER_API_HUB_LOCAL_SEARCH_URL
        headers = {
            "X-NCP-APIGW-API-KEY-ID": NAVER_API_HUB_CLIENT_ID,
            "X-NCP-APIGW-API-KEY": NAVER_API_HUB_CLIENT_SECRET,
        }
    elif NAVER_SEARCH_CLIENT_ID and NAVER_SEARCH_CLIENT_SECRET:
        url = NAVER_LOCAL_SEARCH_URL
        headers = {
            "X-Naver-Client-Id": NAVER_SEARCH_CLIENT_ID,
            "X-Naver-Client-Secret": NAVER_SEARCH_CLIENT_SECRET,
        }
    else:
        logger.warning("Naver search credentials are not configured.")
        raise PlaceSearchUnavailable()
    try:
        params = {"query": query, "display": display}
        if sort == "comment":
            params["sort"] = "comment"
        response = public_api_get(url, params=params, headers=headers, timeout=timeout)
        data = response.json()
    except Exception as exc:
        logger.exception("Naver place search request failed")
        raise PlaceSearchFailed() from exc
    if response.status_code >= 400:
        logger.warning("Naver place search returned %s", response.status_code)
        raise PlaceSearchFailed()

    # 바깥 API가 모양이 다른 응답(목록, 문자열, null 항목)을 줘도 예외로 터지지 않게 걸러 낸다.
    raw_items = data.get("items") if isinstance(data, dict) else None
    if not isinstance(raw_items, list):
        raw_items = []
    items = []
    for index, item in enumerate(raw_items):
        if not isinstance(item, dict):
            continue
        lat = _naver_coord(item.get("mapy"))
        lng = _naver_coord(item.get("mapx"))
        if lat is None or lng is None:
            continue
        label = _strip_html(item.get("title")) or item.get("address") or query
        items.append({
            "id": f"naver:{item.get('mapx')}:{item.get('mapy')}:{index}",
            "label": label,
            "address": item.get("roadAddress") or item.get("address") or "",
            "category": item.get("category") or "",
            "link": item.get("link") or "",
            "lat": lat,
            "lng": lng,
            "source": "naver_local",
        })
    return items


NAVER_IMAGE_SEARCH_URL = "https://openapi.naver.com/v1/search/image"


# 홈 추천 가이드의 장소 사진: 네이버 이미지 검색에서 https 썸네일을 준다. 없거나 실패하면 빈 문자열.
# name을 주면 사진 제목에 그 이름이 든 것만 쓴다(_has_name) — 첫 결과가 다른 가게 사진인 일이 잦아서.
# 가게가 올린 로고 그림('_로고_갈.jpeg')은 가게 사진이 아님. 그 뒤 사진은 다른 것(가수 사진 등)이 걸려서, 로고가 나오면 사진 없음으로 봄. 파일 이름은 utf-8 또는 euc-kr로 인코딩돼 있음.
# 장소가 아니라 개발·사건·행사·집회 뉴스 사진(호텔 조감도, 케이블카 반대 집회 등)이나 검색 모음 화면일 때 제목에 나오는 말. 장소 이름에 든 말이면 괜찮음.
_NEWS_WORD = re.compile(r"호텔|리조트|아파트|분양|조감도|착공|들어선다|시신|숨진|사망|화재|사고|대회|선발|선거"
                        r"|집회|시위|기자회견|반대|반발|규탄|농성|촉구|백지화|싸움|목숨|논란|독점|환경부|고장|고립|테러|착취|혈세|엉망|검색결과")
_GENERIC_WORD = re.compile(r"^(카페|커피|베이커리|식당|디저트|로스터스|로스터즈|로스터리|cafe|coffee|bakery|앤|&)+$|.점$", re.IGNORECASE)


def _has_name(text, name, query):
    """글에 장소 이름의 낱말이 모두 들어 있는지(띄어쓰기 무시). 첫 낱말만 보면 '스위밍 터틀'에 '오픈워터스위밍' 대회가 걸린다.
    '카페'·'광안본점' 같은 말과 검색어에 이미 있는 지역 이름은 빼고 본다."""
    words = name.split()
    area = query.replace(name, " ").split() if name in query else []
    core = [w for w in words if not _GENERIC_WORD.search(w) and not any(a.startswith(w) or w.startswith(a) for a in area)] or words
    # 남은 이름이 두 글자 이하면 '덕미'에 '덕미생선구이'가 걸려서 따로 떨어진 낱말일 때만(조사는 괜찮음)
    if len(core) == 1 and len(core[0]) <= 2:
        return bool(re.search(rf"(?<![가-힣A-Za-z0-9]){re.escape(core[0])}(?:[은는이가을를에의도와과로]?)(?![가-힣A-Za-z0-9])", text, re.IGNORECASE))
    text = re.sub(r"\s", "", text).lower()
    return all(word.lower() in text for word in core)


_LOGO = re.compile(r"로고|logo", re.IGNORECASE)


def _is_logo(link):
    raw = unquote_to_bytes((link or "").rsplit("/", 1)[-1])
    return any(_LOGO.search(raw.decode(enc, "ignore")) for enc in ("utf-8", "euc-kr"))


def search_place_image(query, timeout=5, name=""):
    if not (NAVER_SEARCH_CLIENT_ID and NAVER_SEARCH_CLIENT_SECRET):
        return ""
    headers = {"X-Naver-Client-Id": NAVER_SEARCH_CLIENT_ID, "X-Naver-Client-Secret": NAVER_SEARCH_CLIENT_SECRET}
    try:
        response = public_api_get(NAVER_IMAGE_SEARCH_URL, params={"query": query, "display": 10, "filter": "medium"}, headers=headers, timeout=timeout)
        data = response.json() if response.status_code < 400 else {}
    except Exception:
        logger.exception("Naver image search request failed")
        return ""
    items = data.get("items") if isinstance(data, dict) else None
    for item in items if isinstance(items, list) else []:
        # 핀터레스트 그림은 제목만 가게 이름이고 사진은 딴판일 때가 많아 건너뜀(가수·모델 사진이 나왔음)
        if isinstance(item, dict) and "pinimg.com" in (item.get("link") or ""):
            continue
        url = item.get("thumbnail") if isinstance(item, dict) else None
        title = _strip_html(item.get("title")) if isinstance(item, dict) else ""
        if name and any(word not in name for word in _NEWS_WORD.findall(title)):
            continue
        if isinstance(url, str) and url.startswith("https://") and _has_name(title, name, query):
            return "" if _is_logo(item.get("link")) else url
    return ""


# 관광공사 관광정보의 공식 사진(관광지·박물관·아쿠아리움 같은 큰 곳만 있음, 작은 가게는 없음).
# 블로그 사진은 사람 얼굴이 나와서 안 씀. 이름이 같은 곳만(앞에 시·도 이름이 붙은 '부산 감천문화마을'은 됨,
# '해운대'에 '닷노트 해운대'는 안 됨). 키가 없거나 실패하면 빈 값.
TOUR_KEYWORD_URL = "https://apis.data.go.kr/B551011/KorService2/searchKeyword2"
_SIDO_PREFIX = ("", "서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종", "경기", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주")


def tour_place_image(name, timeout=5):
    return tour_place(name, timeout=timeout, with_info=False)["image"]


TOUR_DETAIL_URL = "https://apis.data.go.kr/B551011/KorService2/detailCommon2"
TOUR_INTRO_URL = "https://apis.data.go.kr/B551011/KorService2/detailIntro2"
# 이용 정보 항목은 관광지·문화시설·레포츠·음식점마다 이름이 달라서 앞부분으로 고름(usetimeculture, opentimefood …)
_TOUR_INFO_KEYS = (("hours", ("usetime", "opentime")), ("rest", ("restdate",)), ("fee", ("usefee",)), ("menu", ("firstmenu",)), ("tel", ("infocenter",)))


def _tour_text(value):
    text = re.sub(r"<[^>]+>", " ", html.unescape(str(value or "")))
    return " ".join(text.split())


def _tour_items(response):
    items = ((response.json().get("response") or {}).get("body") or {}).get("items") if response.status_code < 400 else None
    raw = items.get("item") or [] if isinstance(items, dict) else []
    return [item for item in (raw if isinstance(raw, list) else [raw]) if isinstance(item, dict)]


# 홈 추천 가이드의 장소 소개·이용 정보(관광공사에 같은 이름이 있을 때만): 소개 한두 문장, 운영 시간·휴무·요금·대표 메뉴·문의.
# 사진과 같은 검색 결과를 써서 요청은 같은 곳일 때만 2번 늘어남. 실패하면 빈 값.
def _tour_info(key, item, timeout):
    params = {"serviceKey": key, "MobileOS": "ETC", "MobileApp": "WeatherTodo", "_type": "json", "contentId": item.get("contentid")}
    info = {}
    try:
        common = _tour_items(public_api_get(TOUR_DETAIL_URL, params=params, timeout=timeout))
        overview = _tour_text(common[0].get("overview")) if common else ""
        if overview:
            info["overview"] = overview if len(overview) <= 160 else overview[:160].rsplit(" ", 1)[0] + "…"
        intro = _tour_items(public_api_get(TOUR_INTRO_URL, params={**params, "contentTypeId": item.get("contenttypeid")}, timeout=timeout))
        for field, prefixes in _TOUR_INFO_KEYS:
            value = next((_tour_text(v) for k, v in (intro[0] if intro else {}).items() if k.startswith(prefixes) and _tour_text(v) not in ("", "0")), "")
            if value:
                info[field] = value[:80]
    except Exception:
        logger.exception("Tour place info request failed")
    return info


def tour_place(name, timeout=5, with_info=True):
    from dust.services.festivals import _service_key  # festivals가 places를 부르지 않게 여기서

    key = _service_key()
    want = re.sub(r"\s", "", name).lower()
    empty = {"image": "", "info": {}}
    if not key or not want:
        return empty
    try:
        response = public_api_get(TOUR_KEYWORD_URL, params={"serviceKey": key, "MobileOS": "ETC", "MobileApp": "WeatherTodo", "_type": "json",
                                                            "numOfRows": 10, "pageNo": 1, "keyword": name}, timeout=timeout)
        raw = _tour_items(response)
    except Exception:
        logger.exception("Tour place image request failed")
        return empty
    for item in raw:
        title = re.sub(r"\s", "", item.get("title") or "").lower()
        if not title.endswith(want) or title[:len(title) - len(want)] not in _SIDO_PREFIX:
            continue
        url = (item.get("firstimage") or item.get("firstimage2") or "").strip().replace("http://", "https://", 1)
        return {"image": url if url.startswith("https://") else "", "info": _tour_info(key, item, timeout) if with_info else {}}
    return empty


NAVER_BLOG_SEARCH_URL = "https://openapi.naver.com/v1/search/blog.json"
# 협찬·광고 글은 빼려고(요약에 그런 말이 보일 때만 걸러짐)
_SPONSORED = re.compile(r"협찬|제공받|원고료|소정의|광고|체험단")
# 요약 앞부분이 주소 나열이면(예: '… 서전로46번길 8 1층') 리뷰가 아니라서 건너뜀
_ADDRESS_LIKE = re.compile(r"\d+\s*(번길|길|로)\s*\d|\d+\s*층|^(출처|주소|위치|영업시간)\s*[:：]")
# 블로그 말투 자음·이모티콘 덩어리(ㅎㅎ, ㅋㅋ, ㅠㅠ, ^^, ;;)는 지움
_CHAT_NOISE = re.compile(r"[ㄱ-ㅎㅏ-ㅣ]{2,}|\^\^+|;;+")


# 홈 추천 가이드의 리뷰 한 줄: 네이버 블로그 검색에서 화면에 보일 요약에 그 장소 이름이 든 첫 글의 요약(제목에만 있으면 근처 다른 가게 글일 때가 많음).
# 실제 방문 후기라는 보장은 없음. 없거나 실패하면 빈 값.
def search_place_review(query, timeout=5, name=""):
    empty = {"text": "", "link": ""}
    if not (NAVER_SEARCH_CLIENT_ID and NAVER_SEARCH_CLIENT_SECRET):
        return empty
    headers = {"X-Naver-Client-Id": NAVER_SEARCH_CLIENT_ID, "X-Naver-Client-Secret": NAVER_SEARCH_CLIENT_SECRET}
    try:
        response = public_api_get(NAVER_BLOG_SEARCH_URL, params={"query": query, "display": 10, "sort": "sim"}, headers=headers, timeout=timeout)
        data = response.json() if response.status_code < 400 else {}
    except Exception:
        logger.exception("Naver blog search request failed")
        return empty
    items = data.get("items") if isinstance(data, dict) else None
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict):
            continue
        text = " ".join(_CHAT_NOISE.sub(" ", _strip_html(item.get("description"))).split())
        title = _strip_html(item.get("title"))
        link = item.get("link") if isinstance(item.get("link"), str) else ""
        if len(text) < 10 or not link.startswith("https://") or _SPONSORED.search(text + title) or _ADDRESS_LIKE.search(text[:40]):
            continue
        # 끝에 여행 코스로 이름만 스치는 글은 다른 곳 이야기라 앞부분에서만 찾음
        if _has_name(text[:60], name, query):
            return {"text": text[:90], "link": link}
    return empty
