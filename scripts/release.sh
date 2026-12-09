#!/usr/bin/env bash
# Build (and optionally publish) the production app image.
# Used locally and by the publish-image job in .github/workflows/ci.yml on a GitHub release.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REGISTRY="${REGISTRY:-ghcr.io}"
REPO="${GITHUB_REPOSITORY:-SAR-dev/agile}"
IMAGE="${IMAGE_NAME:-$REGISTRY/${REPO,,}}"
VERSION="${VERSION:-$(git -C "$ROOT" describe --tags --always --dirty 2>/dev/null || git -C "$ROOT" rev-parse --short HEAD)}"
PUSH=false
LATEST=false

usage() {
  echo "Usage: scripts/release.sh [--version <tag>] [--push] [--latest]"
  echo "  --version <tag>  image tag (default: git tag/sha)"
  echo "  --push           push the image to the registry (requires docker login)"
  echo "  --latest         also tag/push :latest (use for stable releases only)"
  echo "  IMAGE_NAME, REGISTRY and VERSION can also be set in the environment."
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --version)
      if [ "$#" -lt 2 ]; then echo "--version needs a value" >&2; exit 2; fi
      VERSION="$2"; shift 2 ;;
    --push) PUSH=true; shift ;;
    --latest) LATEST=true; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown argument: $1" >&2; usage >&2; exit 2 ;;
  esac
done

if [ -z "$VERSION" ] || [[ "$VERSION" == *[[:space:]]* ]]; then
  echo "Invalid version tag: '$VERSION'" >&2
  exit 2
fi

# Releases are cut from main only: refuse when HEAD is not on origin/main.
if git -C "$ROOT" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  git -C "$ROOT" fetch --quiet origin main 2>/dev/null || true
  if git -C "$ROOT" rev-parse --verify --quiet origin/main >/dev/null; then
    if ! git -C "$ROOT" merge-base --is-ancestor HEAD origin/main; then
      echo "Refusing to release: HEAD ($(git -C "$ROOT" rev-parse --short HEAD)) is not on main. Merge to main first." >&2
      exit 2
    fi
  fi
fi

echo "Building $IMAGE:$VERSION from docker/Dockerfile"
docker build -f "$ROOT/docker/Dockerfile" --build-arg "APP_VERSION=$VERSION" -t "$IMAGE:$VERSION" "$ROOT"

if [ "$LATEST" = true ]; then
  docker tag "$IMAGE:$VERSION" "$IMAGE:latest"
fi

if [ "$PUSH" = true ]; then
  echo "Pushing $IMAGE:$VERSION"
  docker push "$IMAGE:$VERSION"
  if [ "$LATEST" = true ]; then
    docker push "$IMAGE:latest"
  fi
else
  echo "Image built locally. Re-run with --push (after docker login) to publish."
fi
