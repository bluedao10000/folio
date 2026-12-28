# Cloudflare 私网与 DNS

公网域名和 Nginx 的部署参数按[网关手册](../gateway/README.md)配置。已有 Cloudflare Mesh 继续为制作、备份、发布与网关私网连接提供节点身份和加密传输。

每台已注册节点沿用自己的注册状态卷与环境文件。[基础 Compose](mesh/compose.yaml) 启动连接器，业务按需要叠加[发布和备份中继](mesh/operations.yaml)或[公网网关私网中继](../gateway/mesh/README.md)。Gateway 策略只放行已登记源、目标和端口。[发布与备份策略脚本](mesh/configure-peer.py)

```sh
docker compose -f compose.yaml -f operations.yaml --profile "$ROLE" config --quiet
docker compose -f compose.yaml -f operations.yaml --profile "$ROLE" up -d
```

数据库备份用受限账户做只读校验。定稿投递按[发布手册](../../apps/api/content/admin/ops/reader-release/README.md)核对唯一回执、章节、段落锚点和图片摘要。

## 匿名首页的 Cache Rule

仅在国内读者站网关和 Reader 更新后启用。将下面的示例域名换成部署的 `PUBLIC_HOST`。在该域名的 Caching → Cache Rules 创建一条规则，选择 Eligible for cache。Edge TTL 选择 Use cache-control header if present, bypass cache if not。打开 Do not serve stale content while updating。不要强制覆盖 Edge TTL、Browser TTL 或开启过期回送。保留完整缓存键。缓存规则还须在 Cookie、授权或 Range 请求到达缓存之前排除它们，仅靠响应头无法保护已经填入的条目。

```text
(ssl and cf.edge.server_port eq 443 and http.host eq "www.folio.example" and http.request.method eq "GET" and raw.http.request.uri eq "/" and http.request.uri eq "/" and not http.request.headers.truncated and not any(lower(http.request.headers.names[*])[*] in {"cookie" "authorization" "range" "if-range"}))
```

- 按顺序用两个不带任何凭据的 GET 验收。观察 `CF-Cache-Status` 从 MISS 到 HIT、相同的入口脚本、递增的 `Age` 和浏览器的 `Cache-Control: no-cache, must-revalidate`。CDN HIT 里的 `X-Folio-Home-Cache` 是填充时的快照。等待 30 秒再验证新一轮回源和首页数据时间。
- 用占位 Cookie、Authorization、Range、有查询参数的 GET 及 HEAD 分别复测，必须没有 CDN HIT 和 Age。核对详情、登录和私有读取未受影响。禁用规则即可回退 CDN，重新启用前至少等一个有效期。必要时只清理完整的 HTTPS 首页 URL。
- 发布 H5 只使用 `deploy/production.sh`。验收期间 `site/.folio-home-pending` 存在，网关向 Cloudflare 返回 no-store。留 33 秒让旧的整页副本过期，再在原 URL 校验入口。只有提交或恢复完成才移除标记。用 `node --test tests/quality/home-release.test.mjs` 演练切换和定时回滚。
- 紧急撤回时先禁用首页规则，在业务撤回后等待网关 15 秒旧副本过期，检查去掉参数的实际公开首页，按 URL 清理上游 CDN 存量后再启用。还可通过更换网关首页缓存键和重载立即隔离旧网关副本。若上游仍在提供旧内容，应先处理来源。详情、权限和会话不使用这条缓存规则。
