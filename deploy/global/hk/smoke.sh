#!/bin/bash
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
opts=()
if [ "${1:-}" = origin ]; then
  opts=(--cacert /etc/folio-hk/root.pem --resolve story2u.xyz:443:127.0.0.1 --resolve www.story2u.xyz:443:127.0.0.1)
fi
check() {
  local path=$1 expected=$2 host=${3:-story2u.xyz} status
  status=$(curl -sS --max-time 85 ${opts[@]+"${opts[@]}"} -D "$tmp/h" -o "$tmp/b" -w '%{http_code}' "https://$host$path")
  echo "$host$path $status"
  test "$status" = "$expected"
  grep -qi '^x-folio-region: hk' "$tmp/h"
}
check /healthz 200
check /en/ 308 www.story2u.xyz
check '/api/auth/google/callback?state=probe' 307 www.story2u.xyz
grep -qi '^location: https://story2u.xyz/api/auth/google/callback?state=probe' "$tmp/h"
for lang in zh en ja ko; do
  check "/$lang/" 200
  grep -q "lang=\"$lang" "$tmp/b"
  js=$(grep -oE '/assets/index-[A-Za-z0-9_-]+\.js' "$tmp/b"|head -1)
  check "$js" 200
  grep -qi 'content-type: .*javascript' "$tmp/h"
  check "/$lang/stories" 200
  check "/$lang/anime/sekamajo-tv-2026/chapter/episode-9?roleplay=1" 200
  check "/api/v1/knowledge/discovery?locale=$lang&folio_meta=1" 200
  if [ "$lang" != zh ]; then grep -q '"release":"[a-f0-9]\{64\}"' "$tmp/b"; fi
done
check /reader-auth/state 200
check /reader-auth/methods 200
grep -q '"google":true' "$tmp/b"
check /reader-auth/membership 200
check /reader-auth/roleplay/sekamajo-tv-2026/episode-9/status 200
check /reader-auth/paypal/orders 401
check /i/73b4d4b7780edd97d14c19aac10155ad0d043ea5369900b0f703fda05b2d0de1 200
grep -qi 'content-type: image/' "$tmp/h"
test "$(wc -c <"$tmp/b")" -gt 4096
check /sitemap.xml 200
grep -q '<sitemapindex' "$tmp/b"
