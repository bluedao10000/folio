#!/bin/bash
# Local translation rollback only. Leave sync disabled until the incident is resolved.
set -euo pipefail
cd /var/lib/folio-hk
systemctl stop folio-sync.timer folio-sync.service
old=$(readlink previous)
active=$(readlink current)
[[ "$old" =~ ^versions/[0-9a-f]{64}$ && "$active" =~ ^versions/[0-9a-f]{64}$ ]]
/opt/folio-hk/node --input-type=module - "$old" <<'JS'
import {validate} from '/opt/folio-hk/web/runtime.mjs'
import {readFileSync} from 'node:fs'
const old=process.argv[2]
if ('versions/'+validate(JSON.parse(readFileSync(old+'/kv.json'))) !== old) throw Error('Damaged release')
JS
ln -s "$old" "restore-$$"
mv -Tf "restore-$$" current
ln -s "$active" "undo-$$"
mv -Tf "undo-$$" previous
curl -fsS --max-time 10 --resolve story2u.xyz:443:127.0.0.1 --cacert /etc/folio-hk/root.pem https://story2u.xyz/healthz
