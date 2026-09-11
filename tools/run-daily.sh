#!/bin/bash
# Runs the extract-and-summarise step for every Court Update folder newer
# than the last run, so a scheduled job does not reprocess the same PDFs
# (and re-download them from OneDrive) forever. Publishing is never done
# here: that stays a human step, run separately.
set -euo pipefail
cd "$(dirname "$0")/.."

CU_ROOT="$HOME/Library/CloudStorage/OneDrive-LegalChampionsSdnBhd/Court Update"
MARKER="tools/.last-run-date"
LOG="/tmp/lawgistics-updates.log"

{
  echo "=== $(date '+%Y-%m-%d %H:%M') ==="

  if [ ! -d "$CU_ROOT" ]; then
    echo "  OneDrive folder not found, is it synced? $CU_ROOT"
    exit 1
  fi

  LAST=$(cat "$MARKER" 2>/dev/null || echo "2000-01-01")
  TODAY=$(date +%Y-%m-%d)

  python3 - "$CU_ROOT" "$LAST" "$TODAY" <<'PY'
import sys, os, re, datetime, subprocess
root, last, today = sys.argv[1], sys.argv[2], sys.argv[3]
last_d = datetime.date.fromisoformat(last)
today_d = datetime.date.fromisoformat(today)

folders = []
for name in sorted(os.listdir(root)):
    m = re.fullmatch(r'Court Case as at (\d{2})\.(\d{2})\.(\d{2})', name)
    if not m:
        continue
    dd, mm, yy = (int(x) for x in m.groups())
    try:
        d = datetime.date(2000 + yy, mm, dd)
    except ValueError:
        print('  SKIP (bad date): %s' % name)
        continue
    # A folder dated more than a week ahead is a mis-typed year (seen twice:
    # "27.07.27" and "30.07.27", meant to be .26), not a real future date.
    # Skip rather than guess, and say so, so it gets fixed at the source.
    if d > today_d + datetime.timedelta(days=7):
        print('  SKIP (looks mis-dated, check the folder name): %s' % name)
        continue
    if d > last_d:
        folders.append((d, name))

if not folders:
    print('  nothing new since %s' % last)
    sys.exit(0)

for d, name in folders:
    print('  --- %s ---' % name)
    subprocess.run(['python3', 'tools/daily-updates.py', os.path.join(root, name)])

print(max(d for d, _ in folders).isoformat())
PY
} >> "$LOG" 2>&1

# The marker only advances past folders that were actually processed above,
# read back from the python block's last line of stdout.
NEW_MARK=$(tail -1 "$LOG")
if [[ "$NEW_MARK" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]]; then
  echo "$NEW_MARK" > "$MARKER"
fi

echo "  drafts waiting for review: $(python3 -c "import json;print(len(json.load(open('tools/drafts/pending.json'))))" 2>/dev/null || echo 0)" >> "$LOG"
