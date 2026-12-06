from django.utils import timezone

from .aggregation import rain_condition
from .context_builder import OutfitContextError, OutfitRequest, build_outfit_request
from .data_provider import load_schedule_snapshot
from .occasion import classify_occasion
from .rule_engine import build_rule_result, rain_window_label
from .service import CACHE_TTL, OutfitDataUnavailable, _base_response


MAX_DAILY_SCHEDULES = 12
CONDITION_PRIORITY = {"snow": 5, "rain": 4, "strong_wind": 3, "showers": 2, "normal": 1}


def _requests(payload: dict) -> list[OutfitRequest]:
    schedules = payload.get("schedules")
    if not isinstance(schedules, list) or not schedules:
        raise OutfitContextError("schedules에는 하나 이상의 일정이 필요해요.")
    if len(schedules) > MAX_DAILY_SCHEDULES:
        raise OutfitContextError(f"하루 일정은 최대 {MAX_DAILY_SCHEDULES}개까지 추천할 수 있어요.")
    shared = {"sensitivity": payload.get("sensitivity"), "comfort_offset": payload.get("comfort_offset")}
    result = []
    for schedule in schedules:
        if not isinstance(schedule, dict):
            raise OutfitContextError("일정 형식이 올바르지 않아요.")
        result.append(build_outfit_request({**schedule, **shared}))
    return result


def _values(snapshots: list[dict], key: str) -> list[float]:
    return [float(snapshot[key]) for snapshot in snapshots if snapshot.get(key) is not None]


def merge_daily_snapshots(snapshots: list[dict]) -> dict:
    feels_min = _values(snapshots, "feels_min")
    feels_max = _values(snapshots, "feels_max")
    feels_avg = _values(snapshots, "feels_avg")
    first_rain = min((snapshot for snapshot in snapshots if snapshot.get("rain_start")), key=lambda snapshot: snapshot["rain_start"], default={})
    result = {
        "feels_min": min(feels_min) if feels_min else None,
        "feels_max": max(feels_max) if feels_max else None,
        # 하루 종일 유지할 기본 복장은 가장 추운 일정에도 대응해야 한다.
        # 높은 기온 구간은 temp_range에 따른 레이어링 안내로 보완한다.
        "feels_avg": min(feels_avg) if feels_avg else None,
        "rain_prob_max": max(_values(snapshots, "rain_prob_max"), default=None),
        "rain_mm_max": max(_values(snapshots, "rain_mm_max"), default=None),
        "wind_max": max(_values(snapshots, "wind_max"), default=None),
        "pm10_max": max(_values(snapshots, "pm10_max"), default=None),
        "pm25_max": max(_values(snapshots, "pm25_max"), default=None),
        "has_snow": any(snapshot.get("has_snow") for snapshot in snapshots),
        "has_rain": any(snapshot.get("has_rain") for snapshot in snapshots),
        "has_mixed_precipitation": any(snapshot.get("has_mixed_precipitation") for snapshot in snapshots),
        "rain_hours": sum(int(snapshot.get("rain_hours") or 0) for snapshot in snapshots),
        "total_hours": sum(int(snapshot.get("total_hours") or 0) for snapshot in snapshots),
        # 가장 먼저 비가 오는 일정의 비 시간대를 그대로 쓴다(여러 일정의 처음~끝을 이어 붙이면 비 없는 시간까지 덮는다).
        "rain_start": first_rain.get("rain_start"),
        "rain_end": first_rain.get("rain_end"),
        "data_gaps": list(dict.fromkeys(gap for snapshot in snapshots for gap in snapshot.get("data_gaps", []))),
    }
    result["temp_range"] = round(result["feels_max"] - result["feels_min"], 1) if result["feels_min"] is not None and result["feels_max"] is not None else None
    condition = max((snapshot.get("weather_condition", "normal") for snapshot in snapshots), key=lambda value: CONDITION_PRIORITY.get(value, 0), default="normal")
    # 하루 기본 복장은 짧은 일정 하나의 비 때문에 바꾸지 않는다. 일정 전체에서 비가 차지하는 비율로 다시 판단한다.
    if result["total_hours"]:
        rain_kind = rain_condition(result["rain_hours"], result["total_hours"], result["rain_mm_max"], None)
    else:  # 비 시간 정보가 없는 스냅숏은 예전 기준(비가 있거나 강수확률 60% 이상이면 rain)을 따른다.
        rain_kind = "rain" if result["has_rain"] or (result["rain_prob_max"] is not None and result["rain_prob_max"] >= 60) else None
    if result["has_snow"]:
        condition = "snow"
    elif rain_kind == "rain":
        condition = "rain"
    elif result["wind_max"] is not None and result["wind_max"] >= 9:
        condition = "strong_wind"
    elif rain_kind == "showers" or condition == "rain":
        condition = "showers"
    result["weather_condition"] = condition
    return {key: round(value, 1) if isinstance(value, float) else value for key, value in result.items()}


def _severity(rule_result: dict) -> int:
    condition = rule_result["weather_condition"]
    feels_min = rule_result["weather_snapshot"].get("feels_min")
    if condition == "snow" or (feels_min is not None and feels_min <= 4):
        return 4
    if condition == "rain":
        return 3
    if condition == "showers":
        return 2
    if condition == "strong_wind":
        return 2
    if rule_result["must_have"]:
        return 1
    return 0


def _schedule_tip(request: OutfitRequest, rule_result: dict) -> dict | None:
    condition = rule_result["weather_condition"]
    items = [item["label"] for item in rule_result["must_have"]]
    feels_min = rule_result["weather_snapshot"].get("feels_min")
    is_cold = feels_min is not None and feels_min <= 4
    if condition == "snow":
        message = "눈길이 미끄러울 수 있어요. 따뜻하게 입고 천천히 다니면 좋아요."
    elif is_cold and condition == "rain":
        message = "춥고 비도 올 수 있어요. 따뜻한 방수 겉옷이 좋겠어요."
    elif is_cold:
        message = "나갈 때 생각보다 추울 수 있어요. 보온용품을 챙기면 좋아요."
    elif condition == "rain":
        message = "비 예보가 있어요. 우산과 방수 겉옷을 챙기면 좋아요."
    elif condition == "showers":
        window = rain_window_label(rule_result["weather_snapshot"])
        message = f"{window}에 비 예보가 있어요. 우산을 챙기면 좋아요." if window else "잠깐 비 예보가 있어요. 우산을 챙기면 좋아요."
    elif condition == "strong_wind":
        message = "바람이 강해요. 바람막이가 있으면 좋겠어요."
    elif rule_result["occasion"] in {"running", "sport"}:
        message = "운동할 때는 가볍게, 전후에는 겉옷을 챙기면 좋아요."
        if rule_result["outfit"]["outer"]:
            items.append(rule_result["outfit"]["outer"][0])
    elif items:
        message = "나가기 전에 챙길 물건을 확인해 보세요."
    else:
        return None
    return {
        "schedule_id": request.schedule_id,
        "time": request.start.strftime("%H:%M"),
        "title": request.title,
        "message": message,
        "items": list(dict.fromkeys(items)),
        "weather_condition": condition,
        "severity": _severity(rule_result),
    }


def recommend_daily_outfit(payload: dict) -> dict:
    requests = _requests(payload)
    entries = []
    for request in requests:
        snapshot = load_schedule_snapshot(request)
        if snapshot.get("feels_avg") is None and request.activity_type != "indoor":
            continue
        occasion = classify_occasion(request.title)
        result = build_rule_result(snapshot, activity_type=request.activity_type, sensitivity=request.sensitivity, occasion=occasion, comfort_offset=request.comfort_offset)
        entries.append((request, snapshot, result))
    if not entries:
        raise OutfitDataUnavailable("날씨 데이터가 부족해 옷차림을 추천하기 어려워요.")

    merged = merge_daily_snapshots([snapshot for _request, snapshot, _result in entries])
    has_outdoor = any(request.activity_type != "indoor" for request, _snapshot, _result in entries)
    occasions = {result["occasion"] for _request, _snapshot, result in entries}
    base_occasion = "sport" if occasions and occasions.issubset({"running", "sport"}) else "casual"
    rule_result = build_rule_result(merged, activity_type="outdoor" if has_outdoor else "indoor", sensitivity=requests[0].sensitivity, occasion=base_occasion, comfort_offset=requests[0].comfort_offset)
    schedule_tips = [tip for request, _snapshot, result in entries if (tip := _schedule_tip(request, result)) is not None]
    schedule_tips.sort(key=lambda tip: (-tip["severity"], tip["time"]))
    generated_at = timezone.now()
    return {
        **_base_response(rule_result, generated_at, generated_at + CACHE_TTL),
        "schedule_tips": schedule_tips,
        "total_schedules": len(entries),
    }
