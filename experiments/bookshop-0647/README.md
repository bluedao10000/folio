# BOOK-0647 · 换一本书就换一种判断

P0，lab/bookshop-0647，以 ccc9a9f5 为 A。先看玩家能否自由选择两本书，第一本靠倒影找回乘客，另一本靠预测路线抢先拦截，回馆后能看出两次经历。主要风险是引导键一路代办、重复按键跳过判断、试玩污染旧存档。拒绝三次连续点同一按钮即可完成，拒绝误存、无法重返、强制选书或一条活动覆盖另一条。先用 A 从书架进港、经过阿澪、取票交票，核对其可用操作。B 单独开启作品试读，保持常规入口与原进度。

C1 独立对照。阿澪在先问、先捡、交票及重读时，气泡、对白、朝向和下一目标符合已知事实。

离线 Chrome，固定本机既有依赖。按同一引擎比较目录版和单页的对应路线，原版与候选均在新上下文，保留错误、实测渲染和证据。触控模拟、真机和六人首玩分开记录。

## 试玩

[作品之夜 · 离线单页](../../game/build/潮汐书局·作品之夜.html)　[目录版](../../game/build/bookshop/worlds.html)　[原版 A](../../game/build/0647/A/潮汐书局.html)　[约 60 秒无声实录](../../game/build/0647/作品之夜试玩.mp4)　[本机试玩包](../../game/build/0647/作品之夜·本机试玩包.zip)

首次体验建议先选书，玩到自己愿意停下来的地方，再看下文。视频由 Chrome 实际输入录制，画面包含解法。单页与压缩包都在本机生成。B 最终单页 SHA-256 为 `a8795ccde1b3e8a693337c2c41e9bc4f6ccb55ac5549eca45723b9eef61c0c12`。复建 A、B 见[测量步骤](measure.md)。保留[Blood 会话与代码交接](handoff.md)。

## 这版让玩家做了什么

[原版实走](routes/original.txt)从进港到领票根，点三次指路并确认对白就可问人、拾票、交票。船长讲到水下有人答「到」，玩家从没见过那个人。B 把这次点名交还玩家。指路走到人物或物件附近就停。玩家也能直接点场景，不需要先找阿澪接任务。

| 选书 | 玩家得自己判断什么 | 错了会发生什么 | 回馆看见什么 |
| --- | --- | --- | --- |
| 金色《潮汐邮局》 | 先捡童鞋、先看海面或先问人。三灯只能亮两盏，找出岸上没有的乘客和水里的信，选一座桥还鞋，按邮戳点名 | 第三盏会顶掉最早点亮的灯。放错鞋会漂回，念错只听到回声。可主动问阿澪 | 怀表走到 6:48，阿澪和汐记得渡船已经开走 |
| 蓝色《星际牛仔》原创支线 | 在唐人街选路口，预判金叶飘向、绕伞转向和回头风。三张纸拼出悬赏的真相 | 看见自己与纸片擦肩，留在本轮重试。中途离场不发奖，下次从首轮开始 | 收下铜铃，再进一次会换风向 |
| 月窗下《月下寻籽》 | 保留原有药院体验，充当另一种节奏的对照 | 中途可刷新接续 | 月露花笺与书架上的花 |

[书厅 A](measure/A-hall.jpg) · [书厅 B](measure/B-hall.jpg) · [进港 A](measure/A-harbor.jpg) · [进港 B](measure/B-harbor.jpg) · [走到阿澪身边](measure/B-arrival.jpg) · [倒影](routes/phone-together.png) · [雨巷](routes/phone-chase.png) · [拼好的悬赏单](routes/phone-won.png)

## 与 Neon 的两轮讨论

通过 agy 调用 gemini-4-neon-high，只提供关卡文字。Neon 参与规则设计和反例评审，未读仓库或执行浏览器验收。

1. [初稿](neon/prompt.txt)和[建议](neon/reply.txt)。采纳同时照出乘客和信、核对票号。把「水面下有人答到」做成能改变时钟和船的位置的操作。追逐关沿用提前截击的想法，实际线索来自风中的金叶。
2. [复审问题](neon/review.txt)和[反例](neon/response.txt)。若只有亮对两盏灯才出现放鞋按钮，逐个开灯就能让界面宣布答案。取消这道提示，拿到鞋后随时能试。保留每次新档从三种布局抽一种，同一存档里出错不换位，便于回看证据。登船后再点名。

### 不读线索也能通关

为了检验 Neon 的担心，另写了一条[盲试路线](../../game/tests/books-blind.mjs)。它知道入口、鞋在长椅上、各按钮的用途和先后阶段。进入挑战后，只根据按钮是否出现决定继续或重试，完全忽略画面、对白、辅助文本、正确方向、票号和存档。两次都从新档正常走进作品。

- [Blood 实录数据](routes/blind-blood.json)和[TS 实录数据](routes/blind-ts.json)碰巧抽中同一布局，分别完成了两个挑战。两次没有覆盖另外两种随机布局。
- 白帆港先亮西、中灯，依次尝试把鞋放在两座亮灯的桥上。没出现名册就再开下一盏灯，换一对桥继续试。名册出现后从左往右依次点。**两次都是 18 次栈桥点击后离港**，包括 4 次调灯、6 次拿鞋、6 次选桥和 2 次点名，不计进港、拾鞋和离场。
- 唐人街每轮都从左、上、右依次选，出现重试才换下一个路口。**6 次选路，另加 3 次重试，就能带走铜铃**。计数不含进馆与收下奖励。
- 在 game 下分别运行 `node tests/books-blind.mjs` 和 `FOLIO_TEST_NAV=ts node tests/books-blind.mjs`。这条探索脚本只记录表现，不纳入 verify。未来让盲试失效是允许的。

**结论**　重复点一个位置过不了港口，会轮流试选项就有机会。两轮通关不代表真人会这样做，更不能证明关卡有趣。下一步停在 [6 人首玩](first-play.md)这一关。看玩家能否说出自己观察到的证据并据此行动，以及是否有 4 人主动翻开第二本并开始操作。

若首玩主要靠猜，优先在白帆港试一处改动。让孩子在水下走两步，留下从亮灯处通往另一座桥的湿脚印。观察玩家是否顺着脚印把鞋放到终点，能否说出自己为什么改选。唐人街则尝试将第二轮金叶的尾迹截在伞边，只让伞沿的雨滴显示出风向。这样才能看出玩家会不会用新线索预判。两项都是后续假设，暂不扩关，也不靠惩罚误操作提高难度。

## 兼容与回退

沿用 Phaser 4.3、TypeScript、Playwright 和项目现有图片。两段新挑战在当前游戏循环里绘制 Canvas 2D 场景，离场后交还控制。寻路默认 Blood Wasm，保留 TS 回退。没有增加依赖或外部素材请求。

- A 固定在 ccc9a9f5。当前分支常规入口仍是主线，包含 [C1 阿澪的记忆和朝向修复](mio.md)，第七页试读入口保留。旧档使用 folio.game.rpg.1。
- B 在独立提交 94a09e5e 构建 worlds.html，使用 folio.game.worlds.1。港口记住布局、灯位、童鞋、登船和离港。书厅手记记录两次经历。原版与 B 在同一来源 [A → B → A → B 实走](routes/http.json) 后，A 先问阿澪、B 先捡鞋，两个真实存档均逐字恢复。需要原样回退时使用 A。
- C1 版本 b68efa41 独立 A/B 的 30 个观察点中，原版每个引擎有 18 次不一致，修复后两引擎各 30/30。[原速对照](mio/AB.mp4)只涉及主线，未将立绘编辑器试验引入 B。
- [M1 桌面实测](measure.md)只覆盖共同路线。单页 21,859,399 → 21,898,589 B。最终 5 对离线首个可走帧中位数 308.5 → 311.2 ms，重载 202.0 → 204.2 ms。两边行走帧间隔 P95 都是 16.7 ms，超过 2T 各 0 次，JS 堆采样峰值中位数均为 54.17 MiB。不能用这些数据推断真机、完整进程内存、追逐时的性能或留存提升。

### 阿澪的第一眼

第一版带路把玩家送到距离阿澪约 37 个地图单位的位置，两人[部分重叠](measure/B-arrival-v1.jpg)。对白刚打开时，[左侧肖像框还是空的](measure/B-mio-early.jpg)，头像出来又把第一行文字往右挤。以交谈按钮已经可用为准停下，并在走进港口时解码本地头像，预留固定位置。[更改后](measure/B-mio.jpg)玩家和阿澪相隔约 93 个地图单位，实际能点开对白。目录 1 局和单页 5 局在对白打开后的第一个动画帧回调中均已读到 1024 像素的图片，显示宽度为 65 像素。

## 验收和可复现的失败

以下为 2026-12-29 本机实跑。命令默认在 game 目录执行。构建、全量日志和影片保留在本机 build/0647 下。

| 场景 | 实跑与结果 | 证据 |
| --- | --- | --- |
| Folio 仓库 | 根目录 npm run check，首次 Reader 恢复章节等待请求超时，单独 npm run test:journey:reader 和完整重跑通过，Reader 3/3 | [首次](../../game/build/0647/root-check.log) · [重跑](../../game/build/0647/root2.log) |
| 游戏原有主线、旧店、雨巷及新章节 | 首轮 npm run verify 退出 0，启动时规则 84/84。补齐六项航次规则，修正触区、纸鸟、停步与肖像，最终重跑 npm run verify 退出 0。npm run check 通过，npm test 90/90，无跳过，Blood 专项随整套执行，TS 另跑 [npm run test:books](../../game/build/0647/ts-v2.log) 和 [阿澪 30/30](../../game/build/0647/ts-mio-v2.log) | [首轮](../../game/build/0647/verify.log) · [最终包](../../game/build/0647/verify-v2.log) |
| 导航及存档 | npm run test:nav:offline 46/46，npm run test:ledger 30/30 | [离线](../../game/build/0647/offline-v2.log) · [恢复](../../game/build/0647/ledger-v2.log) |
| BOOK-0647 | node tests/worlds.mjs，两引擎分别实走桌面 1280×760、模拟触控 390×844 单页、844×390 横屏减少动态效果，覆盖两种顺序、错放、错号、刷新、追丢和重玩 | [Blood](routes/blood.json) · [TS](routes/ts.json) |
| BOOK-INPUT | node tests/books-input.mjs，两引擎 1366×850 与 320×568，覆盖实物点击、重复按键、退出、刷新 | [Blood](routes/input-blood.json) · [TS](routes/input-ts.json) · [小屏](routes/320-lights.png) |
| BOOK-COURT | node tests/books-court.mjs，两引擎均通过点满三颗星后再放纸鸟、药院中断、继续、归馆和存档隔离 | [失败](../../game/build/0647/court-before.log) · [修复后](../../game/build/0647/court-after.log) |
| BOOK-HTTP | node tests/books-http.mjs，同源两入口连续四次切换，以默认 Blood 运行。窄屏时未打听过的长椅在屏幕外，脚本实点地面绕过木箱向东走，等物件进入视野再点 | [结果](routes/http.json) |

发现并修正的反例包括窄屏[船长被遮住](routes/covered.png)导致点他却进栈桥，[修复后](routes/phone-after-shoes.png)检查按钮中心的实际命中元素。宽屏直接点左鞋漏接，栈桥渐变遮罩截走画面点按。三颗星后纸鸟原想找作品版不存在的宝箱，现指向未读的书。原有大船还在背景里，船长对白说明离港的是外港小渡船，尚需观察玩家能否分清两船。

首轮 TS 脚本还曾在找到两条线索后又打开第三盏灯，挤掉了第一条线索。修正脚本为看到两条线索即停，保留第三盏挤掉首灯、错放鞋和错号不通关的断言。自动化读的是按钮可访问文本，不证明人能看出水面图像或根据风迹推断路线。

```sh
cd game
npm run verify
npm run test:nav:offline
npm run test:ledger
for nav in blood ts; do
  FOLIO_TEST_NAV=$nav npm run test:books
  FOLIO_TEST_NAV=$nav node tests/mio-memory.mjs
done
```

复验同源存档时，先按[测量步骤](measure.md)准备 A、B，在 game 目录执行下列命令。使用单独目录，只向本机开放这两页。另一终端在 game 下运行 `node tests/books-http.mjs`。

```sh
mkdir -p build/0647/play
cp build/0647/A/潮汐书局.html build/0647/play/original.html
cp build/潮汐书局·作品之夜.html build/0647/play/index.html
python3 -m http.server 6478 --bind 127.0.0.1 --directory build/0647/play
```
