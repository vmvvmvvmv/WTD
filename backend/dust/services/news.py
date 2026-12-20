"""네이버 뉴스 검색으로 날씨·미세먼지 뉴스를 모아 화면용으로 다듬는다."""
import html
import logging
import re
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor
from email.utils import parsedate_to_datetime
from urllib.parse import urljoin, urlparse

import requests

from dust.config import NAVER_SEARCH_CLIENT_ID, NAVER_SEARCH_CLIENT_SECRET
from dust.current_dust_service import SIDO_ALIASES
from dust.external_api import REQUEST_TIMEOUT, public_api_get

logger = logging.getLogger(__name__)

NAVER_NEWS_SEARCH_URL = "https://openapi.naver.com/v1/search/news.json"
# 검색어마다 최신순으로 받아 합친다. '날씨'만 쓰면 '경제 날씨' 같은 비유 기사가 섞여 예보·특보 쪽으로 좁혔다.
WEATHER_NEWS_QUERIES = ("날씨 예보", "미세먼지", "기상특보")
_TAG = re.compile(r"<[^>]+>")
# 본문에 '미세먼지'가 한 번만 나와도 검색에 걸려서, 제목에 날씨 낱말이 있는 기사만 남긴다.
# '비'·'눈'은 한 글자라 '비서'·'눈길'에도 걸려서, 앞에 한글이 없고 뒤가 띄어쓰기·문장부호·조사일 때만 센다.
_WEATHER_WORDS = re.compile(
    r"날씨|기온|기상|예보|특보|주의보|경보|강수|강우|호우|폭우|소나기|장마|우박|폭설|대설|적설|한파|폭염|무더위|추위|더위|영하|"
    r"태풍|강풍|돌풍|황사|미세먼지|초미세먼지|대기질|오존|안개|서리|건조|체감온도|일교차|"
    r"(?<![가-힣])(?:비|눈)(?=$|[\s,.…·'\"‘’“”!?]|가|는|이|와|과|도|로|에|소식|구름)"
)

# 날씨 낱말이 있어도 오늘 날씨와 상관없는 정책·행정·업계 기사('미세먼지 저감 대책', '한파 특수 매출')는 뺀다.
_OFF_TOPIC_WORDS = re.compile(
    r"대책|정책|예산|사업|추진|협약|MOU|조례|의회|의원|공모|선정|관리제|간담회|캠페인|개최|시상|"
    r"출시|매출|주가|관련주|업계|기업|특수|마케팅|할인|판매|수혜|신제품"
)


# 기사 대표 사진: 네이버 검색 결과에는 사진이 없어서 기사 페이지의 og:image를 읽는다.
_OG_IMAGE = re.compile(r"""<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]*>""", re.I)
_CONTENT = re.compile(r"""content=["']([^"']+)["']""", re.I)
_IMAGE_PAGE_MAX_BYTES = 300_000


def _article_image(url, timeout=3):
    """기사 페이지 앞부분에서 대표 사진 주소를 찾는다. 못 찾거나 실패하면 빈 문자열."""
    host = urlparse(url).hostname or ""
    # 검색 결과 링크만 열지만, 내부 주소(localhost·IP)는 열지 않는다.
    if not url.startswith(("http://", "https://")) or not host or host == "localhost" or host.replace(".", "").isdigit():
        return ""
    try:
        with requests.get(url, timeout=timeout, stream=True, headers={"User-Agent": "Mozilla/5.0 (WeatherToDo news preview)"}) as response:
            if response.status_code >= 400:
                return ""
            body = b""
            for chunk in response.iter_content(16_384):
                body += chunk
                if len(body) >= _IMAGE_PAGE_MAX_BYTES or b"</head>" in body.lower():
                    break
        text = body.decode(response.encoding or "utf-8", errors="ignore")
    except Exception:
        return ""
    tag = _OG_IMAGE.search(text)
    content = _CONTENT.search(tag.group(0)) if tag else None
    image = urljoin(url, html.unescape(content.group(1)).strip()) if content else ""
    # 앱(안드로이드)은 http 사진을 막아서 https만 넘긴다.
    # 기사 사진이 없을 때 언론사가 넣어 둔 로고·기본 그림은 사진 없음으로 본다.
    if not image.startswith("https://") or re.search(r"logo|ogtag|default|noimage|no_image", image, re.I):
        return ""
    return image


# 조회수는 네이버 검색 API가 주지 않아서, 전국 단위 방송·통신·일간지를 믿을 만한 기사로 보고 앞에 둔다.
MAJOR_OUTLETS = {
    "yna.co.kr": "연합뉴스", "yonhapnewstv.co.kr": "연합뉴스TV", "kbs.co.kr": "KBS", "imbc.com": "MBC", "sbs.co.kr": "SBS",
    "ytn.co.kr": "YTN", "jtbc.co.kr": "JTBC", "mbn.co.kr": "MBN", "tvchosun.com": "TV조선", "ichannela.com": "채널A",
    "newsis.com": "뉴시스", "news1.kr": "뉴스1", "chosun.com": "조선일보", "joongang.co.kr": "중앙일보", "donga.com": "동아일보",
    "hani.co.kr": "한겨레", "khan.co.kr": "경향신문", "hankookilbo.com": "한국일보", "seoul.co.kr": "서울신문", "kmib.co.kr": "국민일보",
    "segye.com": "세계일보", "munhwa.com": "문화일보", "nocutnews.co.kr": "노컷뉴스", "mk.co.kr": "매일경제", "hankyung.com": "한국경제",
    # 시·도마다 대표 지역 신문·방송. 내 지역 기사 안에서 큰 언론사와 같이 앞에 둔다.
    "busan.com": "부산일보", "kookje.co.kr": "국제신문", "knn.co.kr": "KNN",
    "imaeil.com": "매일신문", "yeongnam.com": "영남일보", "idaegu.com": "대구일보", "tbc.co.kr": "TBC", "kyongbuk.co.kr": "경북일보",
    "kyeongin.com": "경인일보", "incheonilbo.com": "인천일보", "kyeonggi.com": "경기일보", "obs.co.kr": "OBS",
    "kwnews.co.kr": "강원일보", "kado.net": "강원도민일보", "g1tv.co.kr": "G1",
    "daejonilbo.com": "대전일보", "joongdo.co.kr": "중도일보", "cctoday.co.kr": "충청투데이", "tjb.co.kr": "TJB",
    "inews365.com": "충북일보", "jbnews.com": "중부매일", "cjb.co.kr": "CJB",
    "kwangju.co.kr": "광주일보", "mdilbo.com": "무등일보", "jnilbo.com": "전남일보", "ikbc.co.kr": "KBC",
    "jjan.kr": "전북일보", "domin.co.kr": "전북도민일보", "jtv.co.kr": "JTV",
    "knnews.co.kr": "경남신문", "idomin.com": "경남도민일보",
    "ksilbo.co.kr": "경상일보", "iusm.co.kr": "울산매일", "ubc.co.kr": "UBC",
    "jejunews.com": "제주일보", "ihalla.com": "한라일보", "jibs.co.kr": "JIBS",
    # 지역 MBC
    "busanmbc.co.kr": "부산MBC", "dgmbc.com": "대구MBC", "kjmbc.co.kr": "광주MBC", "tjmbc.co.kr": "대전MBC", "usmbc.co.kr": "울산MBC",
    "mbcgn.kr": "MBC경남", "jmbc.co.kr": "전주MBC", "cjmbc.co.kr": "충북MBC", "chmbc.co.kr": "춘천MBC", "wjmbc.co.kr": "원주MBC",
    "pohangmbc.com": "포항MBC", "andongmbc.co.kr": "안동MBC", "ysmbc.co.kr": "여수MBC", "mokpombc.co.kr": "목포MBC", "jejumbc.com": "제주MBC",
}
# 지역 언론은 제목에 지역 이름을 잘 안 써서('내일 오전까지 비'), 그 시·도 사용자에게는 언론사만 보고 내 지역 기사로 친다.
REGIONAL_OUTLET_AREAS = {
    "부산일보": ("부산",), "국제신문": ("부산",), "KNN": ("부산", "경남"),
    "매일신문": ("대구", "경북"), "영남일보": ("대구", "경북"), "대구일보": ("대구", "경북"), "TBC": ("대구", "경북"), "경북일보": ("경북",),
    "경인일보": ("경기", "인천"), "인천일보": ("인천", "경기"), "경기일보": ("경기", "인천"), "OBS": ("경기", "인천"),
    "강원일보": ("강원",), "강원도민일보": ("강원",), "G1": ("강원",),
    "대전일보": ("대전", "세종", "충남"), "중도일보": ("대전", "세종", "충남"), "충청투데이": ("대전", "세종", "충남", "충북"), "TJB": ("대전", "세종", "충남"),
    "충북일보": ("충북",), "중부매일": ("충북",), "CJB": ("충북",),
    "광주일보": ("광주", "전남"), "무등일보": ("광주", "전남"), "전남일보": ("광주", "전남"), "KBC": ("광주", "전남"),
    "전북일보": ("전북",), "전북도민일보": ("전북",), "JTV": ("전북",),
    "경남신문": ("경남",), "경남도민일보": ("경남",),
    "경상일보": ("울산",), "울산매일": ("울산",), "UBC": ("울산",),
    "제주일보": ("제주",), "한라일보": ("제주",), "JIBS": ("제주",),
    "부산MBC": ("부산",), "대구MBC": ("대구", "경북"), "광주MBC": ("광주", "전남"), "대전MBC": ("대전", "세종", "충남"), "울산MBC": ("울산",),
    "MBC경남": ("경남",), "전주MBC": ("전북",), "충북MBC": ("충북",), "춘천MBC": ("강원",), "원주MBC": ("강원",),
    "포항MBC": ("경북",), "안동MBC": ("경북",), "여수MBC": ("전남",), "목포MBC": ("전남",), "제주MBC": ("제주",),
}
# 예보 기사는 시·도 대신 넓은 지역으로 말할 때가 많아서('남부·제주엔 비') 이 말도 내 지역으로 친다.
# 동해안은 기상청이 주로 강원·경북·울산 쪽을 말할 때 써서 부산엔 넣지 않았다.
WIDE_AREA_WORDS = {
    "서울": ("수도권", "중부"), "인천": ("수도권", "중부", "서해안"), "경기": ("수도권", "중부"),
    "강원": ("영동", "영서", "동해안", "중부"),
    "대전": ("충청", "중부"), "세종": ("충청", "중부"), "충북": ("충청", "중부"), "충남": ("충청", "중부", "서해안"),
    "부산": ("남부", "영남", "남해안"), "울산": ("남부", "영남", "동해안"), "경남": ("남부", "영남", "남해안"),
    "대구": ("남부", "영남"), "경북": ("남부", "영남", "동해안"),
    "광주": ("남부", "호남"), "전남": ("남부", "호남", "남해안", "서해안"), "전북": ("남부", "호남", "서해안"),
    "제주": (),
}
# 생활에 바로 닿는 특보·재해 기사는 조금 더 앞에 둔다.
_URGENT_WORDS = re.compile(r"특보|경보|주의보|태풍|폭설|대설|한파|폭염|호우|강풍")


def _outlet_name(host):
    return next((name for domain, name in MAJOR_OUTLETS.items() if host == domain or host.endswith("." + domain)), "")


def _area_rank(item, area):
    """내 지역(시·도) 기사 2, 지역 언급 없는 기사 1, 다른 지역만 다룬 기사 0."""
    if not area:
        return 1
    names = SIDO_ALIASES.get(area, (area,)) + WIDE_AREA_WORDS.get(area, ())
    if area in REGIONAL_OUTLET_AREAS.get(item["outlet"], ()) or any(name in item["title"] for name in names):
        return 2
    return 0 if any(other in item["title"] for other in SIDO_ALIASES if other != area) else 1


def _sort_key(item, now, area=""):
    # 순서: 내 지역 → 그 안에서 큰 언론사 먼저 → 사진·최신·특보 점수 → 발행 시각.
    return (_area_rank(item, area), bool(item["outlet"]), _news_score(item, now), item["publishedAt"])


def _news_score(item, now):
    score = 3 if item["outlet"] else 0
    score += 1 if "news.naver.com" in item["link"] else 0  # 네이버와 제휴한 언론사 기사
    score += 2 if item.get("imageUrl") else 0
    score += 1 if _URGENT_WORDS.search(item["title"]) else 0
    try:
        hours = (now - datetime.fromisoformat(item["publishedAt"])).total_seconds() / 3600
    except (TypeError, ValueError):
        hours = 99
    return score + (2 if hours <= 3 else 1 if hours <= 12 else 0)


class NewsUnavailable(RuntimeError):
    pass


def _clean(value):
    return html.unescape(_TAG.sub("", str(value or ""))).strip()


def _iso(pub_date):
    try:
        return parsedate_to_datetime(pub_date).isoformat()
    except (TypeError, ValueError):
        return ""


def _news_item(item):
    if not isinstance(item, dict):
        return None
    title = _clean(item.get("title"))
    link = str(item.get("link") or item.get("originallink") or "")
    if not title or not link.startswith("http") or not _WEATHER_WORDS.search(title) or _OFF_TOPIC_WORDS.search(title):
        return None
    original = str(item.get("originallink") or link)
    host = urlparse(original).netloc.removeprefix("www.")
    outlet = _outlet_name(host)
    return {
        "title": title,
        "description": _clean(item.get("description")),
        "link": link,
        "outlet": outlet,
        "source": outlet or host,
        "publishedAt": _iso(item.get("pubDate")),
    }


def search_weather_news(limit=4, timeout=REQUEST_TIMEOUT, area=""):
    """날씨·미세먼지 뉴스 중 믿을 만하고 사진 있고 최근인 기사 limit개를 돌려준다. area(시·도 짧은 이름, 예: '부산')를 주면 그 지역 기사를 먼저.
    키가 없으면 NewsUnavailable, 검색어가 모두 실패해도 NewsUnavailable."""
    if not (NAVER_SEARCH_CLIENT_ID and NAVER_SEARCH_CLIENT_SECRET):
        logger.warning("Naver search credentials are not configured for news.")
        raise NewsUnavailable()
    headers = {"X-Naver-Client-Id": NAVER_SEARCH_CLIENT_ID, "X-Naver-Client-Secret": NAVER_SEARCH_CLIENT_SECRET}
    # 걸러 내면 줄어들어서 검색어마다 30개씩 넉넉히 받는다(15분에 3번 호출이라 한도와 무관).
    items, seen_titles, failures = [], set(), 0
    queries = WEATHER_NEWS_QUERIES + ((f"{area} 날씨",) if area else ())
    for query in queries:
        try:
            response = public_api_get(NAVER_NEWS_SEARCH_URL, params={"query": query, "display": 30, "sort": "date"}, headers=headers, timeout=timeout)
            data = response.json() if response.status_code < 400 else None
        except Exception:
            logger.exception("Naver news search request failed")
            data = None
        raw_items = data.get("items") if isinstance(data, dict) else None
        if not isinstance(raw_items, list):
            failures += 1
            continue
        for raw in raw_items:
            item = _news_item(raw)
            # 같은 기사를 여러 언론사·검색어가 함께 내서 제목으로 한 번만 남긴다.
            if item and item["title"] not in seen_titles:
                seen_titles.add(item["title"])
                items.append(item)
    if failures == len(queries):
        raise NewsUnavailable()
    now = datetime.now(timezone.utc)
    # 점수 높은 순으로 후보 10개만 사진을 읽고(15분에 한 번, 기사당 3초 상한), 사진 점수를 더해 limit개를 고른다.
    items.sort(key=lambda item: _sort_key(item, now, area), reverse=True)
    candidates = items[:max(limit, 10)]
    with ThreadPoolExecutor(max_workers=5) as pool:
        for item, image in zip(candidates, pool.map(lambda item: _article_image(item["link"]), candidates)):
            item["imageUrl"] = image
    candidates.sort(key=lambda item: _sort_key(item, now, area), reverse=True)
    return candidates[:limit]
