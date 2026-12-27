import type { Leaf } from './margins.ts'

export type Service = 'lend' | 'stay'
export type Request = {
  title: string
  wish: string
  pair: Leaf
  after: string
}

export const terms = {
  lend: { name: '外借', income: 4, rule: '两签借走一夜。明夜复用，首签 2 币，回签 1 币。' },
  stay: { name: '留店', income: 1, rule: '收签人成为笔友，可帮你换搭档或免一次拓印费。' }
} as const

export const requests: readonly Record<Service, Request>[] = [
  {
    lend: {
      title: '跑散的两个人', pair: ['mio', 'ein'],
      wish: '借我一截旧缆绳吧。趁雨还没冲走石板上的脚印，我想把分开的两条路系回去。',
      after: '客人拉了拉绳子。路的另一端，有人也轻轻拉了一下。'
    },
    stay: {
      title: '水镜里的名字', pair: ['captain', 'spike'],
      wish: '名单上最后一个名字，一直没人应。请再念一遍，这次朝水面上那张反过来的脸。',
      after: '水里的人第一次答了「到」。客人把椅子挪近了一点。'
    }
  },
  {
    lend: {
      title: '最后一位乘客', pair: ['captain', 'ein'],
      wish: '不要急着开船。请给迟到的人留个位置，看那行沾着泥的足印通向哪里。',
      after: '一串泥点在空座位前停住了。客人终于放下行李。'
    },
    stay: {
      title: '反面拆开的信', pair: ['mio', 'spike'],
      wish: '父亲留下的信永远解不开。要是能在玻璃里看一次，他是怎么打那个结的……',
      after: '客人照着镜子松开了丝带。第一行是父亲写的「展信安」。'
    }
  },
  {
    lend: {
      title: '倒读花名册', pair: ['captain', 'spike'],
      wish: '我总排在末尾。能借给我一本倒过来读的点名册，让第一个被叫到的人变成我吗？',
      after: '当第一个名字响起，门外那个等了很久的人摘下帽子。'
    },
    stay: {
      title: '雨里的归路', pair: ['mio', 'ein'],
      wish: '那双鞋总往雨里跑。把鞋带系牢些，再把回家的每一步都留在纸上，好吗？',
      after: '客人把书放在最低的一格。门开了，一双小靴子跳了进来。'
    }
  }
]
