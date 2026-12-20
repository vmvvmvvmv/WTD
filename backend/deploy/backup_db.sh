#!/usr/bin/env bash
# 매일 04:00 DB 백업(~/backups, 7일 보관). DB 이름은 앱과 같은 .env의 DB_NAME을 읽는다
# (예전 ~/backup-db.sh는 이름을 손으로 적어 두었다가 틀려 2026-12 내내 빈 파일만 남겼다).
# 같은 디스크에 저장되므로 서버가 통째로 망가지면 백업도 사라진다(서버 밖 보관은 따로).
set -euo pipefail
cd "$(dirname "$0")/.."
DB=$(grep -E '^DB_NAME=' .env | tail -1 | cut -d= -f2- | tr -d "\"' \r")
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
