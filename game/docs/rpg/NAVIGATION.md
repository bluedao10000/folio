# 四图寻路

书局、白帆港、唐人街和药院使用同一个[导航入口](../../src/navigation/runtime.ts)。点击地面、靠近互动目标、按键或摇杆移动、药院小狗跟随都通过它执行。玩家应能沿原路线进入互动半径，避免穿墙或在路灯前卡住。发生 Wasm 异常时，当前操作要能继续。

## 切换与诊断

| 入口参数 | 行为 |
| --- | --- |
| `?nav=ts` | 使用优化版 TypeScript（B）。不解码、不实例化 Wasm |
| 不带参数、`?nav=blood` 或未知值 | 请求 Blood + WebAssembly（C）。进入游戏前与地图解码并行初始化 |
| `?preview=page7&nav=blood` | 保留试读与主线存档隔离 |

参数只影响这个页面。书局内切到药院沿用同一个实例。打开控制台查看 `document.body.dataset.navEngine`，取值为 `ts` 或 `blood`。发生回退时，`document.body.dataset.navFallback` 给出原因，控制台会输出一次以 `[navigation]` 开头的警告。

- `unsupported` 表示环境不提供所需的 WebAssembly API，`unavailable` 表示包内没有可用二进制。
- `init` 包括宿主拒绝访问、编译失败、内存分配或初始化失败。超过 2.5 秒显示 `timeout`，迟到的实例不会接管游戏。
- `runtime` 包括运行时陷阱、堆满、非法状态、路径长度或坐标。TS 使用相同输入立刻重算本次操作，之后保持 TS，直到刷新页面。切换不修改书签和剧情存档。

## 地图与构建

[规则](../../src/navigation/rules.ts)描述连续坐标上的地形、人物阻挡范围和药院灯笼。[地图](../../src/rpg/maps.ts)提供人物位置及是否阻挡，爱因不阻挡。B 直接使用这些函数。[生成工具](../../tools/nav-gen.mjs)读取相同规则和人物表生成 Blood 条件，遇到不支持的语法会报错。不要手改 `rules_gen.blood`。原始通用寻路保留在 `src/rpg/navigation.ts` 供对照。

在 `game/` 下运行以下命令。普通构建需要 Node 24 和本目录依赖。只有重编原生模块时才需要 Blood 0.0.25 与 wasm-ld，可通过 `BLOOD_BIN` 和 `BLOOD_WASM_LD` 指定工具。

```sh
npm run nav:build     # 原生或地图输入变化时重新生成、检查、测试并编译
npm run verify        # 默认引擎、脚本检查、Node 回归、推演、构建和 Chrome 操作
npm run test:nav:ts
npm run test:nav:blood
npm run test:ledger
npm run test:nav:offline
```

`npm run build` 核验 `native/navigation/nav.json` 中的源文件和 `nav.wasm` 指纹。文件缺失、损坏或过期时，普通构建会警告并生成只含 TS 的可玩包。完整回归会明确失败，避免误将 TS 回退当成 C 验收成功。

书局和药院各有目录版和单页版，Wasm 直接嵌入对应脚本，不经网络请求。策略保留 `connect-src 'none'` 和单页脚本 SHA-256，仅增加 `'wasm-unsafe-eval'` 允许 Wasm 编译。目录版要保留同目录素材，单页可以独立拷贝。

## 验收场景

- **NAV-01 四图一致性**。[核心回归](../../tests/nav-core.test.mjs)校验接入前版本 `7e1906ef` 的逐像素可走区域摘要，比较完整路线、每段滑动、交互半径、小数边缘和药院三套种子的逐帧位置。若有意改变地形，先独立确认新碰撞区域再更新基线。
- **NAV-02 全流程**。TS 与 Blood 各跑一次原有六个 RPG 脚本和独立药院。涵盖书架往返、存档恢复、预览、纸鸟、两种选择、夜航与结局。测试检查实际引擎，出现意外回退会失败。
- **NAV-03 离线与故障**。[断网脚本](../../tests/navigation-offline.mjs)在 Chrome 逐个打开四份 `file://` 包。正常场景使用包内字节。故障场景只在浏览器边界注入缺失或受限的 API、截断字节、迟到的实例、Wasm 陷阱与堆满标记，检查移动、存档、警告次数和是否再调用故障实例。输出在 `build/navigation-offline.json`。
- **NAV-04 真机性能**。在仓库根运行 `node experiments/blood-navigation/p1-bench.mjs`，将 `.local/blood-navigation/p1/bench-inline.html` 载入目标浏览器。脚本打包正式加载器和导航模块，分别固定 TS 及 Blood 参数。473 组输入和预期结果有旧版摘要保护。预热时逐点核对寻路与滑动，再交替计时 5 轮，每轮 1,460 次寻路、28,380 次滑动。页面显示原始 JSON，任何回退或坐标差异都会中止测量。

详见 [P2 离线存档对照与发布验收](NAVIGATION-P2.md)和[切换前的 P1 真机记录](NAVIGATION-P1.md)。
