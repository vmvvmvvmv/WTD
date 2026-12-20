#!/usr/bin/env bash
# 매일 04:00 DB 백업(~/backups, 7일 보관). DB 이름은 앱과 같은 .env의 DB_NAME을 읽는다
# (예전 ~/backup-db.sh는 이름을 손으로 적어 두었다가 틀려 2026-12 내내 빈 파일만 남겼다).
# 같은 디스크라 서버가 통째로 망가지면 사라지므로, .env에 BACKUP_REMOTE(rclone 대상, 예: gdrive:wtd-backups)와
# BACKUP_PASSPHRASE가 있으면 암호화(gpg)해서 서버 밖(Google Drive)에도 올리고 8일 넘은 것은 지운다. README 6-0.
set -euo pipefail
cd "$(dirname "$0")/.."
env_get() { grep -E "^$1=" .env | tail -1 | cut -d= -f2- | tr -d "\"' \r"; }
DB=$(env_get DB_NAME)
[ -n "$DB" ] || { echo "DB_NAME이 .env에 없음"; exit 1; }
DIR=/home/ubuntu/backups
mkdir -p "$DIR"
OUT="$DIR/$DB-$(date +%F).sql.gz"
trap 'rm -f "$OUT.tmp"' EXIT
sudo mysqldump --single-transaction --quick "$DB" | gzip > "$OUT.tmp"
# 빈 덤프(이름 틀림 등)를 백업으로 남기지 않는다. 정상 덤프는 CREATE TABLE이 있다.
# grep -q는 찾자마자 끝나 gunzip이 SIGPIPE(141)로 죽고 pipefail이 실패로 본다. 그래서 끝까지 세는 grep -c.
TABLES=$(gunzip -c "$OUT.tmp" | grep -c 'CREATE TABLE' || true)
[ "$TABLES" -gt 0 ] || { echo "덤프에 표가 없음: $DB"; exit 1; }
mv "$OUT.tmp" "$OUT"
find "$DIR" -name '*.sql.gz' -mtime +7 -delete
find "$DIR" -name '*.sql.gz.tmp' -delete
echo "backup ok: $OUT $(du -h "$OUT" | cut -f1), 표 $TABLES개"

REMOTE=$(env_get BACKUP_REMOTE || true)
[ -n "$REMOTE" ] || exit 0
PASS=$(env_get BACKUP_PASSPHRASE || true)
[ -n "$PASS" ] || { echo "BACKUP_REMOTE는 있는데 BACKUP_PASSPHRASE가 없음: 암호 없이 올리지 않음"; exit 1; }
ENC="$OUT.gpg"
trap 'rm -f "$OUT.tmp" "$ENC"' EXIT
# 비밀번호가 프로세스 목록에 보이지 않게 파일 설명자(3번)로 넘긴다.
gpg --batch --yes --pinentry-mode loopback --symmetric --cipher-algo AES256 --passphrase-fd 3 -o "$ENC" "$OUT" 3<<<"$PASS"
rclone copy "$ENC" "$REMOTE"
rclone delete --min-age 8d "$REMOTE"
echo "uploaded: $REMOTE/$(basename "$ENC")"
