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

# Only update the existing public package linked to this repository.
check_package() {
  curl -fsS --max-time 15 -o "$work/package.json" \
    -H @- https://api.github.com/users/Emmanuel-Torres/packages/container/checkers \
    <<< "Authorization: Bearer $GH_TOKEN"
  jq -e --arg repo "$GITHUB_REPOSITORY" '
    if .visibility != "public" then error("Expected a public GHCR package")
    elif .repository.full_name != $repo then error("Unexpected GHCR repository link")
    else true end' "$work/package.json" >/dev/null
  echo "Public package linked to $GITHUB_REPOSITORY"
}

check_package
docker login ghcr.io -u "$GITHUB_ACTOR" --password-stdin <<< "$GH_TOKEN"
docker tag "$image" "$tag"
docker push "$tag" | tee "$work/push.log"
digest=$(awk '/digest: / {for(i=1;i<NF;i++) if($i=="digest:") print $(i+1)}' "$work/push.log")
if [[ ! $digest =~ ^sha256:[0-9a-f]{64}$ ]]; then
  echo "Expected exactly one SHA-256 manifest digest from docker push" >&2
  exit 1
fi

check_package
docker logout ghcr.io
unset GH_TOKEN
# Verify the same anonymous pull a deployment service will use.
export DOCKER_CONFIG="$work/anonymous"
mkdir "$DOCKER_CONFIG"
ref="$registry@$digest"
docker pull --platform linux/amd64 "$ref"
pulled=$(docker image inspect --format '{{.Id}}' "$ref")
echo "Tested ID $image"
echo "Pulled ID $pulled"
if [[ $pulled != "$image" ]]; then
  echo "Registry round trip changed the image ID" >&2
  exit 1
fi
unset DOCKER_CONFIG
bash scripts/verify-image.sh "$ref"

# This is the only output a later deployment job may consume.
printf 'Verified `%s` for `%s` in [run %s](%s/%s/actions/runs/%s)\n' \
  "$ref" "$GITHUB_SHA" "$GITHUB_RUN_ID" "$GITHUB_SERVER_URL" "$GITHUB_REPOSITORY" "$GITHUB_RUN_ID" >> "$GITHUB_STEP_SUMMARY"
echo "Verified $ref"
echo "image=$ref" >> "$GITHUB_OUTPUT"
