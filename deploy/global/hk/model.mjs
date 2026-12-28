import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {isIPv4} from 'node:net'

const host = readFileSync('/etc/folio-hk/translator-host','utf8').trim()
if (!isIPv4(host)) throw Error('Invalid translation host')
const result = spawnSync('/usr/bin/ssh',['-F','/dev/null','-oBatchMode=yes','-oConnectTimeout=10',
  '-oUserKnownHostsFile=/etc/folio-hk/known_hosts','-oStrictHostKeyChecking=yes',
  '-i','/etc/folio-hk/model-key','folio-translator@'+host],{stdio:'inherit'})
process.exitCode = result.status ?? 1
