from datetime import timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from dust.models import (
    DustChatLog,
    DustNotificationLog,
    HourlyDustPrediction,
    LlmDailyUsage,
    NotificationDevice,
    RealtimeDustMeasurement,
    WeatherHourlyMeasurement,
    WeatherMidTermForecast,
)

# 개인정보 처리방침(/privacy/)에 적은 보유 기간. 바꾸면 처리방침 문구도 같이 바꾼다.
RETENTION_DAYS = 30
# 측정값·날씨·예측 기록(개인정보 아님). 앱 화면과 AI 예측은 최근 30일, 학습 데이터 만들기는 60일 전까지 쓰고,
# 계절 차이까지 다시 학습할 수 있게 1년치를 남긴다. 줄이면 학습 데이터 기간(build_hourly_dust_training_dataset)보다 짧아지지 않게.
MEASUREMENT_RETENTION_DAYS = 365


class Command(BaseCommand):
    help = "보유 기간이 지난 기록을 지운다: AI 사용 횟수, 알림을 끈 기기, 알림 발송 기록, 챗봇 기록(30일), 측정값·날씨·예측 기록(1년)."

    def handle(self, *args, **options):
        now = timezone.now()
        cutoff = now - timedelta(days=RETENTION_DAYS)
        measurement_cutoff = now - timedelta(days=MEASUREMENT_RETENTION_DAYS)
        deleted = {
            "llm_daily_usage": LlmDailyUsage.objects.filter(day__lt=cutoff.date()).delete()[0],
            # 알림을 끄거나 앱을 지워 푸시가 실패하면 enabled=False가 된다. 그 뒤 30일이 지나면 기기 정보(와 그 기기의 발송 기록)를 지운다.
            "notification_device": NotificationDevice.objects.filter(enabled=False, updated_at__lt=cutoff).delete()[0],
            "dust_notification_log": DustNotificationLog.objects.filter(created_at__lt=cutoff).delete()[0],
            "dust_chat_log": DustChatLog.objects.filter(created_at__lt=cutoff).delete()[0],
            "realtime_dust": RealtimeDustMeasurement.objects.filter(measured_at__lt=measurement_cutoff).delete()[0],
            "weather_hourly": WeatherHourlyMeasurement.objects.filter(measured_at__lt=measurement_cutoff).delete()[0],
            "hourly_prediction": HourlyDustPrediction.objects.filter(target_at__lt=measurement_cutoff).delete()[0],
            "weather_mid_term": WeatherMidTermForecast.objects.filter(forecast_date__lt=measurement_cutoff.date()).delete()[0],
        }
        self.stdout.write(" ".join(f"{name}={count}" for name, count in deleted.items()))
