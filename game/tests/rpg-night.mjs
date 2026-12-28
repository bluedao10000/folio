import assert from 'node:assert/strict'

export async function bindLedger(page, act, binding, capture) {
  await act('#hall #guide')
  const ledger = page.locator('#ledger[open]')
  await ledger.waitFor()
  for (const ink of [1, 3, 7]) {
    await act('#nextInk')
    assert.equal(await ledger.getAttribute('data-ink'), String(ink))
  }
  assert.match(await ledger.locator('#written').textContent(), /借书人\s*汐/)
  const option = '[data-bind="' + binding + '"]'
  await act(option)
  assert.equal(await ledger.locator(option).getAttribute('aria-pressed'), 'true')
  assert.match(await ledger.locator('#total').innerText(), binding === 'loan' ? /余 4 币/ : /余 1 币/)
  if (capture) {
    // Let the illustrated page finish turning before photographing the visible ink.
    await page.waitForTimeout(950)
    await capture('ledger-' + binding)
  }
  await act('#bind')
  await ledger.waitFor({ state: 'hidden' })
  await page.locator('#passage').waitFor({ state: 'hidden' })
  assert.match(await page.locator('#hall #guide').innerText(), /白帆港/)
}

export async function visitNightSpot(page, act, id) {
  const next = id === 'signal' ? 'sent' : 'shared'
  await act('#hall [data-spot="' + id + '"]')
  await page.locator('body[data-night="' + next + '"]').waitFor({ state: 'attached' })
  assert.equal(await page.locator('#hall #talk[open]').count(), 0)
}
