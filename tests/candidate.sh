#!/usr/bin/env bash
# Offline candidate acceptance. Never forwards traffic to the public deployment.
set -eu
cd "$(dirname "$0")/.."
: "${CCM_BASELINE:?Specify the reference CCM index.html}"
: "${ORCA_BASELINE:?Specify the reference ORCA index.html}"
test -s "$CCM_BASELINE" && test -s "$ORCA_BASELINE" || exit 2
unset ONLY CCM01_DEPLOYED CCM01_CAPTURE CCM_TRIAL BROWSER
logs=${CCM01_TEST_OUTPUT:-$(mktemp -d)}
mkdir -p "$logs"
echo "Test logs in $logs"
node build.mjs --check
node worker/bundle.mjs
failed=0
check() {
    local name="$1"
    shift
    if "$@" > "$logs/$name.log" 2>&1; then
        echo "PASS $name"
    else
        echo "FAIL $name"
        head -n 16 "$logs/$name.log" | cut -c1-200
        failed=1
    fi
}
check cloud-api node tests/cloud-api.mjs
check cloud-conflicts node tests/cloud-conflicts.mjs
check restart node tests/restart.cjs
check orders node tests/orca-compare.cjs "$ORCA_BASELINE"
check random node tests/random.cjs "$CCM_BASELINE"
check migration node tests/migration.cjs "$CCM_BASELINE"
check invalidation node tests/invalidation.cjs
check studio node tests/studio.cjs
check studio-offline node tests/studio-offline.cjs
check pwa node tests/pwa.mjs
check ui node tests/ui-smoke.cjs
check winter node tests/winter.mjs
check cloud-browser node tests/cloud-browser.mjs
check webkit-ui env ONLY=reader BROWSER=webkit BROWSER_BIN="${WEBKIT_BIN:-}" node tests/ui-smoke.cjs
check webkit-cloud env BROWSER=webkit BROWSER_BIN="${WEBKIT_BIN:-}" node tests/cloud-browser.mjs
exit "$failed"
