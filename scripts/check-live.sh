#!/usr/bin/env bash
set -euo pipefail
: "${VITE_TEST_HUB:?The live SignalR endpoint is required}"
report="${1:?Pass a temporary directory}/vitest.json"
cd src/checkers-client
# Failure details can include session payloads. Keep the report off the CI log.
if ! npm test -- --reporter=json --outputFile="$report" >/dev/null 2>&1; then
  echo "Client tests against the running container failed" >&2
  exit 1
fi
if ! jq -e '[.testResults[] | select(.name | endswith("/src/models/helper/hub-methods.test.ts"))
             | .assertionResults[] | .status] == ["passed"]' "$report" >/dev/null; then
  echo "Expected the two-client SignalR contract to run and pass" >&2
  exit 1
fi
echo "Client suite and live two-client SignalR contract passed"
