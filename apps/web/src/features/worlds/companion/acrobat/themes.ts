import type { AcrobatPropRect, AcrobatPropId } from './prop-atlas'

export interface AcrobatThemeLines {
  debut: string
  roomDebut?: string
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
  chatReplyWarm: string
  chatReplyDry: string
  familiarTap: string
  hidingAgain: string
  chase: string
  seedEscaped: string
  seedSlower: string
  seedCaught: string
  examine: string
  butterfly: string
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
  responseStep?: 'pause' | 'hesitate' | 'sidestep'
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
  kind: 'apothecary' | 'imperial' | 'basic'
  id: string
  assetKey: string
  workSlug: string
  characterSlug: string
  displayName: string
  /** Toolbar label for toggling character-themed side props (e.g. "药房小物"). */
  toysLabel: string
  /** Whether this character's in-page stage is shipped in production by default. */
  productionReady: boolean
  loadPropAtlasSource?: () => Promise<AcrobatPropAtlasSource>
  palette: AcrobatThemePalette
  locomotion: AcrobatLocomotionProfile
  lines: AcrobatThemeLines
}

export const MAOMAO_APOTHECARY_THEME: AcrobatCharacterTheme = {
  kind: 'apothecary',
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
    debut: '……那颗籽能入药？',
    tossSeed: '别滚进灰里。',
    tossAgain: '再看一眼胚芽。',
    trayFlipBounce: '药末都震散了。',
    trayHardBounce: '当心磕裂种皮。',
    traySoftLand: '接稳了。',
    bloom: '这花萼……有微毒？',
    sneeze: '阿嚏……花粉太冲。',
    called: '又怎么了。',
    caught: '……有事快说。',
    teaseGrounded: '别戳，药粉要洒了。',
    teaseBusy: '腾不出手。',
    doubleTapRoll: '……就翻这一次。',
    foundHiding: '躲清静而已，别声张。',
    perchHigh: '站高点，没人来烦。',
    lampOn: '借光看看叶脉。',
    lampOff: '正好，歇会儿。',
    windmillSpin: '药渣都吹过来了。',
    dollNudge: '别碰，里面是驱虫香。',
    chatSent: ['说吧，我听着。', '……最好别太麻烦。', '嗯，接着说。'],
    chatReply: ['就知道你会问这个。', '姑且信你一回。', '……还有别的？'],
    chatReplyBashful: '别拿那种眼神看我。',
    chatReplyWarm: '嗯……这倒有点意思。',
    chatReplyDry: '……你想多了。',
    familiarTap: '说好就一次的。',
    hidingAgain: '这里也不清静了。',
    chase: '先别动那颗籽。',
    seedEscaped: '啧，又滚走了。',
    seedSlower: '脚步轻点。',
    seedCaught: '种皮还完好。',
    examine: '让我看看叶脉。',
    butterfly: '……我又不是花。',
  },
}

export const JINSHI_IMPERIAL_THEME: AcrobatCharacterTheme = {
  kind: 'imperial',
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
    maxSpeedDesktop: 178,
    maxSpeedMobile: 134,
    jumpGravity: 1740,
    hideWeight: 0,
    rollWeight: 0,
  },
  lines: {
    debut: '月华珠，借你赏玩片刻。',
    roomDebut: '今夜倒是清静。',
    tossSeed: '接稳了。',
    tossAgain: '再来一次也无妨。',
    trayFlipBounce: '呵，弹得倒挺高。',
    trayHardBounce: '嗯？换了金鼓面么。',
    traySoftLand: '稳稳落下了…',
    bloom: '牡丹开得正好。',
    sneeze: '咳…花香太浓了。',
    called: '这就过去。',
    caught: '有事要跟我说？',
    teaseGrounded: '我的衣袖招惹你了？',
    teaseBusy: '且慢。',
    doubleTapRoll: '……笑什么？',
    foundHiding: '咳…你何时看穿的？',
    perchHigh: '登高望远，心境清朗不少。',
    lampOn: '瞧，玉佩的影子。',
    lampOff: '灯影暗下，倒也清静。',
    windmillSpin: '风起了。',
    dollNudge: '玉佩这么好看？',
    chatSent: ['我听着。', '嗯？', '说来听听。'],
    chatReply: ['还有什么想问的？', '我记下了。', '……怎么这样看我？'],
    chatReplyBashful: '……袖子借我挡一挡。',
    chatReplyWarm: '这话，我可当真了。',
    chatReplyDry: '此话当真？',
    familiarTap: '此事请替我保密。',
    hidingAgain: '又被你识破了。',
    chase: '随我来。',
    seedEscaped: '月华珠又滚远了。',
    seedSlower: '且放轻脚步。',
    seedCaught: '月华珠完好无损。',
    examine: '这花香倒也清雅。',
    butterfly: '这蝶倒不避人。',
  },
}

const ACROBAT_THEMES: Record<string, AcrobatCharacterTheme> = {
  [MAOMAO_APOTHECARY_THEME.assetKey]: MAOMAO_APOTHECARY_THEME,
  [JINSHI_IMPERIAL_THEME.assetKey]: JINSHI_IMPERIAL_THEME,
}

export function getAcrobatTheme(assetKey: string | null | undefined): AcrobatCharacterTheme | null {
  if (!assetKey) return null
  return Object.hasOwn(ACROBAT_THEMES, assetKey) ? ACROBAT_THEMES[assetKey] : null
}

const basicSteps = new Map<string, AcrobatLocomotionProfile['responseStep']>([
  ['seitokai-ana-tv-2026/hisako', 'pause'],
  ['dark-summoner-on-air-2026/roni', 'hesitate'],
  ['ranma-half-s3-2026/ranma', 'sidestep'],
])

// Called only after the host has checked eligibility and resolved the pack.
// Unscripted characters can listen and react without borrowing another role's props or story.
export function getStageTheme(assetKey: string, characterName: string): AcrobatCharacterTheme {
  const dedicated = getAcrobatTheme(assetKey)
  if (dedicated) return dedicated
  const [workSlug, characterSlug] = assetKey.split('/')
  return {
    kind: 'basic',
    id: `basic-${assetKey}`,
    assetKey, workSlug, characterSlug, displayName: characterName,
    toysLabel: '', productionReady: true,
    palette: {
      ...MAOMAO_APOTHECARY_THEME.palette,
      bubbleBgTop: '#f4f6fd', bubbleBgBottom: '#e0e7f4', bubbleBorder: '#343952',
      bubbleInnerBorder: '#b9c3dc', bubbleText: '#1b2541', rippleStroke: '#adcaff',
    },
    locomotion: {
      responseStep: basicSteps.get(assetKey),
      maxSpeedDesktop: 154, maxSpeedMobile: 125, jumpGravity: 1850,
      hideWeight: 0, rollWeight: 0,
    },
    lines: {
      debut: '', tossSeed: '', tossAgain: '', trayFlipBounce: '', trayHardBounce: '',
      traySoftLand: '', bloom: '', sneeze: '', called: '', caught: '',
      teaseGrounded: '嗯？', teaseBusy: '', doubleTapRoll: '', foundHiding: '',
      perchHigh: '', lampOn: '', lampOff: '', windmillSpin: '', dollNudge: '',
      chatSent: [''], chatReply: [''], chatReplyBashful: '', chatReplyWarm: '',
      chatReplyDry: '', familiarTap: '', hidingAgain: '', chase: '', seedEscaped: '',
      seedSlower: '', seedCaught: '', examine: '', butterfly: '',
    },
  }
}

export function listProductionAcrobatAssetKeys(): string[] {
  return Object.values(ACROBAT_THEMES)
    .filter(theme => theme.productionReady)
    .map(theme => theme.assetKey)
}
