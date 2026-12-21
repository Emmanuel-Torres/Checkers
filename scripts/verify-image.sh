#!/usr/bin/env bash
# Run from the repository root after npm ci in src/checkers-client.
set -euo pipefail

image=${1:?Pass the image ID or immutable reference}
work=$(mktemp -d)
name="checkers-verify-${work##*.}"
cleanup() {
  docker rm -f "$name" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT
trap 'exit 1' INT TERM

docker run -d --name "$name" --platform linux/amd64 --pull never \
  -e PORT=10000 -p 127.0.0.1::10000 "$image" >/dev/null
base="http://$(docker port "$name" 10000/tcp)"
for attempt in {1..30}; do
  if curl -fs --max-time 1 "$base/healthz" >/dev/null; then break; fi
  if [[ $attempt == 30 || $(docker inspect -f '{{.State.Running}}' "$name") != true ]]; then
    echo "Container did not become healthy" >&2
    exit 1
  fi
  sleep 1
done

node scripts/check-http.mjs "$base"
export VITE_TEST_HUB="$base/hubs/checkers"
bash scripts/check-live.sh "$work"
