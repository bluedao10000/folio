# 四图寻路 P1 验收记录

2026-12-28，本地构建。默认启用 B（优化版 TypeScript），只有显式传入 `?nav=blood` 才加载 C（Blood + WebAssembly）。[切换及复测方法](NAVIGATION.md)。

## NAV-04 · iPhone 15 实测

物理 iPhone 15，iOS 27.2.1，Safari 27.2。通过 USB 连接的 Safari WebDriver 明确指定 `safari:useSimulator=false`。两套独立的正式导航模块按默认和 Blood 参数初始化，使用同一份预编译 Wasm。先用 473 组输入逐项核对原版路径、可走性、滑动首步和 60 步终点，随后交替顺序跑 5 轮。计时包含寻路、JS 与 Wasm 的交互及路径读回。

| 指标 | B | C |
| --- | ---: | ---: |
| 每轮 1,460 次寻路的中位耗时 | 520 ms | 344 ms |
| 五轮原始耗时（ms） | 520、517、520、529、535 | 346、344、344、347、344 |
| 书局 434 次 | 98 ms | 73 ms |
| 白帆港 386 次 | 169 ms | 120 ms |
| 唐人街 376 次 | 143 ms | 95 ms |
| 药院 264 次 | 111 ms | 57 ms |
| 216 个障碍目标的单次耗时 P95 | 2 ms | 1.5 ms |
| 28,380 次滑动的中位耗时 | 5 ms | 4 ms |
| 本次引擎初始化观测值 | 1 ms | 4 ms |

分图与整轮独立取中位数。每个障碍目标一次计时执行两次搜索，其他目标四次，除以次数后对每个目标取五轮中位数，最后计算 P95。Safari 计时量化明显，短操作按整批解读。初始化只测一次，B 在首次调用时分配工作区，未清空浏览器编译缓存。

C 的整批寻路耗时减少 **33.8%**。修补 WebAssembly API 访问异常前的独立一轮测量为 545 和 345 ms。两轮的 Wasm 文件相同。相同负载下 B 的障碍 P95 也只有 2 ms，支持保留 B 默认值。结果限于该设备的导航计算，未测整帧 FPS、点击到画面的端到端延迟或手机进程峰值内存。

同一负载在 Apple M5、macOS 27.2.1、Chrome 159 无头模式下，整批中位耗时为 B 387.2 ms、C 174.8 ms，障碍目标 P95 分别为 1.70 和 0.75 ms。桌面测试在其他浏览器回归任务结束后执行。

## NAV-01 · 行为一致性

使用 `git archive 7e1906ef game/src game/package.json` 提取接入前的游戏，将旧版场景、地图、通用寻路与正式 B、C 做独立对照。常规 Node 测试另保留旧地图的逐像素摘要，防止两端一起改错。

| 校验 | 每套引擎的样本 | 与原版差异 |
| --- | ---: | ---: |
| 四图全部整数像素及 36 个小数或边界点 | 6,291,492 | 0 |
| 完整路线 | 769 | 0 |
| 路段与滑动 | 895 段、3,406 次滑动 | 0 |
| 药院三个种子的剧情回放 | 395、439、426 帧 | 0 |

原版将路线中的整段位移一次交给滑动算法时，有 58 段停在距路点最多 1 像素处。B、C 在相同路段产生相同偏差。保留该行为。实际书局自动走路按帧插值，连续手动移动使用滑动算法。

## NAV-03 · 包与平台

原生模块 43,788 字节，零 JS 导入。两次本地编译字节完全一致。Wasm 工作区 1,671,176 字节，分配后线性内存为 2,752,512 字节。普通构建不需要 Blood 工具链。

| 与接入前同环境重建的产物相比 | 原始增量 | gzip 增量 |
| --- | ---: | ---: |
| 书局目录版 adventure.js | 63,682 B | 19,482 B |
| 书局独立 HTML | 63,701 B | 19,075 B |
| 药院目录版 rain.js | 65,664 B | 20,185 B |
| 药院独立 HTML | 65,683 B | 20,036 B |

各入口仅内嵌一份 Wasm，单页的脚本哈希与内容匹配。缺少二进制、修改地图后未重新编译这两种构建各测试四个入口，8 组都能在请求 Blood 时以 TS 移动，原因记录为 `unavailable`。

- macOS 27.2.1 WKWebView 禁用 HTTP(S)、WS(S)，按文件权限载入四个入口，两套引擎共 8 组均显示首帧并响应移动。
- iPhone Safari 通过 WebDriver 向空白页面逐块传入原始完整单页 HTML。书局和药院各用独立会话，两个引擎共 4 组均能显示画布、按键移动、进入白帆港或触发摸狗剧情，未观察到远程资源请求。早期复用同一空白会话切换两个不同 HTML 时，书局有一次未初始化。独立会话复测通过，未确定早期失败原因。手机测试未覆盖 iOS「文件」App 的预览器或多文件目录权限。
- Chrome 159 断网打开两个目录和两个单页共 46 组。正常 12 组，启动异常 20 组，运行中异常 14 组，全部通过。缺 API、空值、宿主拒绝访问、编译失败和超时均回退。寻路、逐步碰撞检查、滑动陷阱和堆满后均继续移动。故障实例重试 0 次，未见包外请求。故障注入限制在浏览器 API 和 Wasm 返回值边界。

## NAV-02 · 实际回归及异常记录

运行目录为 `game/`，与 Folio Web、API、PostgreSQL 工作区独立。两套浏览器用例分开保存截图，测试目录里的游戏脚本和单页内容与本地构建逐字节核对。没有发布、提交或更改存档格式。

| 执行 | 结果 |
| --- | --- |
| `npm run nav:build` | Blood check、lint 正常，调试版和发布版各 5/5，未用测试缓存 |
| `npm run verify` | 默认 TS 通过。84 项 Node 测试，跳过 0，四组经营选择合计 18,334 条，构建、书局、自由阅读、经营及独立药院通过 |
| `npm run check`、`npm test`、`npm run simulate`、`npm run build` | 补强宿主 API 检查后重跑通过，推演数据未改变 |
| `npm run rpg`、`npm run test:rain` | 最终 TS 包通过。桌面、竖屏触控和药院横屏均覆盖 |
| `npm run test:nav:blood` | 第一轮全程通过。最终包重跑时账本失败一次，按下文原断言重测 |
| `npm run test:nav:offline` | 46/46，报告位于 `game/build/navigation-offline.json` |

在 Chrome 触屏模拟的旧存档账本场景中，一次刷新前已保存墨迹位掩码 4，刷新后界面显示 0。重跑 `FOLIO_TEST_NAV=blood node tests/rpg-ledger.mjs` 与 `FOLIO_TEST_NAV=blood node tests/rpg-preview.mjs` 均通过。独立药院以 `FOLIO_TEST_NAV=blood npm run test:rain` 补跑通过。所有 Blood 流程均已在最终包上通过，包含这次单独复测。没有放宽断言或改动存档逻辑。独立追踪仅在首次打开时放入旧书签，记录点击后、刷新前、页面初始化前和重开账本后的状态。并发跑浏览器时，原版也有 1/3 次刷新后读不到记录，B、C 各 3/3 次保留了墨迹。其他浏览器任务完成后，串行重测原版、B、C，各 3/3 次即 9/9 次通过。现有证据不能确定丢失原因。

另一次检查发现剧情恢复时地图标记可能先于首帧坐标出现，浏览器验收现会等待坐标并断言值有效。`node tests/rpg-browser.mjs` 及其 Blood 版本重跑通过。两套引擎在桌面与触屏各记录 24 个剧情节点，地图、章节、对话、提示和完成状态一致。实时录制的个别横坐标会随着取样时刻和按键持续时间变化。两次录制各自的结算和恢复坐标相同，严格的路径和逐帧对照见 NAV-01。

## 本地原始证据

报告保存在仓库根目录下的 `.local/blood-navigation/p1/`。以下为本机文件，未发布。

| 场景 | 日志与记录 |
| --- | --- |
| NAV-01 | `final-build.log`、`final-core.log`、`core-final.json`、`checked/audit.json` |
| NAV-02 | `verify.log`、`ts-final.log`、`blood-browser.log`、`blood-final.log`、`blood-remaining.log`、`paint-ts.log`、`paint-blood.log`、`ledger-check-parallel.json`、`ledger-check.json` |
| NAV-03 | `offline.json`、`stale-build.log`、`sizes.json`、`webkit/final.json`、`iphone-packages.json` |
| NAV-04 | `ios-capabilities.json`、`iphone.json`、`iphone-first.json`、`chrome.json`、`bench-inline.html` |
