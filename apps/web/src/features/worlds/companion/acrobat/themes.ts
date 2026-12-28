import type { AcrobatPropRect, AcrobatPropId } from './prop-atlas'

export interface AcrobatThemeLines {
  debut: string
  tossSeed: string
  tossAgain: string
  trayFlipBounce: string
  trayHardBounce: string
  traySoftLand: string
  bloom: string
  sneeze: string
  called: string
  caught: string
  teaseGrounded: string
  teaseBusy: string
  doubleTapRoll: string
  foundHiding: string
  perchHigh: string
  lampOn: string
  lampOff: string
  windmillSpin: string
  dollNudge: string
  chatSent: string[]
  chatReply: string[]
  chatReplyBashful: string
}

export interface AcrobatThemePalette {
  bubbleBgTop: string
  bubbleBgBottom: string
  bubbleBorder: string
  bubbleInnerBorder: string
  bubbleText: string
  rippleStroke: string
  sealSoftBg: string
  sealHardBg: string
  sealBorder: string
  petalFill: string
  petalStroke: string
}

export interface AcrobatLocomotionProfile {
  maxSpeedDesktop: number
  maxSpeedMobile: number
  jumpGravity: number
  hideWeight: number
  rollWeight: number
}

export interface AcrobatPropAtlasSource {
  url: string
  frames: Record<AcrobatPropId, AcrobatPropRect>
}

export interface AcrobatCharacterTheme {
  id: string
  assetKey: string
  workSlug: string
  characterSlug: string
  displayName: string
  /** Toolbar label for toggling character-themed side props (e.g. "药房小物"). */
  toysLabel: string
  /** Whether this character's in-page stage is shipped in production by default. */
  productionReady: boolean
  loadPropAtlasSource: () => Promise<AcrobatPropAtlasSource>
  palette: AcrobatThemePalette
  locomotion: AcrobatLocomotionProfile
  lines: AcrobatThemeLines
}

export const MAOMAO_APOTHECARY_THEME: AcrobatCharacterTheme = {
  id: 'apothecary-maomao',
  assetKey: 'apothecary-diaries-s3-2026/maomao',
  workSlug: 'apothecary-diaries-s3-2026',
  characterSlug: 'maomao',
  displayName: '猫猫',
  toysLabel: '药房小物',
  productionReady: true,
  loadPropAtlasSource: async () => {
    const [{ default: url }, { default: manifest }] = await Promise.all([
      import('./acrobat-props.webp'),
      import('./acrobat-props.json'),
    ])
    return {
      url,
      frames: manifest.frames as Record<AcrobatPropId, AcrobatPropRect>,
    }
  },
  palette: {
    bubbleBgTop: '#fcf4e1',
    bubbleBgBottom: '#f3e3c2',
    bubbleBorder: '#3d2825',
    bubbleInnerBorder: 'rgba(196, 152, 88, 0.55)',
    bubbleText: '#3d2522',
    rippleStroke: '#e8c47a',
    sealSoftBg: 'rgba(34, 78, 62, 0.92)',
    sealHardBg: 'rgba(116, 40, 56, 0.92)',
    sealBorder: '#dfc084',
    petalFill: '#f5b8a4',
    petalStroke: '#7c403c',
  },
  locomotion: {
    maxSpeedDesktop: 465,
    maxSpeedMobile: 345,
    jumpGravity: 2050,
    hideWeight: 0.16,
    rollWeight: 0.14,
  },
  lines: {
    debut: '嘘…别跑，让我抓这颗种子！',
    tossSeed: '飞起来啦！',
    tossAgain: '再来一颗！',
    trayFlipBounce: '哇！弹起来了！',
    trayHardBounce: '咦？盘子！',
    traySoftLand: '轻轻的…',
    bloom: '真的开花了！',
    sneeze: '阿嚏！',
    called: '来啦！',
    caught: '抓到你啦！',
    teaseGrounded: '在研究药草呢。',
    teaseBusy: '等一下！',
    doubleTapRoll: '就这一次哦！',
    foundHiding: '被你发现了！',
    perchHigh: '站高处视野真好！',
    lampOn: '灯亮了，影子回来了。',
    lampOff: '灯灭了，影子藏起来咯。',
    windmillSpin: '借点风来！',
    dollNudge: '影子在点头！',
    chatSent: ['让我听听看！', '有意思的问题…', '嗯，翻翻药方！'],
    chatReply: ['说完了，你看！', '记下来了哦。', '这味药挺有意思！'],
    chatReplyBashful: '哼，才不是专门告诉你的…',
  },
}

export const JINSHI_IMPERIAL_THEME: AcrobatCharacterTheme = {
  id: 'imperial-jinshi',
  assetKey: 'apothecary-diaries-s3-2026/jinshi',
  workSlug: 'apothecary-diaries-s3-2026',
  characterSlug: 'jinshi',
  displayName: '壬氏',
  toysLabel: '宫廷雅物',
  productionReady: true,
  loadPropAtlasSource: async () => {
    const [{ default: url }, { default: manifest }] = await Promise.all([
      import('./jinshi-props.webp'),
      import('./jinshi-props.json'),
    ])
    return {
      url,
      frames: manifest.frames as Record<AcrobatPropId, AcrobatPropRect>,
    }
  },
  palette: {
    bubbleBgTop: '#f8f4fc',
    bubbleBgBottom: '#ebe2f5',
    bubbleBorder: '#322844',
    bubbleInnerBorder: 'rgba(176, 152, 206, 0.58)',
    bubbleText: '#2c223c',
    rippleStroke: '#c9b4ec',
    sealSoftBg: 'rgba(66, 56, 108, 0.92)',
    sealHardBg: 'rgba(156, 106, 36, 0.92)',
    sealBorder: '#e2cc92',
    petalFill: '#d9c2f0',
    petalStroke: '#5b467a',
  },
  locomotion: {
    maxSpeedDesktop: 445,
    maxSpeedMobile: 335,
    jumpGravity: 2020,
    hideWeight: 0.14,
    rollWeight: 0.12,
  },
  lines: {
    debut: '失礼了…这枚月华珠倒是颇有趣味。',
    tossSeed: '接稳了。',
    tossAgain: '再来一次也无妨。',
    trayFlipBounce: '呵，弹得倒挺高。',
    trayHardBounce: '嗯？换了金鼓面么。',
    traySoftLand: '稳稳落下了…',
    bloom: '紫牡丹开了，倒配此景。',
    sneeze: '咳…花香太浓了。',
    called: '这就过去。',
    caught: '抓到你了。',
    teaseGrounded: '别乱动本官的衣袖。',
    teaseBusy: '且慢，先让我落脚！',
    doubleTapRoll: '仅此一次，不可外传！',
    foundHiding: '咳…你何时看穿的？',
    perchHigh: '登高望远，心境清朗不少。',
    lampOn: '宫灯一亮，玉佩的影子也清晰了。',
    lampOff: '灯影暗下，倒添几分静谧。',
    windmillSpin: '清风徐来，折鹤飞过去啦！',
    dollNudge: '玉佩晃得可真欢。',
    chatSent: ['且听你细说。', '哦？有意思的话。', '说来听听。'],
    chatReply: ['话已至此，可还满意？', '记在心上了。', '这件事，交给我便是。'],
    chatReplyBashful: '别、别突然这么说啊……',
  },
}

const ACROBAT_THEMES: Record<string, AcrobatCharacterTheme> = {
  [MAOMAO_APOTHECARY_THEME.assetKey]: MAOMAO_APOTHECARY_THEME,
  [JINSHI_IMPERIAL_THEME.assetKey]: JINSHI_IMPERIAL_THEME,
}

export function getAcrobatTheme(assetKey: string | null | undefined): AcrobatCharacterTheme | null {
  if (!assetKey) return null
  return ACROBAT_THEMES[assetKey] ?? null
}

export function listProductionAcrobatAssetKeys(): string[] {
  return Object.values(ACROBAT_THEMES)
    .filter(theme => theme.productionReady)
    .map(theme => theme.assetKey)
}
