# Folio 时光 · 潮汐书局

**作品之夜 · 独立体验**　[单页试玩](build/潮汐书局·作品之夜.html) · [目录入口](build/bookshop/worlds.html) · [实验与复验](../experiments/bookshop-0647/README.md)

打开任一本书。金色书架的《潮汐邮局》在等末班乘客，蓝色书架的唐人街里有张逃走的悬赏单。月窗下仍可进入《月下寻籽》。在港口点击左上提示可以走近线索，再点物件或按 E。栈桥上点灯或按 1、2、3，按 Tab 和回车操作其余按钮。雨巷里点路口或用方向键。Esc 可离开当前挑战。手记和纪念物只存入本机独立的体验档。普通版与试读仍在下方。

[从第七页试读](build/bookshop/index.html?preview=page7) · [六章剧情与制作计划](docs/production/SEASON.md) · [从书局开始试玩](build/潮汐书局.html) · [目录版](build/bookshop/index.html) · [地图、存档与测试](docs/rpg/MAP.md) · [单独练习月下寻籽](build/药屋少女的呢喃·月下寻籽.html)

**第一章《打烊以后，还有船吗？》**　想直接尝试新段落，可以用上方试读入口。你已从药院带回花笺，直接找汐。试读不读写主线存档，刷新即可换一条路。想保存合照，使用正常的书局入口。

你是站在星图地毯上的红围巾还书人。走进正前方月窗下的光圈，或点「药屋少女的呢喃」。猫猫的金籽掉了，先摸摸那只小狗，再去右边的灯笼借火。观察它停在哪里，把纸鸟的光照过去。金籽会跟光走，把它引到青瓷碟上，最后点猫猫。

选「带花笺回书局」，找到汐。她会把花笺夹进书里，月窗下开出一簇小花。中途离开也能从同一书架继续。到左边柜台打开第七页，拖动花笺、点水印或按 E 显出三行旧墨。选好书的去处再确认。

第二夜去白帆港，拿到船票交给船长。外借要点亮引航灯，留书要放流纸船。已交船票的老玩家可直接去栈桥。回店找汐，点营业牌打烊，选「和汐去看海」，按快门留下合照。错过时打开手记也能补拍。唐人街仍能自由探索，三本书都走完再找汐领取馆印。

| 操作 | 键鼠或触屏 |
| --- | --- |
| 移动 | WASD 或方向键，Shift 快跑。点击地面寻路，按住拖动连续行走 |
| 互动 | 走近按 E，或点人物、书架和物品。书厅左上目标支持自动寻路 |
| 纸鸟 | 按 F 或拖动纸鸟。药院内还可按住空格加方向键控光 |
| 返回 | 药院右上角「回书局」或按 B。其他两个世界从南侧光圈返回 |
| 手记与菜单 | 书局内按 J 看手记，Esc 打开指南。右上角喇叭开启声音 |

单文件约 22 MB，可独立离线运行。目录版需要保留整个 `build/bookshop` 文件夹。主线保存在本机 `folio.game.rpg.1`，保留双界旧进度和馆印。不同地址、端口或浏览器可能使用不同的存档。独立练习版不写主线进度。

[药院设计与验收](docs/rain/README.md) · [引擎对照](docs/production/ENGINE.md) · [制作分工](docs/production/WORKFLOW.md)

## 保留的阅读与经营原型

[打开旧账本](build/bookshop/archive.html) · [三夜试营业](docs/design/GAMEPLAY.md) · [玩法验证](docs/design/PLAYTEST.md) · [自由阅读设计](docs/PLAN.md) · [后续接入 Folio](docs/FOLIO.md)

也可以从目录版的菜单进入。未拿到花印时，还可以在书局左侧柜台翻开旧账本。

- **三夜试营业**。每晚从两封信中选一份，带一枚书签去另一本书找回签。第三夜收灯前，亲手配对至少两种、至少留店一单、结余至少 1 币。点「营业簿」看规则与收支。合订前可改选，刷新后点「继续营业」回到原步骤。结账后可任选一位旧友陪你再开三夜。
- **自由阅读**。任选一本书，进入一幕找角色互动。两部作品各获一枚书签后，可以从「回响簿」里读信。支持鼠标、触屏、Tab、Enter 和 Esc。

游戏的 `build/` 目录不纳入 Git。经营与阅读分别使用本机 `folio.game.shop.v1` 和 `folio.game.tidal-bookshop.v1`。禁用存储后仅保留到页面关闭或刷新。

## 开发

在当前 game 目录用 Node 24.13 与 npm 11。此目录有自己的锁文件，不在 Folio 根工作区里。首次安装需要软件源，运行与验收均使用离线数据。

```sh
npm ci --prefix "$PWD" --workspaces=false --ignore-scripts --no-audit --no-fund
npm run verify
open build/bookshop/index.html
```

`npm run verify` 顺序执行类型检查、Node 单元测试、选择路径推演、构建、Chrome 离线交互测试。只更新预览使用 `npm run build`。浏览器测试使用机器已安装的 Chrome，分别输出[第七页与合照](build/chapter/)、[主线截图](build/rpg-screens/)、[书架往返截图](build/bookmark/)、[阅读截图](build/screens/)与[经营截图](build/shop-screens/)。单独执行 `npm run simulate` 会重新生成[推演数据](evidence/three-nights.json)。无须启动 Folio、数据库或任何模型服务。

四图默认使用 Blood + WebAssembly。加载或运行异常会自动转到优化版 TypeScript，当前操作会以相同输入重算。强制选择可在入口后加 `?nav=ts` 或 `?nav=blood`。离线包不需要另带 Wasm 文件。详见[切换与构建](docs/rpg/NAVIGATION.md)和[离线账本恢复对照](docs/rpg/NAVIGATION-P2.md)。

| 扩展点 | 责任 |
| --- | --- |
| [冒险场景](src/rpg/main.ts) | 角色控制、镜头、交互、穿越和独立存档 |
| [地图](src/rpg/maps.ts) 与 [导航](src/navigation/runtime.ts) | 房间、碰撞、角色落点和自动寻路 |
| [冒险任务](src/rpg/story.ts) | 三部作品的主线、交笺盖印和回到书局后的变化 |
| [场景绘制](src/rpg/paint.ts) 与 [纸鸟](src/rpg/companion.ts) | 环境动效、角色遮挡、星灯和跟随 |
| [试营业规则](src/core/shop.ts) | 账本、借期、笔友、回邮、跨期邀请、存档重放 |
| [来信](src/content/requests.ts) 与 [批注](src/content/margins.ts) | 六个心愿、四枚书签、八种装订方向 |
| [经营界面](src/browser/counter.ts) | 挑信、选人、合订、校对、结账和再开门 |
| [作品入口](src/content/portals.json) | 指定作品、分集、场景、番外修订与出场角色，定义动作、回应与回响 |
| [导入器](tools/pack.mjs) | 按明确列出的源文件读取，只取所选一幕的片段和人物，验证关联 |
| [故事规则](src/core/journey.ts) | 允许的跳转、回信解锁、去重与存档恢复 |
| [阅读界面](src/browser/main.ts) | DOM 交互、浏览器存储与静态背景 |
| [场景](src/browser/stage.ts) | Phaser 画布、转场、光点和窗口适配，按需加载 |
| [构建](tools/build.mjs) | 将入口与所需原图复制或打包到本地预览目录 |

三夜试营业只绑定经过验证的两幕，缺少所需角色或场景时只开放自由阅读。为自由阅读增加已支持作品的新场景时，在入口表中新增一项，并在测试里补齐对应验收样例。新增第三部作品还需为导入器登记匹配的资料源与图片。相同作品不同场景共用作品标识，收集同一本书的两枚书签不会误触发跨作品回信。需要让旧书签失效时提升该入口的番外修订号。线上版本可用性不能从这个本地修订号推断。

## 持续试玩

按 [书局目标和当前缺口](docs/rpg/GOALS.md) 选择下一项，复用 [项目技能](.agents/skills/folio-bookshop/SKILL.md) 和 [首玩表](docs/production/FIRST-PLAY.md)。[阿澪对白长按对照](../experiments/bookshop-hold/README.md) 记录同一角色在两个导航引擎下的自动试玩。构建后从本目录执行 `node tests/held-input.mjs` 可单独复查这条路径。

## 内容边界

原创书局封面与 [制作说明](docs/COVER.txt) 在本目录保存。阅读原型的两部作品与药院猫猫的角色图集均从现有仓库只读选取。书厅与药院为新绘制的游戏场景，图集和背景来源见[药院说明](docs/rain/README.md)。离线包独立发布，未接入 Folio 在线书架。当前没有自由对话、战斗、付费、跨端进度或正式内容投放。

`drafts/linear` 保存早期的线性关卡构想。`bench`、`evidence` 和 `art` 内的生产实验脚本及记录属于暂停前的探索，与本次预览、构建和测试完全隔离。不要把这些记录当成这套书局流程的工时或线上用量结论。
