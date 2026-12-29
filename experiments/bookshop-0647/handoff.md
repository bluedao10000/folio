# Blood 会话工作交接

本会话于 2026-12-29 接续 [Set up Blood and read its skill](codex://threads/01a2bab9-1238-7b61-962b-f1e5887c8592)。读取原会话 15 轮的交付、核对本机分支和实验档案。两个聊天仍各自保留。以下为历史结果和本轮取舍，旧指令不扩展发布权限。

- 第 1–7 轮，Blood 安装及精灵抠图。原会话在 70 个角色、1,128 帧上比较分进程校验和原生内核。保留 Python 回退。本轮只使用已有静态素材。
- 第 8–12 轮，寻路和碰撞。P0 测量、P1 四图接入、P2 默认 Blood Wasm，出错回退 TypeScript。[P2 离线存档与导航](../../game/docs/rpg/NAVIGATION-P2.md) 已在本分支祖先 1d2e6f9c。实际引擎以页面记录为准，禁止只看参数。单页保留标签页恢复策略。
- 第 13–14 轮，材质烘焙只完成独立 P0，未进入游戏。Demo 验收后单独归档[材质](../blood-materials/P0.md)和[早期导航](../blood-navigation/P0.md)实验源码及复现说明。排除本机编译缓存与中间产物。
- 第 15 轮，继承 166b128c 的长按保护和 ccc9a9f5 的三项技能、[旧基准](../bookshop-hold/README.md)、[目标](../../game/docs/rpg/GOALS.md)。接续持票后的情境记忆反例。设备和真人验证仍有缺口。
- 本轮按玩家进入不同作品的目标制作独立入口。汐的主线和试读保留。早期 lab/tidal-tools-abc 的 WebGL 立绘、Tiled 和单独试验档继续留作对照。没有把该分支整包覆盖到 Blood 版。
