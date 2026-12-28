import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

test('EDGE-RELEASE-01 only verified or restored H5 entry files may refill the home CDN', t => {
  const base = mkdtempSync(join(tmpdir(), 'folio-release-'))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  const site = join(base, 'site')
  const pending = join(base, '.folio-pending')
  const marker = join(site, '.folio-home-pending')
  const env = { ...process.env, PATH: base + ':' + process.env.PATH }
  // Capture the external scheduler's command, then run it ourselves instead of waiting eight minutes.
  writeFileSync(join(base, 'systemd-run'), `#!/usr/bin/env bash
set -eu
[[ $1 == --quiet && $2 == --on-active=8m ]] || exit 1
shift 2
printf '%q ' "$@" > "$TIMER"
`, { mode: 0o755 })
  if (spawnSync('flock', ['--version']).error?.code === 'ENOENT') {
    // macOS has the flock system call but may lack the Linux command-line tool.
    writeFileSync(join(base, 'flock'), `#!/usr/bin/env python3
import fcntl, sys
fcntl.flock(int(sys.argv[-1]), fcntl.LOCK_EX)
`, { mode: 0o755 })
  }
  const create = name => {
    const dir = join(base, name)
    mkdirSync(join(dir, 'assets'), { recursive: true })
    writeFileSync(join(dir, 'assets', name + '.js'), name)
    writeFileSync(join(dir, 'index.html'), 'index-' + name)
    writeFileSync(join(dir, 'folio-assets.html'), 'assets-' + name)
    if (dir !== site) copyFileSync(new URL('../../deploy/activate-site.sh', import.meta.url), join(dir, 'activate-site.sh'))
    return dir
  }
  const run = (stage, action) => execFileSync('bash', [join(stage, 'activate-site.sh'), stage, site, action],
    { env: { ...env, TIMER: join(stage, 'timer') }, stdio: 'pipe' })
  const fireTimer = stage => execFileSync('bash', [join(stage, 'timer')], { env, stdio: 'pipe' })
  const verify = (version, active) => {
    assert.equal(readFileSync(join(site, 'index.html'), 'utf8'), 'index-' + version)
    assert.equal(readFileSync(join(site, 'folio-assets.html'), 'utf8'), 'assets-' + version)
    assert.equal(readFileSync(pending, 'utf8').trim(), active ?? '')
    assert.equal(existsSync(marker), Boolean(active))
    if (active) assert.ok(readFileSync(marker).length > 0)
  }

  create('site')
  const first = create('first')
  const next = create('next')
  run(first, 'activate')
  verify('first', first)
  assert.throws(() => run(next, 'activate'))
  run(first, 'commit')
  verify('first')
  run(next, 'activate')
  fireTimer(first)
  verify('next', next)
  writeFileSync(join(site, 'folio-assets.html'), 'unexpected')
  assert.throws(() => run(next, 'commit'))
  assert.ok(readFileSync(marker).length)
  fireTimer(next)
  verify('first')
  run(next, 'rollback')
  verify('first')
  assert.equal(readFileSync(join(site, 'assets/next.js'), 'utf8'), 'next')

  const broken = create('broken')
  rmSync(join(broken, 'folio-assets.html'))
  assert.throws(() => run(broken, 'activate'))
  assert.equal(readFileSync(join(site, 'index.html'), 'utf8'), 'index-broken')
  assert.ok(readFileSync(marker).length)
  run(broken, 'rollback')
  verify('first')
})
