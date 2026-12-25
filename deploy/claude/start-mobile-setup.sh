#!/bin/sh
# One-time enrollment on the separate Plēnum node, with no published Docker port.
set -eu
cd "$(dirname "$0")/../.."
node=plenum-claude-tailscale-1
wizard=plenum-authenticator-mobile
status=$(docker exec "$node" tailscale status --json)
owner=$(printf '%s' "$status" | python3 -c 'import json,sys
s=json.load(sys.stdin)
assert s["BackendState"]=="Running" and not s["Self"].get("Tags")
print(s["User"][str(s["Self"]["UserID"])]["LoginName"])')
domain=$(printf '%s' "$status" | python3 -c 'import json,sys; print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))')
test -n "$owner" && test -n "$domain" || exit 1
test -f backend/data/trainhub.db && test -s backend/data/ai-encryption-key.txt || exit 1
docker run -d --rm --name "$wizard" --network "container:$node" \
    -v "$PWD/backend:/app:ro" -v "$PWD/backend/data:/app/data" \
    -e DATABASE_URL=sqlite:////app/data/trainhub.db -e UPLOAD_FOLDER=/tmp/uploads \
    -e TRAINHUB_AI_ENCRYPTION_KEY_FILE=/app/data/ai-encryption-key.txt \
    -e TRAINHUB_MCP_REQUIRE_2FA=1 -e PYTHONDONTWRITEBYTECODE=1 -e PLENUM_OWNER="$owner" \
    training-plenum-backend python mcp_setup.py --tailnet-host "$domain:8443" --url "https://$domain/mcp" >/dev/null
# Wait for the loopback listener on port 5187. Foreground Serve is removed on exit.
docker exec "$node" sh -ec '
    for i in $(seq 1 30); do
        grep -q "0100007F:1443 .* 0A " /proc/net/tcp && exit 0
        sleep 1
    done
    exit 1'
docker exec -d "$node" sh -c '
    tailscale serve --https=8443 http://127.0.0.1:5187 >/tmp/plenum-private-setup.log 2>&1 &
    pid=$!
    while kill -0 "$pid" 2>/dev/null && grep -q "0100007F:1443 .* 0A " /proc/net/tcp; do sleep 3; done
    kill -TERM "$pid" 2>/dev/null || true'
printf 'https://%s:8443/\n' "$domain"
