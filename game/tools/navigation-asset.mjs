// The offline builds must work on machines without the Blood toolchain.
// Never package a binary compiled against different collision rules.
import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const native = join(root, 'native/navigation')
const binary = join(native, 'nav.wasm')
const manifest = join(native, 'nav.json')
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

async function fingerprints(bytes) {
  // optimized.ts defines the numeric map IDs shared by the generator and ABI.
  const inputs = ['src/navigation/rules.ts', 'src/rpg/maps.ts', 'src/navigation/optimized.ts', 'src/navigation/wasm.ts']
  for (const name of (await readdir(native)).sort()) {
    if (name.endsWith('.blood') && !name.endsWith('_tests.blood')) inputs.push('native/navigation/' + name)
  }
  const hashes = { 'nav.wasm': sha(bytes) }
  for (const name of inputs) hashes[name] = sha(await readFile(join(root, name)))
  return JSON.stringify(hashes, null, 2) + '\n'
}

export async function loadNavigationAsset() {
  const bytes = await readFile(binary)
  if (await readFile(manifest, 'utf8') !== await fingerprints(bytes)) {
    throw new Error('navigation sources or binary changed, run npm run nav:build')
  }
  return bytes
}

export async function navigationDefine() {
  try {
    return { NAV_WASM: JSON.stringify((await loadNavigationAsset()).toString('base64')) }
  } catch (error) {
    console.warn('[navigation] building with TypeScript only', error.message)
    return { NAV_WASM: '""' }
  }
}

export async function installNavigationAsset() {
  const bytes = await readFile(join(root, 'build/navigation/nav.wasm'))
  const module = await WebAssembly.compile(bytes)
  if (WebAssembly.Module.imports(module).length) throw new Error('Expected standalone Wasm')
  const { createC } = await import('../src/navigation/wasm.ts')
  const nav = await createC(bytes)
  if (!nav.walkable('court', { x: 645, y: 615 })) throw new Error('Invalid courtyard spawn')
  await writeFile(binary, bytes)
  await writeFile(manifest, await fingerprints(bytes))
}
