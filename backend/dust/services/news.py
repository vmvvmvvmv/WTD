"""네이버 뉴스 검색으로 날씨·미세먼지 뉴스를 모아 화면용으로 다듬는다."""
import html
import logging
import re
from email.utils import parsedate_to_datetime
from urllib.parse import urlparse

from dust.config import NAVER_SEARCH_CLIENT_ID, NAVER_SEARCH_CLIENT_SECRET
from dust.external_api import public_api_get

logger = logging.getLogger(__name__)

NAVER_NEWS_SEARCH_URL = "https://openapi.naver.com/v1/search/news.json"
# 검색어마다 최신순으로 받아 합친다. '날씨'만 쓰면 '경제 날씨' 같은 비유 기사가 섞여 예보·특보 쪽으로 좁혔다.
WEATHER_NEWS_QUERIES = ("날씨 예보", "미세먼지", "기상특보")
_TAG = re.compile(r"<[^>]+>")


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
    if not title or not link.startswith("http"):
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
    items, seen_titles, failures = [], set(), 0
    for query in WEATHER_NEWS_QUERIES:
        try:
            response = public_api_get(NAVER_NEWS_SEARCH_URL, params={"query": query, "display": limit, "sort": "date"}, headers=headers, timeout=timeout)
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
    return items[:limit]
