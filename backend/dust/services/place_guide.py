"""홈 추천 가이드와 일정 추천의 장소 목록(관광공사).

전국의 사진 있는 장소를 방문 순위 자료와 짝지어 한 달에 한 번 GuidePlace에 담아 둔다(collect_guide_places).
나오는 기준: 사진이 있고, 놀러 가는 분류(THEMES)이고, 시·군·구 중심 관광지 100위 안. 카페와 식당은 순위가 없어 연관 관광지로 나온 곳.
식당(FOOD_THEMES)은 일정 추천의 맛집에만 나오고 홈 목록(places_near)에는 안 나온다.
순위는 티맵 이동 기록이라 실제로 찾아간 곳이다. 모자라도 기준을 낮추지 않는다.
"""
import logging
import math
import re
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

from django.core.cache import cache
from django.db import transaction
from django.utils import timezone

from dust.current_dust_service import canonical_sido_name
from dust.external_api import public_api_get
from dust.models import GuidePlace
from dust.services.common import _to_float
from dust.services.festivals import _service_key
from dust.services.places import _tour_info

logger = logging.getLogger(__name__)

API = "https://apis.data.go.kr/B551011/"
RADIUS_KM = 20
REFRESH_DAYS = 25
# 관광지·문화시설·레포츠·쇼핑·음식점
CONTENT_TYPES = (12, 14, 28, 38, 39)
CAFE = "카페"
# 관광공사 분류(lclsSystm3) 앞부분 → 칩 이름. 여기 없는 분류(도서관·기념비·체육관·백화점·주점 등)는 안 나온다.
THEMES = (
    ("바닷가", ("NA0208", "NA0209")),
    ("항구·시장", ("NA0207", "SH0601", "SH0602")),
    ("호수·계곡", ("NA0103", "NA0104", "NA0201", "NA0202", "NA0203", "NA0204")),
    ("숲·공원", ("NA0102", "NA0304", "NA0405", "NA0406", "NA0407", "VE0301", "VE0302", "VE0304", "VE0305")),
    ("산", ("NA0101", "NA0401", "NA0402", "NA0403")),
    ("전통·역사", ("HS01", "HS0301", "HS0302", "HS04")),
    ("전망 명소", ("VE0102", "VE0103", "VE0108")),
    ("전시·박물관", ("VE0701", "VE0702", "VE0703", "VE0705", "VE0706")),
    ("거리·마을", ("VE0401", "VE0402", "VE0403", "EX0301")),
    ("놀거리", ("VE0201", "VE0202", "VE0203", "VE0204", "VE0205", "EX0302", "EX0303", "EX0501", "EX0701", "EX0702", "LS0103", "LS0109", "LS0110")),
    ("자연 명소", ("NA0205", "NA0206", "NA0301", "NA0303", "NA0305", "NA0404", "NA0501")),
    (CAFE, ("FD05",)),
)
FOOD_THEMES = (
    ("한식", ("FD01",)),
    ("중식", ("FD0201",)),
    ("일식", ("FD0202",)),
    ("양식", ("FD0203",)),
    ("세계 음식", ("FD0204", "FD0205")),
    ("분식·간식", ("FD03",)),
)
FOOD_NAMES = {title for title, _ in FOOD_THEMES}
_INDOOR = ("VE07", "VE0204", "EX0501", "LS0103", "LS0109", "FD")
_CLOSED = re.compile(r"폐쇄|폐업|휴업|휴관|공사\s?중|예정")
_CHAIN = re.compile(r"스타벅스|이디야|투썸|메가\s?MGC|메가커피|컴포즈|빽다방|할리스|탐앤탐스|엔제리너스|파스쿠찌|폴바셋|커피빈|더벤티|배스킨|던킨|공차|맥도날드|버거킹|롯데리아|맘스터치|써브웨이|파리바게뜨|뚜레쥬르|본죽|김밥천국|도미노|피자헛")
# 역·터미널·백화점은 옆의 다른 곳(부산역 풍물거리, 백화점 안 매장)과 헷갈려서 이름이 똑같을 때만 짝짓는다
_PLAIN_SPOT = re.compile(r"(역|터미널|정류장|정류소|백화점|아울렛|몰|마트|CC|cc)(/|$)")
_SIDO = "서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주"


class GuideCollectError(RuntimeError):
    pass


def theme_of(code):
    return next((title for title, prefixes in THEMES + FOOD_THEMES if str(code).startswith(prefixes)), "")


def name_keys(name, district=""):
    """같은 곳을 다르게 적은 이름들을 견줄 값. '부산 송도해수욕장'과 '송도해변', '마이산'과 '마이산도립공원'은 하나가 겹친다."""
    text = re.sub(r"\[[^\]]*\]|\([^)]*\)", "", str(name or "")).split("/")[0]
    text = re.sub(r"[\s·&\-.,]", "", text).lower()
    areas = [_SIDO] + [re.escape(short) for short in (re.sub(r"[시군구]$", "", word) for word in district.split()) if len(short) > 1]
    keys = {text}
    for area in areas:
        keys |= {re.sub(rf"^(?:{area})(?=.{{2}})", "", key) for key in keys}
    keys = {re.sub(r"(해수욕장|해변|해안)$", "해변", key) for key in keys}
    return keys | {short for short in (re.sub(r"(국립공원|도립공원|군립공원|국민관광지|관광지|유원지)$", "", key) for key in keys) if len(short) > 1}


def _district(row):
    """시군구 번호 5자리. 세종은 시·도와 시군구 칸에 둘 다 36110이 와서 한 번만 쓴다."""
    sido, signgu = str(row.get("lDongRegnCd") or ""), str(row.get("lDongSignguCd") or "")
    return signgu if len(signgu) == 5 else f"{sido}{signgu}"


def _km(lat1, lng1, lat2, lng2):
    return math.hypot((lat1 - lat2) * 111, (lng1 - lng2) * 111 * math.cos(math.radians(lat1)))


def _get(path, **params):
    """(전체 수, 목록). 끊기거나 한꺼번에 몰려 거절되면 쉬었다 다시, 그래도 안 되면 GuideCollectError."""
    for attempt in range(4):
        if attempt:
            time.sleep(1.5 * attempt)
        try:
            response = public_api_get(API + path, params={"serviceKey": _service_key(), "MobileOS": "ETC", "MobileApp": "WeatherTodo", "_type": "json", "pageNo": 1, **params}, timeout=30)
            body = response.json()["response"]["body"]
            items = body["items"].get("item") if isinstance(body.get("items"), dict) else []
            return int(body["totalCount"]), items if isinstance(items, list) else [items]
        except Exception as error:  # 오류 문장에 인증키가 든 주소가 있을 수 있어 종류만 남긴다
            reason = type(error).__name__
    raise GuideCollectError(f"{path} failed: {reason}")


def fetch_photo_places(page_size=2000):
    """전국의 사진 있고 테마에 드는 장소."""
    rows = []
    for content_type in CONTENT_TYPES:
        page, total = 1, 1
        while (page - 1) * page_size < total:
            total, items = _get("KorService2/areaBasedList2", contentTypeId=content_type, numOfRows=page_size, pageNo=page, arrange="A")
            rows += [item for item in items if item.get("firstimage") and theme_of(item.get("lclsSystm3")) and not _CLOSED.search(item.get("title") or "")]
            page += 1
    return rows


def latest_month(today: date, district="11110"):
    """순위 자료가 올라온 가장 최근 달(보통 지난달)."""
    first = today.replace(day=1)
    for _ in range(4):
        first = (first - timedelta(days=1)).replace(day=1)
        month = first.strftime("%Y%m")
        if _get("LocgoHubTarService1/areaBasedList1", baseYm=month, areaCd=district[:2], signguCd=district, numOfRows=1)[0]:
            return month
    raise GuideCollectError("no visit rank data in the last 4 months")


def fetch_ranks(month, districts, workers=3):
    """{시군구: (중심 관광지, 연관 카페 이름들, 연관 식당 이름들)}. 못 받은 시군구는 빠진다."""
    def one(code):
        try:
            hubs = _get("LocgoHubTarService1/areaBasedList1", baseYm=month, areaCd=code[:2], signguCd=code, numOfRows=200)[1]
            related = _get("TarRlteTarService1/areaBasedList1", baseYm=month, areaCd=code[:2], signguCd=code, numOfRows=5000)[1]
        except GuideCollectError:
            logger.warning("Guide rank request failed for district %s", code)
            return code, None
        cafes, foods = [], []
        for item in related:
            if item.get("rlteCtgrySclsNm") == "카페/찻집":
                cafes.append((item["rlteTatsNm"], f"{item['rlteSignguCd']}"))
            elif item.get("rlteCtgryMclsNm") == "음식":
                foods.append((item["rlteTatsNm"], f"{item['rlteSignguCd']}"))
        return code, (hubs, cafes, foods)

    with ThreadPoolExecutor(workers) as pool:
        return {code: found for code, found in pool.map(one, districts) if found is not None}


def pick_places(items, ranks, kinds, district_names):
    """기준을 넘는 장소만 GuidePlace 값으로. 짝은 name_keys가 겹치고 2km 안(카페·식당은 같은 시군구의 같은 갈래)."""
    by_name, by_cell = defaultdict(list), defaultdict(list)
    for item in items:
        lat, lng = _to_float(item.get("mapy")), _to_float(item.get("mapx"))
        if not theme_of(item.get("lclsSystm3")) or lat is None or lng is None:
            continue
        code = _district(item)
        entry = (code, item, lat, lng)
        by_cell[round(lat, 2), round(lng, 2)].append(entry)
        for key in name_keys(item["title"], district_names.get(code, "")):
            by_name[key].append(entry)
    picked = {}

    def match_hub(name, code, lat, lng):
        keys = name_keys(name, district_names.get(code, ""))
        same = [entry for key in keys for entry in by_name.get(key, []) if _km(lat, lng, entry[2], entry[3]) <= 2]
        if not same and not _PLAIN_SPOT.search(name):
            # '궁남지' ↔ '서동공원과 궁남지': 500m 안에서 순위의 이름을 통째로 품은 곳
            whole = min(keys, key=len)
            cells = [(round(lat + dy / 100, 2), round(lng + dx / 100, 2)) for dy in (-1, 0, 1) for dx in (-1, 0, 1)]
            same = [entry for cell in cells for entry in by_cell.get(cell, [])
                    if len(whole) > 2 and whole in re.sub(r"\s", "", entry[1]["title"]).lower() and _km(lat, lng, entry[2], entry[3]) <= 0.5]
        same = [entry for entry in same if theme_of(entry[1]["lclsSystm3"]) not in FOOD_NAMES | {CAFE}]
        return min(same, key=lambda entry: (len(entry[1]["title"]), entry[1]["contentid"]), default=None)

    def add(entry, rank, visits):
        code, item, lat, lng = entry
        if item["contentid"] in picked:
            return
        kind_code = item["lclsSystm3"]
        picked[item["contentid"]] = {
            "content_id": item["contentid"], "content_type": str(item["contenttypeid"]), "district": code, "title": item["title"][:120],
            "address": (item.get("addr1") or "")[:200], "lat": lat, "lng": lng, "image": item["firstimage"][:300], "kind": kinds.get(kind_code, "")[:40],
            "theme": theme_of(kind_code), "indoor": kind_code.startswith(_INDOOR), "rank": rank, "visits": visits,
        }

    hubs = [(int(hub["hubRank"]), code, hub) for code, (found, _, _) in ranks.items() for hub in found]
    for rank, code, hub in sorted(hubs, key=lambda entry: entry[0]):
        name, lat, lng = hub["hubTatsNm"], _to_float(hub.get("mapY")), _to_float(hub.get("mapX"))
        if rank > 100 or _CLOSED.search(name) or lat is None or lng is None:
            continue
        found = match_hub(name, code, lat, lng)
        if found:
            add(found, rank, 0)
    for column, themes in ((1, {CAFE}), (2, FOOD_NAMES)):
        for (name, code), visits in Counter(place for found in ranks.values() for place in found[column]).most_common():
            if _CHAIN.search(name) or _CLOSED.search(name):
                continue
            found = next((entry for key in name_keys(name, district_names.get(code, "")) for entry in by_name.get(key, []) if entry[0] == code and theme_of(entry[1]["lclsSystm3"]) in themes), None)
            if found:
                add(found, None, visits)
    return list(picked.values())


def _codes():
    districts = {_district(row): row["lDongSignguNm"] for row in _get("KorService2/ldongCode2", lDongListYn="Y", numOfRows=1000)[1]}
    # '해변. 해수욕장', '산, 고개, 오름, 봉우리', '타워 / 전망대'처럼 길면 첫 낱말만
    kinds = {row["lclsSystm3Cd"]: re.split(r"[,./ㆍ]", row["lclsSystm3Nm"])[0].strip() for row in _get("KorService2/lclsSystmCode2", lclsSystmListYn="Y", numOfRows=1000)[1]}
    kinds.update({"HS030100": "사찰", "HS030200": "교회·성당", "VE010200": "전망대", "EX050100": "온천", "NA010100": "산", "NA030500": "자연 명소", "NA050100": "자연 명소", "EX070200": "체험", "HS011200": "유적지"})
    return districts, kinds


def collect(today: date):
    """전국 목록을 새로 받아 바꿔 넣는다. 받은 게 이상하게 적으면 바꾸지 않고 GuideCollectError."""
    districts, kinds = _codes()
    items = fetch_photo_places()
    ranks = fetch_ranks(latest_month(today), list(districts))
    failed = set(districts) - set(ranks)
    if len(failed) > len(districts) * 0.1:
        raise GuideCollectError(f"{len(failed)} of {len(districts)} districts failed")
    rows = pick_places(items, ranks, kinds, districts)
    before = GuidePlace.objects.count()
    if not rows or len(rows) < before * 0.7:
        raise GuideCollectError(f"only {len(rows)} places (stored {before})")
    now = timezone.now()
    ids = [row["content_id"] for row in rows]
    fields = [name for name in rows[0] if name != "content_id"]
    with transaction.atomic():
        known = set(GuidePlace.objects.values_list("content_id", flat=True))
        GuidePlace.objects.bulk_create([GuidePlace(**row, updated_at=now) for row in rows if row["content_id"] not in known], batch_size=500)
        stored = {place.content_id: place for place in GuidePlace.objects.filter(content_id__in=known.intersection(ids))}
        for row in rows:
            if row["content_id"] in stored:
                for field in fields:
                    setattr(stored[row["content_id"]], field, row[field])
                stored[row["content_id"]].updated_at = now
        GuidePlace.objects.bulk_update(stored.values(), [*fields, "updated_at"], batch_size=500)
        # 못 받은 시군구의 장소는 다음 달까지 그대로 둔다
        GuidePlace.objects.exclude(updated_at=now).exclude(district__in=failed).delete()
    return len(rows), len(failed)


def is_fresh():
    newest = GuidePlace.objects.order_by("-updated_at").values_list("updated_at", flat=True).first()
    return newest is not None and timezone.now() - newest < timedelta(days=REFRESH_DAYS)


def _by_theme(rows, per_theme):
    """앱에 줄 값으로. 테마마다 앞의 per_theme곳까지."""
    counts, found = Counter(), []
    for place in rows:
        counts[place.theme] += 1
        if counts[place.theme] <= per_theme:
            found.append({"id": place.content_id, "title": place.title, "address": place.address, "lat": place.lat, "lng": place.lng, "image": place.image,
                          "kind": place.kind, "theme": place.theme, "indoor": place.indoor, "rank": place.rank, "visits": place.visits})
    return found


def places_near(lat, lng, per_theme=40):
    """RADIUS_KM 안의 장소(식당 빼고). 테마마다 순위 높은 per_theme곳까지(서울처럼 많은 곳에서 답이 커지지 않게)."""
    lat_span, lng_span = RADIUS_KM / 111, RADIUS_KM / (111 * math.cos(math.radians(lat)))
    rows = [place for place in GuidePlace.objects.exclude(theme__in=FOOD_NAMES).filter(lat__range=(lat - lat_span, lat + lat_span), lng__range=(lng - lng_span, lng + lng_span))
            if _km(lat, lng, place.lat, place.lng) <= RADIUS_KM]
    rows.sort(key=lambda place: (place.rank or 0, -place.visits, place.content_id))
    return _by_theme(rows, per_theme)


def sido_of(address):
    """주소의 시·도. 광주·전남은 주소가 '전남광주통합특별시'로 같아 구로 끝나면 광주(앱 regionPlaceSearch와 같은 규칙)."""
    words = address.split()
    if words and words[0] == "전남광주통합특별시":
        return "광주" if len(words) > 1 and words[1].endswith("구") else "전남"
    return canonical_sido_name(words[0]) if words else ""


def places_in(area, group, per_theme=60):
    """시·도의 관광지(group='spot', 순위 순)나 맛집('food', 함께 간 횟수 순). 모아 둔 표에서만 읽는다."""
    def load():
        stored = GuidePlace.objects.filter(theme__in=FOOD_NAMES) if group == "food" else GuidePlace.objects.exclude(theme__in=FOOD_NAMES)
        rows = [place for place in stored if sido_of(place.address) == area]
        rows.sort(key=lambda place: (place.rank or 999, -place.visits, place.content_id))
        # 세종은 둘째 말이 길·동 이름이라 비운다
        return [{**place, "district_name": next(iter(re.findall(r"^\S+ (\S+[시군구])(?= |$)", place["address"])), "")} for place in _by_theme(rows, per_theme)]

    return cache.get_or_set(f"guide-list:{area}:{group}", load, 3600)


def place_info(content_id, may_fetch=lambda: True):
    """소개·운영 시간. 처음 볼 때 관광공사에서 받아 REFRESH_DAYS 동안 저장한 것을 쓴다. 목록에 없는 번호면 None.
    may_fetch는 저장된 게 없을 때만 부른다(한 사람이 몰아 불러 관광공사 한도를 다 쓰지 않게)."""
    place = GuidePlace.objects.filter(content_id=content_id).first()
    if place is None:
        return None
    if place.info_at and timezone.now() - place.info_at < timedelta(days=REFRESH_DAYS):
        return place.info
    if not may_fetch():
        return place.info
    info = _tour_info(_service_key(), {"contentid": place.content_id, "contenttypeid": place.content_type}, 5)
    if not info:
        return place.info
    GuidePlace.objects.filter(pk=place.pk).update(info=info, info_at=timezone.now())
    return info
