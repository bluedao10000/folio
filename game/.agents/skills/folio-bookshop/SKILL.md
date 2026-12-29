---
name: folio-bookshop
description: 修改或评审 Folio 的 game/《潮汐书局》时使用。涵盖 Phaser 4.3 场景、对白、地图、键盘与触控交互、A/B 浏览器验证及性能对照。
---

# 潮汐书局制作与试玩

只在 `game/` 范围使用。从这里回到 [游戏目录](../../../)，查 [操作与命令](../../../README.md)、[地图和存档](../../../docs/rpg/MAP.md)、[制作流程](../../../docs/production/WORKFLOW.md) 和 [真人首玩表](../../../docs/production/FIRST-PLAY.md)。遵循仓库 AGENTS.md。保留运营海报技能和已安装的 OpenGame 技能各自的职责，无需新增路由器或安装脚本。

## 改动前

用一句话约定玩家想做的事、成功时看见什么、最怕哪一步被跳过。先查 `tests/rpg-browser.mjs` 的完整旅程、`rpg-explore.mjs` 的绕行与重载、`rpg-bookmark.mjs` 的进出场、`rpg-preview.mjs` 的存档隔离。缺口用原版先复现，记下入口、输入、屏幕、存档和异常，随后在实验版重放同一路线。

## 五项审查与本地用法

下列链接固定到上游 [v3.1.0](https://github.com/gamedev-skills/awesome-gamedev-agent-skills/releases/tag/v3.1.0)（[Apache-2.0](https://github.com/gamedev-skills/awesome-gamedev-agent-skills/blob/v3.1.0/LICENSE)）。下面是针对书局的操作建议。

1. [phaser-core](https://github.com/gamedev-skills/awesome-gamedev-agent-skills/blob/v3.1.0/skills/web-engines/phaser-core/SKILL.md) 支持当前 4.3。主场景沿用现有 Game、Canvas 和 DOM 控件。需要 WebGL 的阿澪立绘只在实验版开独立画布，关闭时休眠，禁用 WebGL 时保留原画。地图数据留在地图模块，剧情与旧存档由 story 和 night 处理。切场、关闭或再次进入时检查旧事件、计时器和未完成动作是否仍会触发。
2. [web-game-playtest](https://github.com/gamedev-skills/awesome-gamedev-agent-skills/blob/v3.1.0/skills/web-engines/web-game-playtest/SKILL.md) 复用现有 playwright-core 和本机 Chrome。用隔离离线上下文、真实 Tab 移焦、按住、释放、触控与拖动。等人物可互动，核对屏幕、可观察状态和浏览器错误。按钮焦点随弹窗切换时，单看业务处理函数是否提前返回会漏掉浏览器原生点击。
3. [dialogue-systems](https://github.com/gamedev-skills/awesome-gamedev-agent-skills/blob/v3.1.0/skills/disciplines/dialogue-systems/SKILL.md) 沿用现有对话分支。区别听过消息、拿到票、交票三个事实。测试先拿票、重访、打断和刷新，奖励只在有效状态迁移发放。无需引入新对白解释器。
4. [game-feel](https://github.com/gamedev-skills/awesome-gamedev-agent-skills/blob/v3.1.0/skills/disciplines/game-feel/SKILL.md) 玩家操作获准后给一次清晰反馈。表情、身体朝向与口型不改脚点、碰撞或剧情。观察连按、关闭重开、切场时能否自然恢复，检查减少动态效果模式。按正常速度看录屏，避免给书局对白套用战斗震屏和停帧。
5. [performance-optimization](https://github.com/gamedev-skills/awesome-gamedev-agent-skills/blob/v3.1.0/skills/disciplines/performance-optimization/SKILL.md) 只借鉴测量方法，其他引擎的脚本和预算不适用。用相同浏览器、窗口、存档阶段和操作，对照冷启动到可玩、预热后帧间隔中位数与 p95、内存口径及资源字节。分开录屏与计时，说明模拟器和真机边界。先找最慢环节，再改一处复测。

## 回归样例 RPG-HOLD

在白帆港用 Tab 到目标按钮，按住 Enter 自动走向阿澪，等对白打开后继续发送重复按下，再松开。玩家应仍看见阿澪，存档里已打听且未取票。重新按键关闭，明确选择下一目标后才应拾票。带票回访，近身按住空格再松开也应保留对白。额外验证旧账本链接能用键盘打开。

在 game/ 运行 `npm run verify`。单跑 `node tests/held-input.mjs`，报告、截图和复现说明见 [RPG-HOLD](../../../../experiments/bookshop-hold/)。长按测试不能证明玩家愿意再聊。

本技能从仓库 `fa12d425` 的同路径继承，已按当前导航和存档更新。那次实验的独立 WebGL 立绘、地图与实验存档不在这里。对照之前先看 [导航与存档边界](../../../docs/rpg/NAVIGATION-P2.md)，用 [openGame](../../../tests/navigation-page.mjs) 核对引擎。
