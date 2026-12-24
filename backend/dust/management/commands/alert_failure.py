from django.core.management.base import BaseCommand

from dust.admin_alerts import alert_admins


class Command(BaseCommand):
    help = "Push an alert to admins that a systemd job failed (weathertodo-alert@.service)."

    def add_arguments(self, parser):
        parser.add_argument("unit")

    def handle(self, *args, **options):
        unit = options["unit"]
        sent = alert_admins(f"unit:{unit}", "[WTD] 서버 작업이 실패했어요", f"{unit} 실패. 서버에서 확인: journalctl -u {unit} -n 50")
        self.stdout.write(f"Failure alert for {unit}: {sent} sent")
