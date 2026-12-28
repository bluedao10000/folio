# Folio 公网 Nginx

`www.folio.example` 由入口节点 Nginx 提供 Vite 构建的 SPA。业务节点运行 Gin、Reader API 和图片库。公开响应式 WebP 与 PDF 通过 `media.folio.example` 从 R2 直读，原图和自定义转换请求经 `img.folio.example` 回源。图片管理只在业务节点受限网络使用。旧工作台和编辑路径返回 404。[R2 发布与回填](../cloudflare/published-images/README.md)

## 部署前准备

1. 将两个域名指向经核实的 Nginx 入口，准备覆盖两域名的公共 CA 完整证书链及私钥。普通 Docker 入口监听 80/443。按防火墙和证书签发流程放行所需端口。
2. 复制 [.env.example](.env.example) 到权限受限的 settings。填写 `API_UPSTREAM`、`READER_API_UPSTREAM` 和 `IMAGE_UPSTREAM`。端点可使用私网 TCP 或 Nginx 可访问的 Unix socket。填写图片上游的 `IMAGE_UPSTREAM_HOST`。上游若使用 HTTPS，设置 `IMAGE_UPSTREAM_SCHEME=https`，Host 同时用于 SNI 及证书校验，私有 CA 用 `UPSTREAM_CA_BUNDLE` 指定容器内可读路径。HTTP 上游应经受限加密 Mesh 或同机私网。
3. 启动 [业务节点私网服务](../origin/README.md)。如采用现有 Mesh，使用 [中继配置](mesh/README.md)。从网关验证发现 API、读者业务服务和图片库就绪。管理 API 的 token 只交给业务节点资产调用者。
4. 在维护窗口暂停正式发布。从读者数据库导出已发布的图片引用，并准备对应 JPEG、WebP 原件。归档根目录和读者库 DSN 均由运维按实际挂载配置。图片原件导入和核验完成后再开放两个域名，并恢复单集投递。

```sh
psql "$READER_INVENTORY_DSN" -X -At -v ON_ERROR_STOP=1 \
  -f deploy/gateway/scripts/published-images.sql > published-images.txt
# 在能访问业务节点管理端口的私有环境中设置 IMAGE_ADMIN_URL 和 IMAGE_API_TOKEN。
python3 deploy/gateway/scripts/seed-images.py published-images.txt \
  --scene-archive "$SCENE_ARCHIVE" --portrait-archive "$PORTRAIT_ARCHIVE"
# 使用相同参数加 --verify-only 可以复查 SHA-256。
```

脚本同时导入仓库的原创插画和品牌位图，校验每个有摘要的归档文件，缺图时中止。JPEG 文件名为 SHA-256，WebP 文件名为 SHA-256 加 `.webp`。原件不联网下载。新增原创位图后运行 `node apps/web/generate-images.mjs` 并上传该版本的图片。

## Docker

```sh
deploy/gateway/scripts/deploy.sh docker /etc/folio-edge/settings
```

`EDGE_CONFIG_DIR`、`EDGE_TLS_DIR`、`EDGE_RELAY_DIR` 必须是宿主机绝对路径。证书目录提供 `fullchain.pem`、`privkey.pem`。纯 TCP 场景也需创建一个空的 relay 目录。Nginx worker UID 1000，需要目录遍历权限和连接 socket 的权限。部署脚本构建镜像、验证 Compose 与 Nginx 配置，再替换唯一 Nginx 容器。CI 产出 `folio-static-site` 并运行隔离验证。正式部署在已配置入口执行。

## 独立 Nginx

使用带 HTTP/2 模块的 Nginx 1.25.1 或以上版本，并准备 Node 24、Python 3、rsync。设置 `NGINX_WORKER_USER`、`TLS_FULLCHAIN`、`TLS_PRIVATE_KEY`、`EDGE_CONFIG_DIR`。确保 worker 可写 `IMAGE_CACHE_DIR` 和 `HOME_CACHE_DIR` 且可读 `SITE_ROOT`。以能管理 Nginx 的账号运行下令，所用服务单元应以同一 `nginx.conf` 启动。

```sh
deploy/gateway/scripts/deploy.sh native /etc/folio-edge/settings
```

也可从 CI 解包 `folio-static-site` 到 `SITE_ROOT`，执行渲染、`nginx -t -c "$EDGE_CONFIG_DIR/nginx.conf"` 和同配置加载。证书轮换同样触发 Nginx reload。

## 复用本机 Cloudflare Tunnel

入口节点生产入口可由现有 Tunnel 接收两个公开域名，Nginx 仅监听宿主机回环。渲染时设置 `CLOUDFLARE_LOCAL_TUNNEL=1`，并填写实际 `HTTP_LISTEN`、`HTTPS_LISTEN` 回环端口。容器使用宿主机网络并明确配置可访问 Mesh socket 的 worker UID/GID。Cloudflared 的每个 ingress 使用 HTTPS 本机端口，设置对应的 `originServerName` 和 `httpHostHeader`，通过 `caPool` 校验本机证书。Nginx 读取 Tunnel 提供的客户端地址，把公网 HTTP 请求重定向到同域 HTTPS。

`www` 与 `img` 的代理 DNS 记录指向同一 Tunnel。切换前先从公网校验图片证书、原件摘要和变体，再切换站点入口。切换时暂停发布定时器，确认在途任务完成并更新发送端和接收端，验证公开读链路后恢复。

## 业务节点公开读取直连

经[业务节点入口](../origin/README.md#入口节点直连公开读取)验证后，在入口节点设置 `PUBLIC_READ_UPSTREAM` 为业务节点公网地址和 TCP 端口，`PUBLIC_READ_TLS_NAME` 为证书 SAN，`PUBLIC_READ_CA_BUNDLE` 为 Nginx 可读的专用信任证书路径。重新渲染并验证 Nginx 配置后加载。该设置适用于公开 HTML、索引和 Gin 查询。认证、iOS、支付通知与图片回源仍使用私网服务。移除三个设置再渲染和加载，公开查询即恢复走私网。

## 路由、缓存与验收

| 入口 | 行为 |
| --- | --- |
| `www /` | 仅无参数、无 Cookie、无授权和范围头的 GET 可以填充缓存。网关 15 秒，[Cloudflare 首页规则](../cloudflare/README.md#匿名首页的-cache-rule)最多 30 秒。过期同步刷新。周更或最新数据缺失、生成超过 5 秒时不缓存。Reader API 将首页卡片写入 HTML，首次打开时 SPA 直接使用这份数据。浏览器每次重新验证 HTML，可通过 `X-Folio-Home-Cache` 核对网关命中 |
| `www /works`、`www /characters` | Reader API 在 HTML 中附带本次筛选后的目录数据。仅首载时使用，类型、关键词或作品不匹配时通过同源公开 API 重新读取 |
| `www /work/*` | Reader API 生成公开 HTML。作品、角色和场景页提前请求各自的同源公开详情。分集仍按原有观看与剧透边界加载 |
| `www /assets/*` | 仅返回存在的文件，带构建 hash 的文件缓存一年，Gzip 压缩文本资源 |
| `GET /reader-auth/roleplay/:work/:chapter/status` | 每个客户端 IP 独立限流，每秒 10 次，允许突发 30 次。角色查询与预览仍经私网 Reader API 校验，不缓存，不占用登录与会话写入额度 |
| `www /reader-auth/*`、`/ios-account/*`、`/ios-data/*`、`/api/billing/alipay/notify` | 私网 Reader API 保留 Cookie、App 凭证和支付原始表单。iOS 上线须使用支持独立图片域名的客户端版本 |
| `img /i/*` | 清单内公开尺寸链接跳转到 R2 自定义域名。业务节点源站转发 Range 和验证器并保留源 Content-Type。Nginx 仅缓存明确公开的完整响应。签名、携带凭据及 Range 请求绕过共享缓存 |
| `/healthz`、`/readyz` | 检查 Nginx 与各站就绪。站点就绪检查入口 HTML，图片就绪请求业务节点 |
| 两站 HTTPS | 未知主机拒绝，HTTP 升级到 HTTPS。图片 CORS 允许配置的站点 Origin，公开图片可跨域嵌入 |

若接入 CDN，保留全部查询参数作为缓存键，遵守源 Cache-Control，对签名、Cookie、Authorization、Range 请求绕过共享缓存。CDN 与源站采用校验源证书的 HTTPS。启用上游真实客户端地址时，只信任已核对的 CDN 代理网段。网关磁盘缓存和业务节点衍生缓存各有独立容量。

```sh
deploy/gateway/tests/smoke.sh
curl -fsS https://www.folio.example/readyz
curl -fsS https://img.folio.example/readyz
curl -sSI "https://img.folio.example/i/$PUBLIC_IMAGE_SHA?format=webp&w=600"
```

公网验收应在移动端直达分集和场景，核对角色入口与剧情问答。用真实样本核对响应摘要、图片缓存命中、登录与支付回调，并确认两个域名对外提供完整证书链。访问日志记录规范化路径、上游状态、耗时与缓存状态。

使用 Playwright 运行 390px 浏览器用例时，运行 `npm ci` 并设置 `EDGE_SMOKE_BROWSER=1`，默认使用本机 Chrome。浏览器用例使用隔离监听器，并记录独立图片域名的实际资源请求。

设置 `EDGE_SMOKE_DIRECT=1` 可在隔离环境验证直连 TLS、业务节点来源限制和公开读取白名单。

### 首屏加载与定位

Nginx 在公开 HTML 里通过 SSI 插入本版 `folio-assets.html`。构建时将不超过 32 KiB 且没有外部引用的入口样式随 HTML 发送，以减少首次绘制前的往返。独立的 SPA 入口仍链接可缓存的样式文件。作品和对话样式随路由加载。HTML 变大会增加重复访问的传输量，验收时同时比较冷启动首次绘制和再次访问的 HTML 大小。

判断首字节慢在哪里时，按路径、响应码、首页缓存命中状态分组，比较同一时段客户端首字节与网关日志的中位数和 P95。日志单位为秒，`rt` 是请求总耗时，`uct` 是上游建连耗时，`uht` 是收到上游响应头的耗时，`urt` 是上游响应总耗时。这些时间有重叠，不能相加。命中网关缓存时上游时间可能为 `-`。若命中时网关很快而客户端仍慢，按访问地区与 CDN 节点进一步排查。

H5、Reader API 和 Go 服务可分别发布和回退。新 H5 遇到旧 HTML 时继续从公开 API 获取目录，旧 H5 会忽略新数据。两端都更新后，普通目录直达在浏览器中应有零次 `/api/v1/knowledge/discovery` 请求。国内 Go 服务仅在内嵌内容读取模式下跳过普通状态查询不使用的场景开场白。显式预览与独立 HTTP 内容服务沿用原路径。回退对应版本即可，无数据库迁移。

### 角色状态限流的发布与回退

首页同时核对多位角色的可聊分集时，读者仍应能登录。原来两类请求共用额度，同一 IP 的状态查询达到上限时，登录也可能收到 429。两类请求现在各保留每秒 10 次、突发 30 次的上限。

在隔离环境运行 `deploy/gateway/tests/smoke.sh`。`EDGE-HOME-01` 验证匿名首页缓存、凭据与范围请求隔离、浏览器重新验证和 CDN 缓存头。 `EDGE-STATUS-01` 使用真实 TLS 网关和 Reader API，业务接口与微信登录由本地 HTTP 夹具替代。它验证状态查询限流后同一连接仍能发起登录、匿名会话读取仍被拒绝，且重复预览可读到新修订。不要在生产环境运行突发请求测试。

H5 发布脚本不会更新网关。单独发布网关时，保留上一版渲染好的 `nginx.conf` 和 `routes.conf`，同时更新两者，通过 `nginx -t` 后再重载。按路径分别观察状态查询、登录与会话写入的 429 比例，以及 Reader API 上游耗时和 5xx 比例。若异常，成对恢复上一版配置，复查后重载，恢复共用限流。无需更新数据库。
