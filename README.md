# Folio 时光

读者看完一集后，可以选一幕找角色说话、切换剧情问答，或押宝下一集。

## 猫猫陪聊

一包曼陀罗干叶，能换来多少关于壬氏那支簪子的故事？

<p align="center">
  <a href="https://media.codeiy.com/published/v1/readme/maomao/93b19291e8035e75/maomao-companion-chat.mp4">
    <img src="https://media.codeiy.com/published/v1/readme/maomao/d4dbd84982245a30/demo.webp" width="270" alt="猫猫听到曼陀罗干叶后翻滚，态度松动。点击动图播放完整有声演示。">
  </a>
</p>

**[▶ 播放有声演示（25 秒）](https://media.codeiy.com/published/v1/readme/maomao/93b19291e8035e75/maomao-companion-chat.mp4)** · [查看 16 张关键帧](https://media.codeiy.com/published/v1/readme/maomao/48922d6622e45762/keyframes.png) · [录制与验证方法](tools/maomao/README.md)

上方是 10 秒循环预览。演示录自本地角色页，使用预设对白和回复时间。

## 项目结构

| 目录 | 职责 |
| --- | --- |
| [apps/web](docs/reader.md)、[apps/ios](apps/ios) | 国内站、首屏渲染、原生客户端 |
| [apps/web/sites/global](apps/web/sites/global)、[apps/api/global](apps/api/global) | [国际站](docs/global-deploy.md)的四语入口、Google 登录、PayPal 与 Base USDC |
| [apps/ops](apps/ops/README.md) | 运营工作台、试演、发布与制图任务，见[私网部署](docs/ops-deploy.md) |
| [apps/api](apps/api) | 账号、会话、会员、计费与读者业务 |
| [apps/api/content](docs/content.md) | 同一业务 API 内的编目、分集、修订、发布、撤回和管理命令 |
| [apps/agent](apps/agent/README.md) | 角色对话、问答、评测和制图工具 |
| [apps/image](apps/image) | 媒体工具 |
| [db](db)、[deploy](deploy/README.md) | 分域数据库迁移、构建和部署 |

仓库根目录统一管理 Go 模块和 npm 工作区。旧内容服务可独立启动，迁移期间可按接口切回。详见[重构计划与广州部署边界](docs/folio-refactor.md)。

## 本地启动

在仓库根目录使用 Go 1.25、Node 24.13+（24.x）、Python 3 和 PostgreSQL 17。
先按[内容库说明](docs/content.md)初始化一个隔离数据库，再按[读者站说明](docs/reader.md)启动 Web 和业务 API。不要复用生产环境的凭据或数据。

## 验证

日常提交和 PR 在本地按改动范围验证。推送到 `main`、创建或更新 PR 都不会自动运行 GitHub Actions。需要远程回归时，在 Actions 中选择对应工作流和分支，点击「Run workflow」。Player 和 Core 可按 `scope` 选择单项或全部。同一工作流、分支和范围重复启动时，只保留最新一次运行。

提交前可运行 `python3 tools/check_public_repository.py` 检查暂存的文件，或运行 `git config core.hooksPath .githooks` 启用仓库的提交前检查。

将 KNOWLEDGE_TEST_DATABASE_URL 指向允许创建临时 schema 的隔离 PostgreSQL 库。以下分集测试各自创建临时数据库，需要 PATH 中有 PostgreSQL 服务端工具。

```sh
npm ci
GOFLAGS=-p=1 npm run check
npm run check:global
node tests/global-reader.mjs
npm run build:reader-api -w @anime/web
python3 tests/episode_workflow.py --tcp --web
python3 tests/episode_workflow.py --tcp --embedded --web
npm run install:ops
npm run check:ops
npm run test:ops-handoff
python3 tools/check_public_repository.py --index
```


国际站按[恢复说明](docs/folio-refactor.md#p3-国际站)独立构建。上面的登录联调要求显式提供回环地址和端口的 PostgreSQL 测试连接，并使用可创建临时数据库的测试账号。所有 OAuth 重定向只验证目标及回调状态。支付测试使用隔离夹具。
