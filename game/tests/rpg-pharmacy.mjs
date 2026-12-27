import assert from 'node:assert/strict'

// Start after activating the shelf. Only visible controls and movement keys
// advance the quest. In particular, no test knows where the seed is hidden.
export async function playPharmacy(page, { touch = false, capture = async () => {} } = {}) {
  const stage = name => page.locator('body[data-map="pharmacy"][data-stage="' + name + '"]').waitFor({ state: 'attached' })
  const press = locator => touch ? locator.tap() : locator.click()
  const fly = () => touch ? press(page.locator('#court #fly')) : page.keyboard.press('f')
  const follow = async () => {
    // The floating hint bobs and its off-screen arrow replaces it on phones.
    const hint = page.locator('#court #tip:visible, #court #where:visible')
    await hint.waitFor()
    const box = await hint.boundingBox()
    assert(box, 'Expected the next interaction to be visible')
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    if (touch) await page.touchscreen.tap(x, y)
    else await page.mouse.click(x, y)
  }
  await stage('meet')
  await page.locator('#passage').waitFor({ state: 'hidden' })
  const back = page.locator('#court #back')
  assert.equal((await back.innerText()).trim(), '回书局')
  await capture('pharmacy')
  await follow()
  await stage('borrow')
  await follow()
  await stage('trace')
  await capture('borrowed-light')
  for (let i = 0; i < 3 && await page.getAttribute('body', 'data-stage') === 'trace'; i++) {
    const marks = Number(await page.getAttribute('body', 'data-marks'))
    await fly()
    await page.waitForFunction(before => {
      const { stage, marks } = document.body.dataset
      return stage === 'lure' || Number(marks) > before
    }, marks)
  }
  await stage('lure')
  await fly()
  await stage('home')
  await follow()
  await stage('together')
  assert.match(await back.innerText(), /带花笺回书局/)
  await page.locator('#court #ending').waitFor()
  await capture('moon-note')
  await press(back)
  await page.locator('body[data-map="library"] #hall #guide').waitFor()
  await page.locator('#passage').waitFor({ state: 'hidden' })
  assert.equal(await page.getAttribute('body', 'data-moon'), 'seed')
  assert.match(await page.locator('#hall #guide').innerText(), /月露花笺/)
  assert.equal(await page.locator('#court').isVisible(), false)
}
