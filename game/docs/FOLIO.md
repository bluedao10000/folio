# 书局与 Folio 读者产品的接入设计

## 本轮离线边界

书局选书 → 进入一幕 → 在两位角色中选一位 → 完成一次预设互动 → 获得回响书签 → 回到书局。
只用仓库内两份原始资料及已提供的美术素材。预设互动属于游戏内容，不能作为原作引文或读者会话历史。不开通线上对话、不调用模型、不写账号、积分和阅读进度。

| 原始资料 | 章节与场景 | 角色范围 |
|---|---|---|
| [潮汐邮局测试夹具](../../apps/api/content/internal/testsupport/worlddata/tidepost.json) | last-ferry → ferry-register | mio、captain |
| [星际牛仔资料](../../apps/api/content/internal/service/knowledge/worlddata/cowboy-bebop-tv.json) | stray-dog-strut → chinatown-chase | 从 spike、ein、hakim 中选两位。jet 只在本集名单 |

两份资料都不能证明线上仍在发布。离线副本无法实时感知撤回，后续对外分发前须另核内容和素材授权、适用市场与剧透范围。

## 已有能力与可核对路径

- **Web**。[公开目录契约](../../packages/shared/knowledge.ts)使用 `/api/v1/knowledge`，作品详情为 `/worlds/{work}`。作品含版本与来源，章节用 slug 定位，集号可缺省。场景通过 chapter_slug 关联章节，场景详情提供 scene_cast 与回跳信息。
- **网页跳转**。[详情路由](../../apps/web/src/routes/work.$work.$kind.$slug.tsx)支持 `/work/{work}/scene/{scene}`、`/work/{work}/chapter/{chapter}` 和 `/work/{work}/character/{character}`。对话选幕由[分集链接规则](../../apps/web/src/features/worlds/episode-roleplay-links.ts)单独处理。
- **iOS**。[当前工程配置](../../apps/ios/Config/Version.xcconfig)为 5.0.3 构建 20，仅代表本地快照。[阅读投影](../../apps/web/src/features/reader/ios-data.server.ts)向客户端提供 `/ios-data/v1` 只读目录及作品详情。[原生入口](../../apps/ios/Folio/EpisodeRoleplay.swift)通过 RoleplayLaunch 与 EpisodeWatchScope 校验分集和修订。
- **会话**。[读者 API](../../apps/api/internal/handler/reader/auth.go)提供 `GET /api/v1/reader/roleplay/{work}/{chapter}/status`。[分集处理器](../../apps/api/internal/handler/reader/roleplay.go)在该分集下提供确认已看、创建会话、读取和发送回合。Web 已有[看完确认和修订变化处理](../../apps/web/src/features/worlds/episode-roleplay.tsx)。

## 拟议接入顺序

1. **先做只读书架**。按市场、作品和客户端能力灰度开启，默认关闭。Web 取已有作品投影，iOS 取已有原生投影。两端都只展示已发布且有兼容游戏包的交集。缺少游戏能力时原作品页、登录、阅读和对话保持原样。
2. **再接世界包**。建议引入独立的版本化清单，记录 schemaVersion、packVersion、market、workSlug、workRevision、chapterSlug、sceneSlug、段落锚点、可选角色和素材版本。新增世界先离线核实场景归属、角色在场、段落对应、素材可用及回书局路径。每个角色都应能完成一轮，验收通过再登记清单。
3. **保护剧透**。书架仅含无剧透标题与封面。进入前先核验当前发布状态与可读范围，再按集提示确认。未播出、未确认或无法核验时不下发剧情正文和含剧透的图。原创短篇没有集号时依据章节可读状态单独确认，禁止推断为已看。
4. **最后接真实对话**。用户主动选择后，由读者端接手鉴权、额度和看完确认。以当前分集返回的 entry.id、entry.character 及正整数修订生成对话目标。知识场景 slug 和对话入口 ID 分开保存，作品版本也不能替代分集修订。映射缺失时只回可读章节，禁止自动发言或创建付费请求。

## 拟议存档与回退

- 回响书签使用独立命名空间，按本地档案、市场、作品、章节、场景、角色及内容版本去重。只存标识与完成状态。访客进度留在本机，跨设备同步须后续单独设计并取得选择，不复用现有阅读书签、段落位置或会话凭据。
- 修订变化时停止续接，重新核对可见范围与选角。仅经批准的映射可迁移旧完成状态，资料缺失或存档损坏时保留其他作品进度并允许重进。
- [作品发布快照](../../apps/api/content/internal/service/knowledge/feed.go)可明确标记撤回，[分集撤回](../../apps/api/content/internal/service/knowledge/episode_editorial.go)可保留旧链接。不能靠链接存在判断可用。收到撤回时隐藏对应书目、停用旧包与书签正文、退出相关互动并返回书局。
- 上线前用隔离夹具验证错集、非在场角色、修订失效、断网、撤回、账号切换和重复领取。发生串档、泄露未读剧情或影响正常阅读时关闭游戏入口，保留原有产品路由。
