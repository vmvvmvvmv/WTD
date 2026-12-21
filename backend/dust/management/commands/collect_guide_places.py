from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from dust.services.place_guide import GuideCollectError, collect, is_fresh


class Command(BaseCommand):
    help = "Collect places for the home place guide (KTO photos + visit ranks). Does nothing while the stored list is under 25 days old."

    def add_arguments(self, parser):
        parser.add_argument("--force", action="store_true", help="Collect even when the stored list is fresh.")

    def handle(self, *args, **options):
        if is_fresh() and not options["force"]:
            self.stdout.write("guide places are fresh")
            return
        try:
            stored, failed = collect(timezone.localdate())
        except GuideCollectError as error:
            raise CommandError(f"guide places not updated: {error}")
        self.stdout.write(f"guide places stored: {stored} (districts failed: {failed})")
