from django.core.management.base import BaseCommand

from dust.event_weather_notifications import send_weekly_event_weather_summary


class Command(BaseCommand):
    help = "Sunday evening push: how many of next week's events have rain or snow."

    def add_arguments(self, parser):
        parser.add_argument("--dry-run", action="store_true", help="Print targets without sending push notifications.")
        parser.add_argument("--force", action="store_true", help="Ignore send hours and duplicate notification logs.")

    def handle(self, *args, **options):
        result = send_weekly_event_weather_summary(dry_run=options["dry_run"], force=options["force"], write=lambda message: self.stdout.write(message))
        self.stdout.write(self.style.SUCCESS(f"sent: {result.sent}, failed: {result.failed}, skipped: {result.skipped}"))
