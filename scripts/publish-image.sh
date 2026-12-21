#!/usr/bin/env bash
# The caller has already verified this local ID on the same runner.
set -euo pipefail
image=${1:?Expected a tested image ID}
if [[ $GITHUB_EVENT_NAME != push || $GITHUB_REF != refs/heads/main ||
      $GITHUB_REPOSITORY != Emmanuel-Torres/Checkers ||
      ! $GITHUB_SHA =~ ^[0-9a-f]{40}$ || ! $image =~ ^sha256:[0-9a-f]{64}$ ]]; then
  echo "Refusing publication outside the trusted main build" >&2
  exit 1
fi

registry=ghcr.io/emmanuel-torres/checkers
tag="$registry:sha-$GITHUB_SHA"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export DOCKER_CONFIG="$work/docker"
mkdir "$DOCKER_CONFIG"

# A new package starts private. Reject existing public or unrelated packages.
check_package() {
  local status
  status=$(curl -sS --max-time 15 -o "$work/package.json" -w '%{http_code}' \
    -H @- https://api.github.com/users/Emmanuel-Torres/packages/container/checkers \
    <<< "Authorization: Bearer $GH_TOKEN") || return 1
  if [[ $1 == before && $status == 404 ]]; then return 0; fi
  if [[ $status != 200 ]]; then
    echo "Package metadata returned HTTP $status" >&2
    return 1
  fi
  jq -e --arg repo "$GITHUB_REPOSITORY" \
    '.visibility == "private" and .repository.full_name == $repo' "$work/package.json" >/dev/null
}

check_package before || { echo "Cannot confirm package ownership and privacy" >&2; exit 1; }
docker login ghcr.io -u "$GITHUB_ACTOR" --password-stdin <<< "$GH_TOKEN"
docker tag "$image" "$tag"
docker push "$tag" | tee "$work/push.log"
digest=$(awk '/digest: / {for(i=1;i<NF;i++) if($i=="digest:") print $(i+1)}' "$work/push.log")
if [[ ! $digest =~ ^sha256:[0-9a-f]{64}$ ]]; then
  echo "Expected exactly one SHA-256 manifest digest from docker push" >&2
  exit 1
fi

# Allow the package metadata to become visible after its first push.
for attempt in 1 2 3 4 5; do
  if check_package after; then break; fi
  if [[ $attempt == 5 ]]; then
    echo "Published package privacy or repository link could not be confirmed" >&2
    exit 1
  fi
  sleep 3
done
echo "Private package linked to $GITHUB_REPOSITORY"
ref="$registry@$digest"
docker pull --platform linux/amd64 "$ref"
pulled=$(docker image inspect --format '{{.Id}}' "$ref")
echo "Tested ID $image"
echo "Pulled ID $pulled"
if [[ $pulled != "$image" ]]; then
  echo "Registry round trip changed the image ID" >&2
  exit 1
fi
docker logout ghcr.io
unset GH_TOKEN DOCKER_CONFIG
bash scripts/verify-image.sh "$ref"

# This is the only output a later deployment job may consume.
printf 'Verified `%s` for `%s` in [run %s](%s/%s/actions/runs/%s)\n' \
  "$ref" "$GITHUB_SHA" "$GITHUB_RUN_ID" "$GITHUB_SERVER_URL" "$GITHUB_REPOSITORY" "$GITHUB_RUN_ID" >> "$GITHUB_STEP_SUMMARY"
echo "Verified $ref"
echo "image=$ref" >> "$GITHUB_OUTPUT"
