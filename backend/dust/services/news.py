"""네이버 뉴스 검색으로 날씨·미세먼지 뉴스를 모아 화면용으로 다듬는다."""
import html
import logging
import re
from concurrent.futures import ThreadPoolExecutor
from email.utils import parsedate_to_datetime
from urllib.parse import urljoin, urlparse

import requests

from dust.config import NAVER_SEARCH_CLIENT_ID, NAVER_SEARCH_CLIENT_SECRET
from dust.external_api import public_api_get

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
    if not title or not link.startswith("http") or not _WEATHER_WORDS.search(title):
        return None
    original = str(item.get("originallink") or link)
    return {
        "title": title,
        "description": _clean(item.get("description")),
        "link": link,
        "source": urlparse(original).netloc.removeprefix("www."),
        "publishedAt": _iso(item.get("pubDate")),
    }


def search_weather_news(limit=10, timeout=6):
    """날씨·미세먼지 뉴스를 최신순으로 limit개 돌려준다. 키가 없으면 NewsUnavailable, 검색어가 모두 실패해도 NewsUnavailable."""
    if not (NAVER_SEARCH_CLIENT_ID and NAVER_SEARCH_CLIENT_SECRET):
        logger.warning("Naver search credentials are not configured for news.")
        raise NewsUnavailable()
    headers = {"X-Naver-Client-Id": NAVER_SEARCH_CLIENT_ID, "X-Naver-Client-Secret": NAVER_SEARCH_CLIENT_SECRET}
    # 걸러 내면 줄어들어서 검색어마다 30개씩 넉넉히 받는다(15분에 3번 호출이라 한도와 무관).
    items, seen_titles, failures = [], set(), 0
    for query in WEATHER_NEWS_QUERIES:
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
    if failures == len(WEATHER_NEWS_QUERIES):
        raise NewsUnavailable()
    items.sort(key=lambda item: item["publishedAt"], reverse=True)
    items = items[:limit]
    # 사진은 고른 기사만 동시에 읽는다(15분에 한 번, 기사당 3초 상한).
    with ThreadPoolExecutor(max_workers=5) as pool:
        for item, image in zip(items, pool.map(lambda item: _article_image(item["link"]), items)):
            item["imageUrl"] = image
    return items
