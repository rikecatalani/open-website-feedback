#!/usr/bin/env bash
# Starts the service as the README says (compose.yaml), leaves a comment, restarts it, and checks the comment is still there.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -e projects.json ]; then
  echo "There's already a projects.json here. Move it away first: this check writes its own." >&2
  exit 1
fi
finish() {
  docker compose logs || true
  docker compose -p owf-check down --volumes || true
  rm -f projects.json
}
export COMPOSE_PROJECT_NAME=owf-check
trap finish EXIT

site=https://shop.example
echo "[{\"id\":\"shop\",\"publicKey\":\"pk_shop\",\"allowedOrigins\":[\"$site\"]}]" > projects.json
docker compose up -d --build --wait --wait-timeout 90

api=http://127.0.0.1:8080/api/v1
curl -fsS http://127.0.0.1:8080/ | grep -qi "<!doctype html"
curl -fsS http://127.0.0.1:8080/v1/open-website-feedback.js -o /dev/null
curl -fsS "$api/threads?key=pk_shop" -H "Origin: $site" -H "Content-Type: application/json" \
  -H "X-Guest-Id: guest_0123456789abcdef0123456789abcdef" \
  -d '{"pageKey":"/","pageUrl":"https://shop.example/","body":"Still here?","authorName":"Ana","anchor":{"selectors":["#a"],"stable":true,"x":0.5,"y":0.5,"pageX":1,"pageY":2,"viewportWidth":1000}}' > /dev/null

# A new container with the same volume.
docker compose up -d --force-recreate --wait --wait-timeout 90
curl -fsS "$api/threads?page=/&key=pk_shop" -H "Origin: $site" | grep -q "Still here?"
RC_PASSCODE="only a test" docker compose run --rm -e RC_PASSCODE comments node server.js hash-passcode | grep -q '^scrypt\$'
echo "The Docker setup works."
