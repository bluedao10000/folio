// Translate just the arithmetic, comparisons and early returns used by rules.ts.
// Unknown syntax is an error. Never silently omit an obstacle from the Wasm build.
import { readFileSync, writeFileSync } from 'node:fs'
import ts from 'typescript'
import { blocksMovement, maps } from '../src/rpg/maps.ts'
import { mapToId } from '../src/navigation/optimized.ts'

const input = new URL('../src/navigation/rules.ts', import.meta.url)
const output = new URL('../native/navigation/rules_gen.blood', import.meta.url)
const source = ts.createSourceFile('rules.ts', readFileSync(input, 'utf8'), ts.ScriptTarget.ES2022, true)
const functions = new Set()
const constants = new Set()
const lines = [
  '// Generated from src/navigation/rules.ts and src/rpg/maps.ts by npm run nav:build.',
  '// Do not edit by hand.',
  'namespace nav', '',
]
const snake = name => name.replace(/[A-Z]/g, ch => '_' + ch.toLowerCase())
function unsupported(node) {
  throw new Error('Unsupported navigation rule in rules.ts: ' + node.getText(source))
}
function number(n) {
  if (!Number.isFinite(n)) throw new Error('Expected finite coordinate')
  return Number.isInteger(n) ? n + '.0' : String(n)
}
function constant(name, node) {
  if (!ts.isNumericLiteral(node)) unsupported(node)
  constants.add(name)
  lines.push(`const ${name}: f64 = ${number(Number(node.text))}`)
}

function expr(node) {
  if (ts.isParenthesizedExpression(node)) return '(' + expr(node.expression) + ')'
  if (ts.isNumericLiteral(node)) return number(Number(node.text))
  if (node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword) return node.getText()
  if (ts.isIdentifier(node) && (['x', 'y'].includes(node.text) || constants.has(node.text))) return node.text
  if (ts.isPropertyAccessExpression(node)) {
    const name = node.expression.getText() + '_' + node.name.text.toUpperCase()
    if (constants.has(name)) return name
  }
  if (ts.isBinaryExpression(node)) {
    const op = node.operatorToken.getText()
    if (!['&&', '||', '>', '<', '>=', '<=', '+', '-', '*', '/'].includes(op)) unsupported(node)
    return expr(node.left) + ' ' + op + ' ' + expr(node.right)
  }
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken) return '!' + expr(node.operand)
  if (ts.isConditionalExpression(node)) {
    return `if ${expr(node.condition)} { ${expr(node.whenTrue)} } else { ${expr(node.whenFalse)} }`
  }
  if (ts.isCallExpression(node)) {
    const name = node.expression.getText()
    const args = node.arguments.map(expr)
    if (name === 'Math.abs' && args.length === 1) return `std.f64.abs(${args[0]})`
    if (functions.has(name) && args.length === 2) return `${snake(name)}(${args.join(', ')})`
  }
  unsupported(node)
}

for (const node of source.statements) {
  if (ts.isTypeAliasDeclaration(node)) continue
  if (ts.isVariableStatement(node) && node.declarationList.flags & ts.NodeFlags.Const) {
    for (const decl of node.declarationList.declarations) {
      const value = decl.initializer, name = decl.name.getText()
      if (ts.isObjectLiteralExpression(value)) {
        for (const p of value.properties) {
          if (!ts.isPropertyAssignment(p) || !['x', 'y'].includes(p.name.getText())) unsupported(p)
          constant(name + '_' + p.name.getText().toUpperCase(), p.initializer)
        }
      } else constant(name, value)
    }
    continue
  }
  if (!ts.isFunctionDeclaration(node) || node.parameters.map(p => p.name.getText()).join() !== 'x,y') unsupported(node)
  const name = node.name.text
  lines.push('', '@inline(always)', `priv fn ${snake(name)}(x: f64, y: f64) -> bool {`)
  for (const stmt of node.body.statements) {
    if (ts.isReturnStatement(stmt) && stmt === node.body.statements.at(-1)) {
      lines.push('    ' + expr(stmt.expression))
    } else if (ts.isIfStatement(stmt) && !stmt.elseStatement) {
      const body = stmt.thenStatement
      const ret = ts.isBlock(body) && body.statements.length === 1 ? body.statements[0] : body
      if (!ts.isReturnStatement(ret)) unsupported(stmt)
      lines.push(`    if ${expr(stmt.expression)} { return ${expr(ret.expression)} }`)
    } else unsupported(stmt)
  }
  lines.push('}')
  functions.add(name)
}

for (const [id, {spots}] of Object.entries(maps)) {
  lines.push('', '@inline(always)', `priv fn walk_${id}(x: f64, y: f64) -> bool {`,
    `    if !terrain_${id}(x, y) { return false }`)
  for (const s of spots.filter(blocksMovement)) {
    lines.push(`    if inside_npc(${number(s.x)} - x, ${number(s.y)} - y) { return false }`)
  }
  lines.push('    true', '}')
}
lines.push('', '@inline(always)', 'priv fn walk_map_raw(map_id: i32, x: f64, y: f64) -> bool {', '    match map_id {')
for (const id of [...Object.keys(maps), 'court']) lines.push(`        ${mapToId(id)}i32 => walk_${id}(x, y)`)
lines.push('        _ => false', '    }', '}', '')
const generated = lines.join('\n')
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== generated) throw new Error('Stale collision rules. Run npm run nav:build')
} else writeFileSync(output, generated)
