# RPG-HOLD · 让阿澪说完

关联 [目标](../../game/docs/rpg/GOALS.md) C1、S1、X1。基线 1d2e6f9c，实验分支 lab/bookshop-mio-agency。既有线索来自 fa12d425 的 RPG-HOLD。它使用不同地图、立绘和存档，结论需在当前版本复验。

## 事先约定

玩家按住目标键去向阿澪问路，要读到她的请求，自己决定是否找票。最坏的失败是没有新意图就跳过对白、永久取票。比带票后头顶仍说票被风吹跑、汐重复接花动作优先，因为它直接改变后续相遇和存档。手柄和新立绘不在本轮范围。

假设是焦点从目标按钮转到对白再返回，忽略 repeat 仍会让浏览器激活按钮。仅取消重复激活应能阻止误领。A 必须重现，B 松开后仍见阿澪，已问、未拿、未交。重新按只关闭，再选才拿票。带票回访长按空格也应保留对白。旧账本链接、手记、重载、触屏和两种导航均需正常。只要出现误存、阻断正常操作或现有游戏回归失败，查因或撤回输入改动。观察包体、帧间隔和响应，不声称加速。两组用同一台机器、同一 Chrome、隔离离线新档和 npm run build。只在同一引擎内比较。

## 证据与判断

2026-12-29，在 Apple M5、macOS 27.2.1、Chrome 159.0.8154.113、Node 24.13.0 上运行。A 是当前主线 1d2e6f9c，B 是 166b128c。两次 `cd game && npm run build` 均使用原有锁文件、Phaser 4.3 Canvas、原图与剧情。唯一运行时变量是 [main.ts](../../game/src/rpg/main.ts) 的五行按键保护。既有按键处理忽略重复事件，浏览器仍会在获得焦点的按钮上执行默认动作。B 在处理弹窗之前取消游戏按钮上重复 Enter、数字键盘 Enter 和空格的默认动作。未改导航、渲染器、存档格式或自动行走。

| 玩家行为 | A | B |
|---|---|---|
| Tab 选目标，按下 Enter 走近 | 阿澪求助，焦点在继续 | 同左 |
| 不松开，再发按下事件 | 对白关闭，焦点回到目标 | 仍是阿澪，未拿票 |
| 又一次重复后松开 | 走到渔网，显示「风里的纸片」，已拿票 | 保持求助，已问、未取、未交 |
| 此时重载单页 | 指向船长 | 指向渔网 |
| 新按一次后停手 2.5 秒，再按一次 | 初次长按已改变进度 | 原地等待，第二次明确操作才拿票 |
| 拿票后回访，近身按住空格再放开 | 关闭 | 仍在对话 |
| 键盘开旧账本、手记，正常拿票后重载 | 均可操作，目标为船长 | 同左 |

[前后录屏，左 A 右 B](evidence/AB.mp4) · [A 截图](evidence/A.jpg) · [B 截图](evidence/B.jpg) · [单页重载和构建摘要](evidence/film.json) · [数字键盘](evidence/keypad.json)

目录版 1366 × 850，离线独立 Chrome 上下文。使用真实按钮焦点、键盘事件和页面存档。在同一次按下与释放间显式发送两次重复按下，不模拟操作系统的具体连发频率。四份记录均检查了关键步骤的实际引擎。[Blood A](evidence/blood-baseline.json) / [Blood B](evidence/blood-candidate.json) · [TS A](evidence/ts-baseline.json) / [TS B](evidence/ts-candidate.json)。单页视频用默认 Blood，按下后等显示阿澪，再等 850 ms 和 120 ms 分别发送连发，释放 2.5 秒后截图并刷新。两边独立录制、原速并排，非帧同步。测试存档与真实玩家档案隔离。

## 如何复验

从仓库根目录运行。先按 [书局说明](../../game/README.md) 装好 game 的锁定依赖。以下复建 A 的方法把旧版解到单独目录，不影响当前编辑；使用同一份 apps 美术与剧情，若以后该目录变化须同时固定资源版本、核对单页散列。

```sh
set -e
base=$(mktemp -d)
git archive 1d2e6f9c game | tar -x -C "$base"
ln -s "$PWD/apps" "$base/apps"
ln -s "$PWD/game/node_modules" "$base/game/node_modules"
(cd "$base/game" && npm run build)
cd game
mkdir -p build/hold-ab/A
cp -R "$base/game/build/bookshop" build/hold-ab/A/
cp "$base/game/build/潮汐书局.html" build/hold-ab/A/
npm run build
for nav in blood ts
do
  FOLIO_TEST_NAV=$nav node tests/held-input.mjs --baseline
  FOLIO_TEST_NAV=$nav node tests/held-input.mjs
done
node bench/hold-revisit.mjs
node bench/hold.mjs measure
export PLAYWRIGHT_BROWSERS_PATH="$PWD/build/hold-ab/pw"
node node_modules/playwright-core/cli.js install ffmpeg
node bench/hold.mjs film
HOLD_KEY=NumpadEnter node bench/hold.mjs film
```

原版用例以复现指定故障为成功。候选版通过标准独立固定，在 `npm run rpg` 中持续运行。目录证据输出在 game/build/held-input，单页在 game/build/hold-ab。重放影片各自的 A.webm 和 B.webm 即可。Git 仅保存实验数据、代表帧和并排录屏。

## 失败记录与方法修正

- 移植旧测试时第一次沿用了实验路径，找不到 A。改用本次基线目录。随后旧账本的返回链接使指定 TS 恢复成默认 Blood，引擎断言检出错组。两组都在返回后重新进入指定引擎，通过断言后重跑。旧入口的参数传递未改动。
- 系统 FFmpeg 缺动态库，首次未能写出录屏。用本地隔离安装的 Playwright FFmpeg 重录两组。另在合成命令中临时指向已安装的 x265 4.1 库，未改系统配置。
- 探查下一题时，窄屏港口起点的票在视野外，直接点其隐藏按钮超时。没有强制点击。保留这条未验证路线，另观测先问再捡。两种顺序不可互相代替。

## 独立评审和下一轮

本轮 gpt-6.3-astra 做原则与方案设计，gpt-6.2-sol 实现运行时，另一名 gpt-6.3-astra 独立终审。终审先看需求和 A，再核对 B 的引擎、状态、截图和包摘要。评审建议在明确操作之间加入停手观察，已补入 [RPG-HOLD](../../game/tests/held-input.mjs)，两组 B 均在 2.5 秒后保持原地、无对白、未领票。没有依赖新框架，局部回退只需恢复 main.ts 的按键保护前版本，保留测试作为失败见证。没有更改存档结构。

[下一题 C1](../../game/docs/rpg/GOALS.md) 来自 [窄屏回访](../../game/bench/hold-revisit.mjs)。默认 Blood 单页，390 × 844，模拟触屏。先问、捡票、再点阿澪。[回答截图](evidence/reply.jpg) 里她说「你找到了！」，关闭后 [近身气泡](evidence/idle.jpg) 却是「那张票被风吹跑了…」。[同一局状态](evidence/revisit.json) 显示票在手、未交。正式对白检查 ticket 和 sailed，气泡只看 sailed。下一轮先验证让短句读取同一剧情事实能否消除矛盾。两种取票顺序都要覆盖持票、重载、交票并重访，减动时保留原有静态体验。这个问题比继续润色动作更优先，因为人物刚确认过的事实不应立刻失效。它不属于本轮键盘改动。

## 性能观察与边界

[原始计时](evidence/measure.json) 可从根目录运行 `node experiments/bookshop-hold/summarize.mjs` 汇总，传入新报告路径时同时核对固定构建散列。[目录文件](evidence/assets.json) 只有 adventure.js 变化，JS 合计 3,467,213 → 3,467,341 B，图像仍是 18,794,440 B。

| 桌面 Chrome 模拟 390 × 844 触屏，默认 Blood | A | B |
|---|---:|---:|
| 单页字节 | 21,859,271 | 21,859,399 |
| 导航开始至 rAF 首见角色坐标，中位数 ms | 308.8 | 307.5 |
| 书厅到阿澪，帧间隔样本 | 955 | 956 |
| 回调间隔 P50 / P95，ms | 16.7 / 16.8 | 16.7 / 16.7 |
| 按下继续到 rAF 读到对白关闭，中位数 / 最大值 ms | 63.2 / 66.6 | 49.4 / 65.5 |
| 行走期间 JS 堆采样最大值的中位数 MiB | 68.9 | 48.1 |

测量时暂停其他回归，关闭截图和录屏。按 AB、BA、AB、BA、AB 顺序同浏览器各开五个全新上下文，不刷新系统文件缓存。每次点击港口入口与目标、听阿澪说话、点继续、主动取票。每组汇总帧间隔按最近秩计算，其他指标每局一值。首见坐标与 DOM 关闭是可观测代理，不能等同于实际显示。performance.memory 受量化、GC 和进程共享影响，未测进程峰值。五次触控也不足以建立延迟分布。输入防护未改变渲染、分配策略和触屏处理，不把差值解释为性能提升。

iPhone 15 在 Xcode 中离线，Safari WebDriver 指定实体 iOS 手机后返回 device is locked。[历史 iPhone 结果](../../game/docs/rpg/NAVIGATION-P1.md) 只支持导航实验。本机 vPhone Launchpad 的 vm list 为空，vm start vphone 返回 No machine named vphone was found，旧设备目录已不存在。未新建虚拟机。目标手机本轮的刷新、加载、内存、触控和画面表现均未验证。未招募真人，不能断言角色更讨喜或留存提高。

## 验收记录

| ID | 实际命令 | 结果与证据 |
|---|---|---|
| Folio / WEB-01 至 WEB-06 | 仓库根目录 `npm run check` | [根目录检查摘要](evidence/root-check.txt)。独立临时 PostgreSQL 和 Chrome，静态 8 项、Node 85 项、Go 24 项及 14 个子用例、Web 6 条、Reader 3 条通过。[改动后复跑](evidence/root-final.txt) 也通过。仓库检查不覆盖独立 game 包 |
| NAV-01、NAV-02、RPG-HOLD | game/ 运行 `npm run verify` | [正式游戏回归](evidence/verify.txt)。84 项零失败、零跳过，模拟、构建和浏览器旅程通过。桌面走外借点灯，模拟触屏走留书放船，包含旧档、试读、打烊和照片。并未穷举设备与分支的笛卡尔积 |
| NAV-02、RPG-HOLD | `npm run test:nav:ts` | [TS 强制执行](evidence/ts.txt) 通过。[单页 TS 复验](evidence/ts-film.json) 也保留了渔网目标。复现命令为 `FOLIO_TEST_NAV=ts node bench/hold.mjs film` |
| SAVE-01 | `npm run test:ledger` | [恢复测试](evidence/ledger.json) 两种包、三种引擎参数、五种持久存储情况共 30/30 |
| NAV-03 | `npm run test:nav:offline` | [四入口离线](evidence/offline.json) 46/46，34 组预期回退，意外错误 0。仅将日志中本机绝对路径替换为相对项目位置 |

[退出状态](evidence/status.txt)。三个新技能与继承的 folio-bookshop 均通过 skill-creator 的 quick_validate.py。独立评审按技能找到持票气泡的反例，之后已在真实页面复现。保留 166b128c 的局部修复，仅在实验分支交付。C1 局部通过，未把回归成功记作真人体验达标。
