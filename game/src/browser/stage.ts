import * as Phaser from 'phaser'

// This adapter deliberately shares no state with the journey or the saved game.
// The HTML view sets the backdrop before this optional renderer even loads.
const host = document.querySelector<HTMLElement>('#stage')!
const reduced = matchMedia('(prefers-reduced-motion: reduce)')

class TideStage extends Phaser.Scene {
  private art?: Phaser.GameObjects.Image
  private dust: Phaser.GameObjects.Arc[] = []
  private loadID = 0
  private anchor = 0.5

  create() {
    this.game.canvas.setAttribute('aria-hidden', 'true')
    const load = () => void this.loadPage()
    const resize = () => this.layoutArt()
    const observe = new MutationObserver(load)
    observe.observe(host, { attributes: true, attributeFilter: ['data-src'] })
    this.scale.on('resize', resize)
    this.events.once('shutdown', () => {
      observe.disconnect()
      this.scale.off('resize', resize)
      this.loadID++
    })
    for (let n = 0; n < 36; n++) {
      this.dust.push(this.add.circle(0, 0, 0.65 + (n % 5) * 0.31, 0xffe19d).setDepth(2))
    }
    load()
  }

  private async loadPage() {
    const src = host.dataset.src
    if (!src) return
    const request = ++this.loadID
    host.dataset.ready = 'false'
    this.anchor = src === 'art/cover.png' ? 0.80 : 0.49
    const image = new Image()
    image.src = src
    try { await image.decode() } catch { return }
    if (request !== this.loadID) return
    if (!this.textures.exists(src)) this.textures.addImage(src, image)
    if (this.art) {
      const old = this.art.texture.key
      this.art.setTexture(src)
      if (old !== src) this.textures.remove(old)
    } else {
      this.art = this.add.image(0, 0, src).setOrigin(0)
    }
    this.layoutArt()
    if (!reduced.matches) this.cameras.main.fadeIn(320, 3, 12, 23)
    this.game.events.once('postrender', () => {
      if (request === this.loadID) host.dataset.ready = 'true'
    })
  }

  private layoutArt() {
    const { width, height } = this.scale
    const art = this.art
    if (!art) return
    const scale = Math.max(width / art.width, height / art.height)
    art.setScale(scale)
    art.setPosition((width - art.displayWidth) * this.anchor, (height - art.displayHeight) * 0.24)
  }

  update(time: number) {
    const { width, height } = this.scale
    this.dust.forEach((dot, i) => {
      dot.visible = !reduced.matches
      if (!dot.visible) return
      const t = time / 1000
      dot.x = ((i * 0.618) % 1) * width + Math.sin(t * 0.4 + i) * 12
      dot.y = height - ((i * 83 + t * (4 + i % 12)) % height)
      dot.alpha = 0.36 + Math.sin(t * 1.2 + i) * 0.31
    })
  }
}

// If the optional scene bundle is absent or motion disabled, the reader remains functional.
if (!reduced.matches && document.createElement('canvas').getContext('2d')) {
  new Phaser.Game({
    type: Phaser.CANVAS, parent: host, scene: TideStage,
    scale: { mode: Phaser.Scale.RESIZE, width: host.clientWidth, height: host.clientHeight },
    banner: false, audio: { noAudio: true }, input: false,
    backgroundColor: '#091726', fps: { target: 30, forceSetTimeOut: true }
  })
}
