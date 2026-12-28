#!/bin/bash
set -euo pipefail
umask 077
cd /var/lib/folio-hk
dest=/var/backups/folio-hk
mkdir -p "$dest"
active=$(readlink current)
[[ "$active" =~ ^versions/[0-9a-f]{64}$ ]]
file="$dest/${active#versions/}.tgz"
if [ ! -e "$file" ]; then
  tar czf "$file.tmp" "$active" sync.json
  tar tzf "$file.tmp" >/dev/null
  mv "$file.tmp" "$file"
fi
# Rotate only verified translation snapshots, never a running release.
ls -1t "$dest"/*.tgz | tail -n +4 | while read -r old; do
  [[ "$old" = "$file" ]] || rm -f -- "$old"
done
