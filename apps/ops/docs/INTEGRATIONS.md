# 联调手册

## 运营工作台

正式环境使用 PostgreSQL 17、R2 私有桶和 HTTPS。参见 [部署步骤](CLOUDFLARE_DEPLOY.md) 与 [变量清单](../.env.example)。同一工作台的编辑共享图库。访问控制在边缘和 Next 两处执行，写请求必须带与 OPS_ORIGIN 一致的 Origin 和 JSON 请求体。可使用 Access，或单独配置 Basic。两项机器接口使用独立的随机 Bearer 令牌。

创建后即可导出 ZIP、定稿或登记外部帖子。向 `POST /api/packs` 提交 `{"changes":[{"packId":"<uuid>","version":1,"status":"PUBLISHED","externalPostUrl":"https://example.org/post/1"}]}`。登记只记录外站链接。批量操作按包 ID 顺序加行锁，任意版本过期则整批回滚，刷新图库后重新提交。编辑文案、修改图片或重出一版会生成新包和独立试聊链接。

## 生成与排障

- 在底部独立选择文本与图片模型。选择保存在当前浏览器，发送后锁定本轮模型。修改选择不发送消息。模型列表故障时可保留输入并重试。
- 海报使用 1536×2048、high、PNG。参考图从已保存的私有素材读取。上游错误日志仅记录提供商、HTTP 状态和白名单内错误码或本地分类。
- 图 2 由 Chromium 渲染为 1080×1440。试演返回的 mood 映射为语气标签，cue 单独显示为微动作。缺少这些字段时显示「当面回应」和原台词。短标题一行，最多 20 字，正文一至四句，合计最多 90 字。文末可另附最多 5 个以空格分隔的 #话题，每个最多 20 字，标签不计入正文的字数和句数，试聊深链另附。会话结束前写回 PostgreSQL，遇到并发冲突时等待上一轮结束再重试。
- 单包和批量创作都从本集取一个细节，把反转和结局留给观众。审稿时检查标题能否独立看懂，正文是否有同好愿意接的槽点、反差或问题，图二是否仍在追问同一处细节。
- 话题建议优先参考同渠道、同作品、集数不晚于当前集，近 30 天内发布且已同步至少 20 次有效访问的图文。只复用作品名、角色名和通用追番话题，每包每个话题计一次，按关联图文的平均有效访问量排序。数据不足时回到作品、角色和追番词。有效访问属于整篇图文，不能推算话题贡献或平台实时排名。
- 小红书和 B 站的草稿或已定稿图文可在创作室展开「附上 @ 官方或创作者」。填账号名和对应平台的个人主页长链接，人工核对身份与作品相关性后复制。网页只在本地比对链接格式和平台，改名或换链接须重新确认。粘贴后请在发布平台内点选对应账号。此操作不发帖，不改动稿件、归档和 ZIP，不把主页链接发送给模型。
- 生产镜像包含中文字体和 Pi 创作指南。同机开发可从应用目录直接使用 DATABASE_URL、R2 与 CHROMIUM_PATH。演示启动器自动清空线上配置。

## 统一 API 联调

- API 进程设置 `FOLIO_CONTENT_READ_MODE=embedded` 和 `FOLIO_CONTENT_WRITE_MODE=embedded`，用不同的数据库账号读取公开内容、执行运营写入。私有监听只绑定回环或内网地址，公网读者入口不转发 `/internal/ops/` 与 `/api/internal/ops/`。
- 工作台的 `CONTENT_API_URL` 指向该 API 的读者入口。将 `KNOWLEDGE_OPS_URL` 指向其独立私有入口，远程使用 HTTPS，回环地址支持 HTTP。使用 Access 时成对配置 `KNOWLEDGE_OPS_CF_CLIENT_ID` 与 `KNOWLEDGE_OPS_CF_CLIENT_SECRET`。
- 开启 `FOLIO_OPS_READ_MODE=api` 后，用编辑令牌访问 `POST /internal/ops/released-roleplay` 和 `POST /internal/ops/today-releases`。今日入库按上海自然日首次发布且未撤回判断。404 表示当前没有已发布的角色稿。错误或配置不全时不会尝试旧角色稿源或内容数据库。移除工作台的 `CONTENT_RELEASE_DATABASE_URL` 和 `CONTENT_ROLEPLAY_TOKEN`，API 自己的配置保留。
- `KNOWLEDGE_DISCOVERY_TOKEN` 仅用于采集和盘点，`KNOWLEDGE_EDITOR_TOKEN` 用于编辑和发布。写请求沿用操作者、幂等键与修订号。请先使用 shadow 模式验证，每个定时任务只启用一个写入者。
- 已发布试演使用 `FOLIO_PREVIEW_URL` 指向受保护的 `/api/internal/ops/roleplay-preview`。指标拉取使用 `PLAYER_METRICS_URL` 指向 `/api/internal/ops/pack-metrics`。两者各用独立令牌。草稿试演仍经 `/internal/ops/preview`。
- 已发布试演带修订号时同时提交 `characterSlug` 和 `expectedRevision`，服务在调用模型前核对角色、场景和发布修订。升级时先更新 API 和 H5，再更新工作台。旧请求可同时省略这两个字段。
- 回退前先恢复旧内容入口和相应只读凭据，清空 `FOLIO_OPS_READ_MODE` 并重启工作台，确认旧来源可用后再停用统一接口。不要同时运行两套发布任务。

## 旧模式取材和试演

指定 CONTENT_API_URL 为知识底座的源站。公开周更只提供本周播出记录。可额外配置独立只读的 CONTENT_RELEASE_DATABASE_URL，仅授予知识库 public.knowledge_episode_revisions 中 work、chapter、revision、released_at、publication 的 SELECT 权限。今日新入库按上海自然日内首次发布到内容库、仍可用且已播出的分集计算。前端优先展示这些可推剧集。未配只读连接时单独展示今日播出，避免混用两个日期。角色稿使用 CONTENT_ROLEPLAY_TOKEN 单独读取。只使用公开章节时依赖公开场景及角色信息。

图 2 需要下列一种试演入口。桥接服务优先。

- FOLIO_PREVIEW_URL 接收带 FOLIO_PREVIEW_TOKEN 的 POST。请求体示例为 `{"workSlug":"tidepost","chapterSlug":"episode-1","sceneId":"letter","characterSlug":"postman","expectedRevision":1,"locale":"zh-CN","turns":[{"action":"speak","text":"信封里为什么是空的？"}]}`，响应为 `{"session":{"state":{"turns":[{"answer":"你先看看落款。"}]}}}`。旧源没有修订号时省略 `expectedRevision`，仍需核对场景的实际出场角色。请先升级试演服务，再升级工作台。
- 同机使用 KNOWLEDGE_CONTENT_BIN，指定上游 knowledge-content 可执行文件，另设 CONTENT_PUBLISH_DATABASE_URL 和 EDITOR_ROLEPLAY_MODEL_BASE_URL、EDITOR_ROLEPLAY_MODEL_MODEL、EDITOR_ROLEPLAY_MODEL_API_KEY。请同步升级 CLI。带修订号的试演只允许当前草稿与发布稿完全一致，另存过新草稿时请用已发布试演接口。生产优先给试演服务独立身份与预算。

## 单包试聊归因

将 `PLAYER_ORIGIN` 设为读者站 HTTPS 源站。推广链接带上分集、角色、场景、可编辑的首句和渠道参数。已发布角色稿生成的链接还会通过 `latestRevision` 固定发布修订。验收和重出沿用原场景，若角色、场景或修订已变更，请从最新发布稿重新选题。旧链接仍可使用，缺少场景的旧包只有在角色唯一对应一个场景时才能自动重出。用户首次发送时才确认观看进度。

编辑验收请点「内部试聊」。预览保留角色、场景、分集、修订和首问，移除全部 `utm_*` 参数并加上 `ops_preview=1`。`ops_draft` 只供浏览器区分不同图文包的验收草稿，不计入推广归因。对外使用「复制推广链接」或 ZIP 中的正式链接。拿正式链接做游客验收可能计入累计数据，历史自测记录无法按身份追溯剔除。

国内 H5 在主站按推广包和标签页会话去重。有效访问只统计成功打开合格试聊入口并允许统计的游客会话。读者关闭统计后停止后续归因。百度页面统计只附带经校验的 `utm_source`、`utm_medium` 和 `utm_campaign`。读者 API 单独处理 `utm_content` 中的推广包 UUID。旧站未采集的数据无法补回。工作台支持以下两种汇总方式。

- 由站点汇总任务 POST /api/metrics，带 `Authorization: Bearer <METRICS_TOKEN>`。
- 工作台每五分钟 GET PLAYER_METRICS_URL，带 `Authorization: Bearer <PLAYER_METRICS_TOKEN>`。上游返回相同的 JSON 结构。拉取时跳过本库不存在或过时的包。

```json
{
  "rows": [{
    "utmContent": "<pack-uuid>",
    "syncedAt": "2026-12-12T09:00:00Z",
    "clicks": 200,
    "guestTurn1Users": 118,
    "guestTurn2Users": 71,
    "guestTurn3Users": 46,
    "claimedUsers": 24,
    "registeredUsers": 19
  }]
}
```

首轮、两轮、三轮按同一游客会话中已完成的回答计数。重试同一请求和换个回答不增加轮数。开聊率等于完成首轮的会话数除以有效访问数。注册和已有账户登录都可能认领对话。`claimedUsers` 表示至少一轮后成功认领，兼容字段 `registeredUsers` 表示至少两轮后成功认领，均不能用于统计新增账户。旧快照可以省略 `guestTurn3Users` 和 `claimedUsers`，缺值和零分母在看板上显示为未知。

试聊漏斗仅纳入已发布包。选题建议按同渠道、每包至少 20 次已同步的有效访问筛选，按首轮开聊率排列。这一门槛只用于挑选下一次实验的参考素材，不能说明效果显著。混合渠道时可用 `/funnel 小红书` 单独查看。「带入创作室」保留渠道、角色、场景和首问供编辑核对，缺少可识别场景的旧链接需重新选题。

读者 API 拉取指标时把超过 90 天未活动的明细合入累计值。每批最多 500 条。相同时间相同数据重复投递无副作用，推送倒退或冲突的快照会整批拒绝。不要上报读者身份、聊天原文或游客凭据。

## 对话质量与复聊

应用读者库迁移 106，再更新国内 API、读者站和 Ops。打开漏斗时，工作台使用已有的 `PLAYER_METRICS_URL` 同级路径 `/api/internal/ops/roleplay-metrics` 和 `PLAYER_METRICS_TOKEN` 按需读取。只配置了累计值推送的环境需要另配读者站拉取地址与令牌。接口仅供编辑使用，返回分平台的合计与各作品角色汇总。未接入、加载失败和没有样本分别处理，不补零。演示环境隐藏此区块。

- 国内 H5 沿用统计偏好，内部预览不记录。iOS 需在新版「我的」主动开启。旧版本不回填。按平台区分读者，游客认领后同平台合并。访客凭据过期或换设备会影响复聊识别。统计表不写入提问、回复、邮箱或 IP。运行时每分钟分批清理满 30 天的明细。
- 近 28 天含北京时间今天，按结算时间入窗。首轮指尚未收到回答的会话中，服务端受理的发言。按读者、会话和同一请求去重，以保留记录中的首次结算日归组。原失败早于窗口而重试在窗口内时，成功回复计入活跃读者，不计入首答耗时。首次明确失败除以已确认结果的首轮请求，过期未确认另列。重试成功率只看明确失败后实际原样重试的请求。首次成功的 P50 和 P95 为服务端受理至回复入库的用时。网络中断、客户端等待、服务端受理前的拒绝无法由此推算。
- 以窗口内第一次成功对话为起点。全部角色按读者取一次，单角色按读者与该作品角色取一次，不能累加各角色人数。次日观察任意角色，第 1–7 天观察同作品同角色，第 1–14 天观察同作品集数加一的对话。每个分母只纳入整个观察期已结束的读者。最后一集、后续停播都会影响下一集指标。
- 这些指标独立于渠道与图文包筛选。录入新版本后才会积累样本，切勿把单个推广包的访问量用作全站复聊率的分母。

## 私网 Agent

广州部署按[接入手册](AGENT_GATEWAY.md)一起配置 `FOLIO_AGENT_OPS_URL`、`FOLIO_AGENT_OPS_TOKEN`，清空下面的旧网关参数和供应商密钥。工作台向 Agent 请求文字和图片，Agent 再调用硅谷 Magpie。

## 旧模式直接访问 Magpie

正式聊天框通过 Magpie 请求模型。广州 Docker 工作台可复用 Folio 的私网隧道。在容器中同时设置以下四项，保留 Pi 注册的 `OPS_OPENAI_MODEL` 作为 Responses 协议模板。工作台无需填写供应商的 `OPENAI_API_KEY`。

- `MAGPIE_BASE_URL` 为带 `/v1` 的网关地址。远程连接使用 HTTPS，本地隧道可使用回环地址或 `host.docker.internal`。
- `MAGPIE_API_KEY` 仅从服务器受限配置文件注入。
- `MAGPIE_CONTENT_MODEL` 为默认文字路由，例如 `codex/gpt-6-luna`。Pi 对话与后续工具调用使用同一路由。
- `MAGPIE_IMAGE_MODEL` 为默认图片路由，例如 `codex/gpt-image-2`。生成和编辑分别请求 `/images/generations` 和 `/images/edits`。

启用网关后，配置不全或请求失败都会终止本轮。部署前检查容器能通过隧道读取模型列表。`/v1/models` 可能只列出文字模型。支持图片输入不代表可以出图。R2 直传适配器只接受 `codex/gpt-image-2`，启用时图片下拉只列这一项。自动化测试使用模拟网关，不发送真实编辑内容。

### 原作还原与独立排版

广州部署使用直连 PostgreSQL 和私有 R2。先执行迁移 002，再更新应用。新会话默认原作还原。
用 @ 选集或打开已有图文包，选择原作还原，再上传已获授权的静态 PNG、JPEG 或 WebP（单张不超过 6 MB）。
本集截图仅限当前章节，同季服装和角色标准图按作品与角色共享。备注可记录衣着、表情或来源。
手选最多四张，按编号送入网关，第一张为主图。未手选时原作还原和剧情定格按本集、服装、标准图的顺序取一张。
自由创作可以无参考图。旧构图继续兼容历史海报。图 2 取无字底图中段。
新模式用程序生成 1080×1440 封面。编辑标题后点击「仅重新排版」或输入 /edit 排版 新标题，复用底图并保存独立草稿。
