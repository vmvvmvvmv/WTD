from django.core.management.base import BaseCommand

from dust.event_weather_notifications import send_event_weather_change_notifications


class Command(BaseCommand):
    help = "Push when an upcoming event newly gets rain or snow in its forecast."

    def add_arguments(self, parser):
        parser.add_argument("--dry-run", action="store_true", help="Print targets without sending push notifications.")
        parser.add_argument("--force", action="store_true", help="Ignore send hours and duplicate notification logs.")

    def handle(self, *args, **options):
        result = send_event_weather_change_notifications(dry_run=options["dry_run"], force=options["force"], write=lambda message: self.stdout.write(message))
        self.stdout.write(self.style.SUCCESS(f"sent: {result.sent}, failed: {result.failed}, skipped: {result.skipped}"))
