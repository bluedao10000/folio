# 国内 H5 聊天伴随角色 · 新增角色指南与覆盖表

Ops 的伴随角色页可以按作品核对最近三集的公开试聊入口。素材清单和分集场景分别维护。只有作品、角色和已播分集都能匹配时，核对结果才会显示试聊链接。实际可用素材以发布清单和当前构建的允许列表为准。

分集编辑器提供三份可选草稿，分别对应《药屋少女的呢喃》第 12 集的壬氏、《黑暗召唤师》第 12 集的罗尼和《乱马》第 10 集的早乙女乱马。加入草稿后请核对本集出处、角色口吻及已有场景。保存草稿不会自动发布。《乱马》第三季的“良牙”可匹配目录中的“响良牙”，其他作品不套用这个别名。

---

## 先核对角色署名

在 Ops 的「角色包与最近三集的对话入口」选择作品，查看已发布包、目录角色和最近三集的对应关系。

- 如果已显示「试聊第 N 集」，先打开链接确认分集和角色。这里的链接带 `ops_preview=1`，仅供内部验收。对外请从图文包复制推广链接。场景署名可能与目录全名不同，正式链接须保留该集实际使用的 `roleCharacter`。
- 「缺少已发布素材包」表示该角色在目录中，但当前公开清单没有对应的包。对话仍可能可用。
- 如果提示「近三集未匹配」，先核对是否已有使用简称或其他译名的已播场景，再决定是否补写。此提示不能证明全作都没有该角色的场景。
- 如果目录缺少角色或 ID 重复，先校正目录与素材键，避免把素材关联给错误角色。

新增别名前，核对同一作品的目录、分集依据和已播角色状态。只在 [角色署名表](../apps/api/internal/handler/reader/cast-credits.json) 添加已经核实的对应关系。`work` 是作品，`slug` 是角色目录 ID，`name` 是唯一的目录全名，`credit` 是场景实际署名。已有角色使用该署名时优先保留原角色，不按名字后缀自动推断。

在根目录运行 `node tools/sync-cast-credits.mjs` 更新 H5、Ops 和 iOS 的独立构建副本，再运行 `node tools/sync-cast-credits.mjs --check` 验证一致性。将源表和生成结果一起提交。已发布的客户端需要更新后才能读取新规则。

## 一、接入角色素材

常规新增角色走第四节的 Ops 审核与 CDN 分发流程。以下步骤只用于维护随 Web 构建打包的内置素材。

1. **确认线上已发布角色身份**
   - 核对目标作品 `workSlug` 与 `world.characters` 中的标准 `canonicalCharacterSlug`（Ops 发布的 `cast-<sha256[:12]>` 会通过 `roleplay-cast.ts` 自动映射回标准 slug）。
   - 素材键固定为 `<workSlug>/<canonicalCharacterSlug>`（不同作品同名角色彼此隔离）。
2. **放入角色素材包目录**
   - 创建 `apps/web/src/features/worlds/companion/packs/<workSlug>/<canonicalCharacterSlug>/`，放入 4 个文件：
     - `atlas.png`：8-bit RGBA 透明精灵图集（禁止放进 `apps/web/public`，禁止使用 `/characters/...` 绝对路径）。
     - `atlas.json`：Aseprite JSON（`frames[]`、`meta.size`、`meta.frameTags[]`）。
     - `fallback.png`：8-bit RGBA 透明静态备用图（用于图集加载失败时的降级显示）。
     - `character.json`：配置 `schemaVersion: 1`、`workId`、`characterId`、`assetVersion`、`baseFacing`、`defaultAction`、`display`（含 `standingHeightPx` 与 `footPadPx`）、`actions`、`intentMap`、`moodMap`、`fallback`。新包**只强制要求有效的 `defaultAction`**，支持任意动作名、帧数、无眨眼待机、无行走原地出场。
   - 新增同目录入口 `index.ts`：静态导入 `character.json` / `atlas.json`，并用 Vite `?url` 导入 `atlas.png?url` 与 `fallback.png?url`（确保构建后以扁平带哈希的 `/assets/*.png` 产物输出，兼容 `deploy/activate-site.sh`）。
3. **注册懒加载入口**
   - 在 `apps/web/src/features/worlds/companion/registry.ts` 的 `PRODUCTION_PACK_LOADERS` 增加一行：
     ```ts
     '<workSlug>/<canonicalCharacterSlug>': () =>
       import('./packs/<workSlug>/<canonicalCharacterSlug>/index.ts').then(mod => mod.default),
     ```
4. **校验与测试**
   - 运行 `node apps/web/scripts/validate-companion-packs.mjs` 校验全部正式包（尺寸、透明边、帧矩形、时长与标签）。
   - 运行 `npm run check:node` 与 `node apps/web/test/chat-companion-browser.mjs` 验证生产构建打包与加载隔离。
5. **按白名单灰度开启**
   - 构建时显式配置 `VITE_CHAT_COMPANION_ENABLED=true` 与 `VITE_CHAT_COMPANION_ALLOWLIST=<workSlug>/<canonicalCharacterSlug>,...`。

---

## 二、入口与动作

角色页在已播场次中查找最近可用的一场。分集链接保持原集、角色、修订和场景约束。普通分集问答和无可聊场次的普通分集入口都使用作品对话，保留本集和指定会话。失效的指定角色链接提供恢复选项。点「问 Folio」暂停舞台，切回角色时保留草稿。

[SceneStage](../apps/web/src/features/worlds/scene-stage.tsx) 提供局部舞台，只有本作品角色表验证通过的标识才能选择素材。展开、收起和改尺寸都在同一聊天页完成。聊天、滚动和文字选择不经过舞台的指针处理器。

| 已有素材 | 互动与验收重点 |
| --- | --- |
| 猫猫 | 追药籽、开花、翻滚。只有具备相应动作标签的包才使用翻滚帧 |
| 壬氏 | 拨玉佩、看牡丹、缓步回应。检查远端 16 帧与内置 24 帧两种版本 |
| 18 位已配置专属互动的角色 | 使用已有的待机、走路和微慌素材。道具按钮与点人物各有两次回应，按下后拖走或滚动不触发 |
| 其他通过审核的角色 | 使用通用互动。缺动作时使用待机帧，无包时保留聊天与头像 |

[主题配置](../apps/web/src/features/worlds/companion/acrobat/themes.ts) 按完整素材键选择行为。[选帧逻辑](../apps/web/src/features/worlds/companion/acrobat/actor-frames.ts) 读取图集实际标签和尺寸。新增时请检查脚底锚点、透明边、循环和静默，对照发送、等待、回复、重试及切换角色。浏览器验收见[测试说明](../tests/README.md#角色对话和舞台专项回归)。

### 18 位角色的互动对照

点一次按钮看小物，在 1.6 秒内再点看第二句。点人物本身有另外两句，两处独立计数。使用键盘时可从「更多互动」进入「打招呼」，短句会同步到读屏状态区。这里的短句是本地互动文案，不计作正式对话。发送只触发倾听动作，收到正式答复后停止上一段动作，让用户读对白。明确请求静默会立即清掉气泡和小物。滚回舞台不补播离屏期间的动作。

切到「问 Folio」再回来时，舞台会根据当前对话恢复状态。明确要求安静只影响当轮。对白或动作提示里有难过、受挫等情绪时，舞台在接下来两轮也会保持安静。验收时可先点头顶再点身体，确认两处都能触发回应，再试一次按住人物上下滑动，确认不会误触。

| 角色 | 按钮 | 验收时观察 |
| --- | --- | --- |
| 古都吹寿子 | 递申请 | 贝壳夹申请书向前一递，红印旁露出粉色折角。收到消息时停步侧身 |
| 罗尼 | 摇铜铃 | 缠着消音布的祈祷铃轻晃两下，飘出一枚音符。靠近后留出距离 |
| 早乙女乱马 | 晃水壶 | 银壶朝乱马倾斜，壶口甩出冷水珠。乱马侧闪回看 |
| 照井有栖 | 核票据 | 爪印票卷连跳两次，红笔圈出一处，分两步核对 |
| 陆奥小麻吕 | 递掸子 | 带饭团绳结的羽掸抢先扫过，小麻吕跟着上前又收步 |
| 响良牙 | 指方向 | 头巾缠着的木路标摇晃后指向反面，良牙大步向前再辨方向 |
| 阿莫娜 | 画法阵 | 双环星阵向前浮出，阿莫娜主动靠近后停留 |
| 福贺久留美 | 看走势 | 蓝浪冲出手机屏幕，手机急颤，久留美短暂一惊后移开视线 |
| 倪亚·利斯顿 | 请过招 | 金骨折扇轻点，劲风划过扇缘，倪亚先站稳再短进收势 |
| 罗娜 | 找线索 | 发光书签在翻开的词册上亮起，罗娜换边再看 |
| 希罗（西罗） | 下委托 | 小舰斜冲再校正航向，船长回身确认 |
| 芙兰 | 端咖喱 | 猫耳饭配剑柄勺，咖喱升起热气。芙兰停一下再分两步靠近 |
| 露法斯（露法丝） | 拾黑羽 | 黑羽左右摇曳，闪过一点金光，露法丝停顿后转向 |
| 安昙美姬 | 递纸条 | 藏着蓝花的折纸探出又缩回，美姬移开视线后靠近 |
| 麦野沈利 | 报情况 | 通讯耳机短促扫过一道绿光，麦野短进即停 |
| 罗泽 | 敲敲门 | 带铜门环的药瓶连晃两下，粉色气泡上浮，罗泽受惊后折回 |
| 罗梅莉亚 | 点物资 | 夹清册的行军包落下轻弹，罗梅莉亚停下确认后继续前进 |
| 泷音幸助 | 解个谜 | 三片小盾围着星形匙柄，钥匙转动闪光，幸助走出一段后折返换路 |

所有小物都是为舞台原创的剧情联想。每个角色使用一张 [192 × 192 透明 WebP](../apps/web/src/features/worlds/companion/acrobat/props)，按钮与[舞台动画](../apps/web/src/features/worlds/companion/acrobat/reaction-prop.ts)共用同一张图片。图片加载失败时保留文字按钮、人物动作与回应。

[互动配置](../apps/web/src/features/worlds/companion/acrobat/character-reactions.ts) 使用作品和标准角色的组合键。步长按起点计算，回到零即回到原位。没有分集插图时，背景在教室、庭院、拱廊、舷窗中选择。共享背景不参与动作判定。撤销某一项配置并重新构建 Web，即回到该角色的通用互动，保留原图集和对话。

## 三、开关、用户偏好与回退

- 未配置构建白名单时，默认允许猫猫和壬氏。使用 `VITE_CHAT_COMPANION_ALLOWLIST=manifest` 时只接受清单中获准的包，清单停用、不可读或缺项时保留对话。清单有缓存，已打开的标签页可能需要刷新。
- 如需随构建关闭舞台，设置 `VITE_CHAT_COMPANION_ENABLED=0`，重新构建并按授权发布。核对没有角色图集下载、运行时钟或 `data-companion-stage`。关闭舞台不影响输入和模式切换。恢复旧路由需要回退对应 Web 版本。
- 仅本机回环地址支持 `?companion=0`、`?companion=1` 和 `?companionAllow=...` 等调试参数。
- 用户可在「更多互动」中选择「收起」，用「唤出」恢复。偏好保存在 `folio.chat-companion.hidden`。设为减少动态效果时使用静态呈现。

## 四、批量制图与 Ops CDN 独立分发（规模化补全角色）

超过首波试点角色后，不再将 PNG 精灵图集写入前端仓库，统一走 **「批量制图流水线 → Ops 审核入库 → 公共 R2 CDN 独立分发」**：

1. **批量制图与质检**（见 `tools/companion-pipeline/README.md`）：
   - `sync`：拉取线上全部已发布作品、角色与官方立绘，生成可断点续跑的 `roster.json` 与每角色 `spec.json`。
   - `generate`：带上限控制（`--max-images`）和回执幂等的批量生图器（支持 `prompt-pack` / `gemini` / `openai` / `ark`）。
   - `normalize`：通用角色无关的抠图去紫/绿边、跨动作等比锁高、躯干居中、脚底对齐，输出 `atlas.png` + `atlas.json` + `fallback.png` + `character.json`、明/暗底接触表与 `qc-report.json`，并自动调用 `validate-companion-packs.mjs --only`。
   - `review`：生成 `review.html` 交互式动画与立绘对照验收板。
2. **Ops 审核、版本指针与 R2 CDN 发布**（`apps/ops`）：
   - 审核面板：受保护路由 `/companions`（API：`/api/companion/packs`、`/review`、`/publish`；数据表：`companion.pack_versions`、`companion.release_pointers`、`companion.manifest_state`、`companion.release_audit`）。
   - 私有暂存 vs 公共 CDN 隔离：未审核素材仅存私有暂存目录，审核通过并执行 `publish` 后才以不可变路径写入公共 R2 CDN：
     - `published/v1/companions/packs/<workId>/<characterId>/<assetVersion>-<packSha12>/{pack.json,atlas.png,fallback.png}`（`Cache-Control: public, max-age=31536000, immutable`）
     - `published/v1/companions/manifest.json`（`Cache-Control: public, max-age=60, stale-while-revalidate=300`）
   - CLI 一键入库/发布/回滚：
     - `npm --prefix apps/ops run companion:publish -- --dist-root .local/companion-batch/dist --approve --publish --enable-global`
     - 回滚单角色：`npm --prefix apps/ops run companion:publish -- --rollback <work>/<char>`
     - 紧急停用全站放量：`npm --prefix apps/ops run companion:publish -- --disable-global`
3. **前端零发版生效**：
   - 国内 H5 开启 `VITE_CHAT_COMPANION_ENABLED=true` 与 `VITE_CHAT_COMPANION_ALLOWLIST=manifest` 后，仅在进入角色扮演页时懒加载 `${mediaOrigin}/published/v1/companions/manifest.json`（所有远端 URL 均经 `manifest.ts` 严格校验，只放行 `mediaOrigin/published/v1/companions/*` 与 `imageOrigin/i/<sha256>`）。
   - 后续新增第 2–70 个角色、版本回滚或全站停用均在 Ops 完成，**无需改动前端代码或重新部署 H5**（60 秒内生效）。
