#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${TEACHEYE_URL:-http://localhost:80}"
API="$BASE_URL/api"

echo "=== TeachEye Postgres Smoke Test ==="

echo "[1] Health check..."
curl -sf "$API/health" | head -c 200
echo

echo "[2] Teacher login..."
TOKEN=$(curl -sf -X POST "$API/auth/login" \
  -H 'Content-Type: application/json' \
  -d '{"name":"admin","password":"admin"}' | python3 -c "import sys,json; print(json.load(sys.stdin)['token'])")
echo "Token: ${TOKEN:0:12}..."

AUTH="-H \"Authorization: Bearer $TOKEN\""

echo "[3] List lessons..."
curl -sf "$API/lessons" -H "Authorization: Bearer $TOKEN" | python3 -c "import sys,json; d=json.load(sys.stdin); print(f'{len(d)} lessons')"

echo "[4] Create lesson..."
LESSON=$(curl -sf -X POST "$API/lessons" \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"title":"Smoke Test","grade_band":"5-9","topic":"Test"}')
LESSON_ID=$(echo "$LESSON" | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")
echo "Lesson ID: $LESSON_ID"

echo "[5] Start lesson run..."
RUN=$(curl -sf -X POST "$API/lesson-runs" \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d "{\"lesson_id\":$LESSON_ID,\"class_name\":\"SMOKE\"}")
RUN_ID=$(echo "$RUN" | python3 -c "import sys,json; print(json.load(sys.stdin)['run']['id'])")
CODE=$(echo "$RUN" | python3 -c "import sys,json; print(json.load(sys.stdin)['run']['access_code'])")
echo "Run ID: $RUN_ID, Code: $CODE"

echo "[6] Join by code (guest)..."
JOIN=$(curl -sf -X POST "$API/lesson-runs/$RUN_ID/join" \
  -H 'Content-Type: application/json' \
  -d "{\"name\":\"Тест\",\"class_name\":\"SMOKE\"}")
SID=$(echo "$JOIN" | python3 -c "import sys,json; print(json.load(sys.stdin)['participant']['session_id'])")
echo "Session ID: $SID"

echo "[7] End run..."
curl -sf -X POST "$API/lesson-runs/$RUN_ID/end" -H "Authorization: Bearer $TOKEN" | python3 -c "import sys,json; print('Status:', json.load(sys.stdin)['status'])"

echo
echo "=== Smoke test PASSED ==="
