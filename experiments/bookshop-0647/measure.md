# BOOK-PERF · 选书到阿澪

M1 桌面代理。两版从同一书架进港，点目标走向邮差。A 抵达即开口，B 应在原地等玩家明确交谈。用实机 Chrome 的 390 × 844 触屏模拟，离线新档，默认 Blood 并核验 2D Canvas。选书进港失败、引擎回退、B 代为开启对话或出现联网请求均否决这轮比较。

参照 [书局目标](../../game/docs/rpg/GOALS.md) 和 [RPG-HOLD](../bookshop-hold/README.md)，AB、BA、AB、BA、AB 交错五对。计时用单页，每局独立上下文，从导航到首个可走坐标的帧，另测同页重载。重载后观察 120 个静止帧间隔，用其中位数作为本次 T，移动至阿澪交互范围即停表，排除 B 额外主动交谈的时间。记录路线 rAF、每局超过 2T 的次数、JS 堆采样最大值。以目录版另开局存图并检查本地资源，计时不截图或录屏。原包体积门槛保留，桌面观察不替代手机、真人或留存。

## 如何复验

从仓库根目录运行，A 在独立目录用同一安装依赖和美术资源重建。B 用本分支的构建流程。未设置 FOLIO_TEST_NAV。输出放在 game/build/0647/perf 下。

```sh
set -e
base=$(mktemp -d)
git archive ccc9a9f5 game | tar -x -C "$base"
ln -s "$PWD/apps" "$base/apps"
ln -s "$PWD/game/node_modules" "$base/game/node_modules"
(cd "$base/game" && npm run build)
mkdir -p game/build/0647/A/bookshop
cp -R "$base/game/build/bookshop/." game/build/0647/A/bookshop/
cp "$base/game/build/潮汐书局.html" game/build/0647/A/
cd game
npm run build
node tests/books-measure.mjs baseline
node tests/books-measure.mjs capture
node tests/books-measure.mjs measure
```

[预跑 A](measure/baseline.json) 核验目录和单页入口，未并入交错样本。Apple M5，16 GB，macOS 27.2.1，Node 24.13.0，Chrome 159.0.8154.113。所有上下文独立，未清除操作系统文件缓存。冷启动为全新上下文，热启动为同一标签页的书厅重载。移动时间窗从触屏点击港口前到首次进入阿澪交互范围，含走向书架、切场及点引导，按路线整体合并帧间隔取最近秩。堆内存为每帧读取的 performance.memory.usedJSHeapSize 最大值，再取每组中位数。首坐标是开始操作的代理，rAF 不测真实显示，JS 堆受量化与回收影响，无法推算 iOS 进程峰值。

## 路线与画面

[目录版离线采样](measure/capture.json) 中，A、B 各走一次书厅至港口。A 画面把第一站指向药屋，B 直接展示每本书的情境，进港后就能看见「栈桥 · 看倒影」。两版都能点目标找到阿澪。A 自动展开对白，B 走近后停在可交谈状态，约 450 ms 后仍未开口，明确点阿澪才打开对话。

| 画面 | A | B |
|---|---|---|
| 书厅 | [药屋引导](measure/A-hall.jpg) | [选书](measure/B-hall.jpg) |
| 港口 | [初到码头](measure/A-harbor.jpg) | [时间停住](measure/B-harbor.jpg) |
| 点目标后 | [直接对白](measure/A-mio.jpg) | [等待玩家](measure/B-arrival.jpg) → [主动对话](measure/B-mio.jpg) |

目录版 B 修正后到达位置 (502, 556)，脚点距离 93.05。阿澪和还书人的轮廓均可见，打开对白后首个浏览器动画回调读到头像的自然宽度 1024、布局宽度 65，complete 为 true。截图在稳定后采集，首个回调的数值来自浏览器记录。

| 入口与资源，字节 | A | B |
|---|---:|---:|
| 单页独立 HTML | 21,859,399 | 21,898,589 |
| 目录版入口 HTML | 5,636 | 5,630 |
| 目录版当前脚本 | 1,851,313 | 1,886,457 |
| 目录版当前样式 | 19,033 | 23,079 |
| 本次路线用到的图像 | 14,534,272 | 14,534,272 |
| 本次目录路线合计 | 16,410,254 | 16,449,438 |

单页多 39,190 字节，约 0.18%，满足同方式构建不超过 A × 1.01 的体积要求。目录数据按浏览器实际请求的本地文件去重和汇总，未包含另一种玩法单独才会读取的素材。页面、脚本与图像尺寸是磁盘字节，不等于网络传输量。

## 首轮失败与复验

[首轮计时](measure/measure-v1.json) 与 [首轮目录采样](measure/capture-v1.json) 均使用 B 初版，单页 21,898,395 B。此前一组 A、B 的冷启动中位数分别为 304.4、299.9 ms，重载 207.3、203.5 ms，P95 均为 16.7 ms，堆内存采样最大值中位数均为 54.17 MiB。两版各 927 个帧间隔，无超过 2T 的样本。首轮与最终轮不合并。

看到 [两人站位重叠](measure/B-arrival-v1.jpg)、[对白初开时的空框](measure/B-mio-early.jpg) 和 [稍后载入的肖像](measure/B-mio-v1.jpg) 后，加了两条独立的 B 验收。在原有抵达等待 450 ms 后，要求地图上的两人脚点距离在 78 到 95 之间。主动点阿澪，观察对话打开后的首个 requestAnimationFrame，要求头像已加载，具有自然宽度，390 宽视口中的布局宽度为 65 CSS 像素。这个检查只验证首个可观察回调中的资源与布局，不测屏幕实际点亮像素的时间。

[冻结首版复验](measure/recheck-v1.json) 同时检出了两项失败。两人距离 37.34，首次回调中头像自然宽度为 0，布局宽 28.65625。复验在本机通过 `node tests/books-measure.mjs capture --v1` 读取 game/build/0647/perf/v1/ 下单独备份的同一版目录与单页，未把大包纳入仓库。

## 最终版五对同机交错结果

2026-12-29，在浏览器回归结束后执行 [测量脚本](../../game/tests/books-measure.mjs)。[原始数据和构建散列](measure/measure.json) 中 10 局全部成功，默认 Blood 和 2D Canvas 符合预期，无异常、意外联网请求或引擎回退。B 的 5 局单页均在 450 ms 后保持 93.05 的距离，首个对白回调中头像自然宽度均为 1024，显示宽度均为 65。

| 书厅至阿澪 | A 原版 | B 作品之夜 最终版 |
|---|---:|---:|
| 新上下文首坐标中位数，ms | 308.5 | 311.2 |
| 同标签重载首坐标中位数，ms | 202.0 | 204.2 |
| 全部路线帧间隔数 | 926 | 927 |
| rAF P50 / P95，ms | 16.7 / 16.7 | 16.7 / 16.7 |
| 超过 2T 次数 | 0 | 0 |
| 读到的 JS 堆最大值中位数，MiB | 54.17 | 54.17 |

冷启动 A 在 299.9–316.3 ms，B 在 292.3–323.5 ms。B 中位数高出 2.7 ms（约 0.88%）。两组范围重叠，无法证明稳定差异。计时到首次进入 95 地图单位内为止，额外点击阿澪和后续挑战的渲染没纳入。建议保留修正，下一轮在物理手机上按 M1 单独测倒影、追逐和切换作品。
