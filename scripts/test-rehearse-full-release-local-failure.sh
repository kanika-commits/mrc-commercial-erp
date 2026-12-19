#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$(mktemp "${TMPDIR:-/tmp}/siteqube-rehearsal-failure.XXXXXX")"
trap 'rm -f "$OUT"' EXIT
set +e
REHEARSAL_FORCE_FAILURE=1 bash "$ROOT/scripts/rehearse-full-release-local.sh" >"$OUT" 2>&1
rc=$?
set -e
[[ "$rc" -ne 0 ]] || { echo 'FAIL: deliberate failure returned zero' >&2; exit 1; }
if grep -q 'PASS: full local release rehearsal completed' "$OUT"; then
  echo 'FAIL: deliberate failure printed PASS' >&2
  exit 1
fi
echo 'PASS: deliberate failure exits nonzero without full-rehearsal PASS'
