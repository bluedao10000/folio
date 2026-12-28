#!/usr/bin/env node
import { installNavigationAsset } from './navigation-asset.mjs'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, resolve } from 'node:path'

const GAME_DIR = resolve(import.meta.dirname, '..')
const NATIVE_DIR = resolve(GAME_DIR, 'native/navigation')
const GEN_SCRIPT = resolve(GAME_DIR, 'tools/nav-gen.mjs')
const OUT_WASM = resolve(GAME_DIR, 'build/navigation/nav.wasm')

const args = new Set(process.argv.slice(2))
const checkOnlyGen = args.has('--check-gen')
const skipTests = args.has('--skip-test')

function findBlood() {
  if (process.env.BLOOD_BIN && existsSync(process.env.BLOOD_BIN)) {
    return process.env.BLOOD_BIN
  }
  const homeCandidate = resolve(homedir(), '.blood/bin/blood')
  if (existsSync(homeCandidate)) return homeCandidate
  return 'blood'
}

function buildEnv() {
  const env = { ...process.env }
  if (!env.BLOOD_WASM_LD) {
    const candidate = resolve(
      homedir(),
      '.rustup/toolchains/stable-aarch64-apple-darwin/lib/rustlib/aarch64-apple-darwin/bin/gcc-ld/wasm-ld',
    )
    if (existsSync(candidate)) {
      env.BLOOD_WASM_LD = candidate
    }
  }
  return env
}

function run(cmd, cmdArgs, options = {}) {
  console.log(`$ ${cmd} ${cmdArgs.join(' ')}`)
  execFileSync(cmd, cmdArgs, { stdio: 'inherit', ...options })
}

// 1. Sync or verify generated Blood rules from TS single source of truth.
run(process.execPath, checkOnlyGen ? [GEN_SCRIPT, '--check'] : [GEN_SCRIPT], { cwd: GAME_DIR })

// 2. Check, lint, test, and build the Blood Wasm module.
const blood = findBlood()
const env = buildEnv()
mkdirSync(dirname(OUT_WASM), { recursive: true })

run(blood, ['check'], { cwd: NATIVE_DIR, env })
run(blood, ['lint'], { cwd: NATIVE_DIR, env })
if (!skipTests) {
  run(blood, ['test'], { cwd: NATIVE_DIR, env: { ...env, BLOOD_NO_VERDICT_CACHE: '1' } })
  run(blood, ['test', '--release'], { cwd: NATIVE_DIR, env: { ...env, BLOOD_NO_VERDICT_CACHE: '1' } })
}
run(blood, ['build', 'nav', '--target', 'wasm32-unknown-unknown', '--emit', 'cdylib', '--opt', '3', '-o', OUT_WASM], {
  cwd: NATIVE_DIR,
  env,
})

await installNavigationAsset()
console.log('Updated native/navigation/nav.wasm and nav.json')
