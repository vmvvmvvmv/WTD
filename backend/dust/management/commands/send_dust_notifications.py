from time import sleep

from django.core.management.base import BaseCommand, CommandError

from dust.weather_morning_notifications import parse_target_date, send_weather_morning_notifications

# 하루 한 번 도는 알림이라 Expo가 잠깐 멈춰도 그날 알림을 잃지 않게 다시 보낸다. 이미 받은 기기는 보낸 기록이 있어 건너뛴다.
# 수집과 같은 잠금을 쥔 채 기다리므로, 07:25 수집 전에 끝나게 짧게 둔다.
RETRY_WAITS = (300, 300)


class Command(BaseCommand):
    help = "Send server-side morning weather push notifications."

    def add_arguments(self, parser):
        parser.add_argument("--date", help="Target date in YYYY-MM-DD. Defaults to today.")
        parser.add_argument("--dry-run", action="store_true", help="Print targets without sending push notifications.")
        parser.add_argument("--force", action="store_true", help="Ignore duplicate notification logs.")

    def handle(self, *args, **options):
        target_date = parse_target_date(options.get("date"))
        def send():
            return send_weather_morning_notifications(
                target_date=target_date,
                dry_run=options["dry_run"],
                force=options["force"],
                write=lambda message: self.stdout.write(message),
            )

        result = send()
        sent = result.sent
        # --force는 보낸 기록을 무시해서, 다시 돌리면 이미 받은 사람에게 또 간다.
        for wait in () if options["dry_run"] or options["force"] else RETRY_WAITS:
            if not result.failed:
                break
            sleep(wait)
            result = send()
            sent += result.sent
        self.stdout.write(
            self.style.SUCCESS(
                f"Weather morning notifications sent: {sent}, failed: {result.failed}, skipped: {result.skipped}"
            )
        )
        if result.failed:
            raise CommandError(f"Weather morning notifications failed: {result.failed}")
