// Offsets are relative to the starting foot, towards the free side of the stage.
// Returning to zero retraces the step without accumulating drift across taps.
type Beat =
  | { ms: number; to: number }
  | { ms: number; pose: 'look' | 'away' | 'shy' | 'blink' }

export type Sequence = readonly [Beat, ...Beat[]]

export type CharacterReaction = {
  setting: 'study' | 'court' | 'arcade' | 'observatory'
  label: string
  icon: string
  color: string
  effect: 'stamp' | 'ring' | 'splash' | 'turn' | 'float' | 'scan'
  touch: readonly [string, string]
  lines: readonly [string, string]
  tap: Sequence
  listen: Sequence
  acknowledge: Sequence
  approach?: Sequence
}

const step = (to: number, ms: number): Beat => ({ to, ms })
const look = (ms: number): Beat => ({ pose: 'look', ms })
const away = (ms: number): Beat => ({ pose: 'away', ms })
const blink = (ms: number): Beat => ({ pose: 'blink', ms })
const shy = (ms: number): Beat => ({ pose: 'shy', ms })

// Keep these keyed by editorial identity. A translated name, a cast alias or a
// matching slug in another work must never be enough to borrow a reaction.
export const characterReactions: ReadonlyMap<string, CharacterReaction> = new Map([
  ['seitokai-ana-tv-2026/hisako', {
    setting: 'study', label: '递申请', color: '#ffa89a', effect: 'stamp',
    icon: 'M9 13V10C9 8 7 8 7 6a5 4 0 1 1 10 0c0 2-2 2-2 4v3M4 17v-2q0-2 2-2h12q2 0 2 2v2H4ZM5 21h14',
    lines: ['先签上你的名字。', '这张……是私事？'], touch: ['嗯，哪件事？', '叫寿子也行。'],
    tap: [look(220), away(310), look(460)], listen: [away(940)],
    acknowledge: [away(340), look(570)], approach: [step(14, 310), look(450)],
  }],
  ['dark-summoner-on-air-2026/roni', {
    setting: 'arcade', label: '摇铜铃', color: '#ffe1a0', effect: 'ring',
    icon: 'M5 17q2-2 2-7a5 5 0 0 1 10 0q0 5 2 7ZM10 20q2 3 4 0M12 3V2M2 11q0-4 2-6m16 0q2 2 2 6',
    lines: ['轻些，祈祷还没完。', '……替你也祈个福？'], touch: ['我站得太近了？', '我退半步就是。'],
    tap: [shy(180), step(28, 380), look(220), step(0, 440)],
    listen: [step(42, 470), look(240), step(0, 470)], acknowledge: [look(260), away(270), look(380)],
  }],
  ['ranma-half-s3-2026/ranma', {
    setting: 'court', label: '晃水壶', color: '#85dcff', effect: 'splash',
    icon: 'M5 9h11l2 9q0 2-2 2H5q-2 0-2-2ZM6 9a4.5 6 0 0 1 9 0M17 12l4-4 1 3-4 5M8 12h5',
    lines: ['喂！那是冷水吧？', '还来？泼不着！'], touch: ['差点就碰着了。', '谁躲了？这是身法！'],
    tap: [shy(120), step(62, 230), away(600)], listen: [step(42, 230), away(340)],
    acknowledge: [away(150), look(310)],
  }],
  ['seitokai-ana-tv-2026/arisu', {
    setting: 'study', label: '核票据', color: '#98e2d8', effect: 'scan',
    icon: 'M6 2h12q2 0 2 2v16q0 2-2 2H6q-2 0-2-2V4q0-2 2-2ZM8 6h8v3H8ZM8 13h.2m3.8 0h.2m3.8 0h.2M8 17h.2m3.8 0h.2m3.8 0h.2',
    lines: ['先看小数点。', '等等，再核一遍。'], touch: ['我数到哪儿了？', '……从头算吧。'],
    tap: [step(21, 270), away(230), step(34, 210), look(320)],
    listen: [step(14, 220), look(210), step(24, 170)], acknowledge: [blink(110), look(180), blink(100), look(280)],
  }],
  ['seitokai-ana-tv-2026/komaro', {
    setting: 'study', label: '递掸子', color: '#ffcc8c', effect: 'float',
    icon: 'M3 21l8-8M9 11c-6-7 4-8 6-5 2-6 10-1 5 4 4 4-2 9-6 6L9 11Zm4 0 4-4m-6 7-2 2',
    lines: ['我来！先扫哪儿？', '还有？一块儿给我！'], touch: ['到我了吗？', '我早就准备好了！'],
    tap: [step(64, 310), shy(230), step(43, 210), look(300)],
    listen: [step(54, 270), look(130), step(39, 220)], acknowledge: [look(140), blink(120), look(520)],
  }],
  ['ranma-half-s3-2026/ryoga', {
    setting: 'court', label: '指方向', color: '#ffcf69', effect: 'turn',
    icon: 'M21 13a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM10 3V2h4v1M16 8l-2.5 6.5L8 18l2.5-6.5Z',
    lines: ['我才没迷路！', '……你走前面。'], touch: ['有话就当面说！', '我、我又没紧张！'],
    tap: [step(68, 420), look(340), away(260), look(360)],
    listen: [step(63, 480), look(540)], acknowledge: [look(330), away(360), look(190)],
  }],
  ['dark-summoner-on-air-2026/amona', {
    setting: 'arcade', label: '画法阵', color: '#d6b5ff', effect: 'turn',
    icon: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 5l6.5 11h-13ZM8 10h8l-4 7Z',
    lines: ['这回换你召唤我？', '用不着念咒啦。'], touch: ['有话靠近点说。', '还要我再近一点？'],
    tap: [look(140), step(55, 330), shy(760)],
    listen: [step(51, 330), look(680)], acknowledge: [away(140), look(720)],
  }],
  ['fx-fighter-kurumi-tv-2026/kurumi', {
    setting: 'study', label: '看走势', color: '#ffc0d1', effect: 'scan',
    icon: 'M3 4v16h18M5 15l5-7 4 4 6-8M15 4h5v5',
    lines: ['刚才那一跳……', '先让我喘口气。'], touch: ['吓我一跳！', '这次我不看了……'],
    tap: [shy(250), away(300), look(150), away(520)],
    listen: [step(18, 150), away(380), look(180)], acknowledge: [look(170), away(510)],
  }],
  ['nia-liston-tv-2026/nia', {
    setting: 'court', label: '请过招', color: '#ffdba8', effect: 'ring',
    icon: 'M3 9h14v3q0 6-7 6t-7-6ZM17 10h2q5 0 1 5h-3M2 21h18M7 6q-2-2 0-4m5 4q-2-2 0-4',
    lines: ['点到为止，如何？', '这次不必让着我。'], touch: ['要开拍了吗？', '那我收着点力。'],
    tap: [look(350), step(50, 210), step(20, 280), look(460)],
    listen: [look(330), step(35, 190), look(380)], acknowledge: [look(500), blink(150), look(350)],
  }],
  ['sekamajo-tv-2026/rona', {
    setting: 'observatory', label: '找线索', color: '#9ed9ff', effect: 'scan',
    icon: 'M2 8q9-10 20 0M5 11q5-6 12-2M8 14l1-1M12 11l9 4-4 1 3 4-2 1-3-4-2 3Z',
    lines: ['换个词查查？', '咦，还有下一页。'], touch: ['等我看完这一行。', '你也想瞧瞧？'],
    tap: [step(40, 370), look(240), step(0, 360), away(270)],
    listen: [step(29, 360), away(270), step(7, 270)], acknowledge: [away(300), blink(150), look(300)],
  }],
  ['reborn-as-space-mercenary-tv-2026/hiro', {
    setting: 'observatory', label: '下委托', color: '#82def7', effect: 'float',
    icon: 'M12 2l9 17-9-4-9 4ZM12 8v7M9 19l-1 3m7-3 1 3',
    lines: ['先说好，报酬另算。', '目的地报一下。'], touch: ['船长在呢。', '别碰操纵杆啊。'],
    tap: [away(210), step(38, 350), step(25, 210), look(300)],
    listen: [away(180), step(27, 270), look(240), step(17, 170)], acknowledge: [blink(140), look(460)],
  }],
  ['reincarnated-as-a-sword-s2-2026/fran', {
    setting: 'arcade', label: '端咖喱', color: '#ffbd78', effect: 'float',
    icon: 'M2 11h20q-1 8-10 8T2 11ZM8 21h8M15 11l3-5c0-4 6-5 4-1l-4 2M6 8Q4 6 6 4m4 4q-2-2 0-5',
    lines: ['咖喱。我的？', '再来一碗。'], touch: ['有动静？', '嘘。听。'],
    tap: [look(170), step(62, 260), look(280), step(74, 200)],
    listen: [look(240), step(42, 290), look(430)], acknowledge: [away(240), look(600)],
  }],
  ['wild-last-boss-appeared-s2-2026/luphas', {
    setting: 'arcade', label: '拾黑羽', color: '#c9beff', effect: 'float',
    icon: 'M3 21 16 8M6 18Q4 5 21 2l-1 7-5 3h4q-3 6-13 6Z',
    lines: ['替我收着吧。', '一根就够了。'], touch: ['何事？', '不必拘礼。'],
    tap: [away(390), look(430), step(19, 440)],
    listen: [away(460), step(26, 570)], acknowledge: [away(470), look(580)],
  }],
  ['ramparts-of-ice-s2-2026/miki', {
    setting: 'study', label: '递纸条', color: '#ffbfcb', effect: 'float',
    icon: 'M3 6l18-3v12l-6 5-12 1ZM3 6l10 7 8-10M15 20v-5h6',
    lines: ['要我现在就看吗？', '那……换我写了。'], touch: ['啊，怎么啦？', '我在想怎么开口。'],
    tap: [away(380), shy(600), step(14, 330)],
    listen: [away(420), look(320), step(16, 320)], acknowledge: [away(610), look(450)],
  }],
  ['toaru-item-tv-2026/mugino', {
    setting: 'observatory', label: '报情况', color: '#8cf0cd', effect: 'stamp',
    icon: 'M4 3h16v11l-8 7-8-7ZM8 7l4 3 4-3M8 12l4 3 4-3',
    lines: ['挑重点说。', '位置，人数。'], touch: ['有事直说。', '别拿手指我。'],
    tap: [step(32, 160), look(570)], listen: [step(28, 170), look(440)], acknowledge: [look(230), blink(90), look(360)],
  }],
  ['horemajo-tv-2026/rose', {
    setting: 'arcade', label: '敲敲门', color: '#f0bddf', effect: 'ring',
    icon: 'M6 6V3h12v3M9 8a3 3 0 1 1 6 0 3 3 0 1 1-6 0ZM8 9a7 7 0 1 0 8 0M10 18h4',
    lines: ['谁、谁呀？', '等我擦擦手。'], touch: ['小心，别碰瓶口。', '还好，没洒。'],
    tap: [shy(270), step(28, 220), away(350), step(0, 390)],
    listen: [step(19, 210), away(220), step(4, 350)], acknowledge: [look(160), away(420), look(410)],
  }],
  ['romelia-war-chronicle-tv-2026/romelia', {
    setting: 'arcade', label: '点物资', color: '#f6d28f', effect: 'stamp',
    icon: 'M3 7l9-4 9 4v10l-9 5-9-5ZM3 7l9 5 9-5M12 12v10M7 5l10 5v4',
    lines: ['补给那页给我。', '这份我也看看。'], touch: ['请稍等片刻。', '嗯，该歇一歇了。'],
    tap: [step(26, 310), away(290), step(58, 340), look(300)],
    listen: [step(22, 320), look(180), step(52, 370)], acknowledge: [look(390), blink(150), look(460)],
  }],
  ['magical-explorer-tv-2026/kosuke', {
    setting: 'arcade', label: '解个谜', color: '#a9ccff', effect: 'turn',
    icon: 'M3 3h18v18H3ZM9 3v18m6-18v18M3 9h18M3 15h18M11 12h2',
    lines: ['先看题里的用词。', '等等，有隐藏条件？'], touch: ['让我试条近路。', '好吧，绕回来了。'],
    tap: [step(24, 230), look(180), step(0, 190), step(49, 300)],
    listen: [step(31, 290), away(180), step(11, 190), step(35, 230)], acknowledge: [away(200), look(250), blink(130), look(290)],
  }],
])
