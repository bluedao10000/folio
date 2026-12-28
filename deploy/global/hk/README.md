# story2u.xyz 香港读者站

香港服务器的 Nginx 终止 HTTPS，转发到 127.0.0.1:4380。源站证书由 Cloudflare Origin CA 签发，只适用于开启代理的域名。保留 origin.story2u.xyz 的原有绑定。数据库、登录、支付和角色对话仍在原海外后端。

## 版本与验证

- 在仓库根目录用 Node 24 运行 `npm -w @anime/global-web run check`。构建时导出 VITE_FOLIO_IMAGE_ORIGIN=https://img.codeiy.com、VITE_FOLIO_SITE_ORIGIN=https://story2u.xyz 和 FOLIO_WORKER_FULL_SITE=true，依次运行同一工作区的 build 和 build:worker。
- /opt/folio-hk/web 下放置 compose.yaml、runtime.mjs、server.mjs 和 dist/{site,cloudflare}。保留旧目录，切换后运行 `docker compose -p folio-hk up -d --force-recreate`。配置与证书单独存放在 /etc/folio-hk，禁止打包到前端。site.json 沿用海外 Worker 绑定，额外设置 FOLIO_SITEMAP_SUBREQUEST_BUDGET 为字符串 650。
- 在香港机运行 `bash /opt/folio-hk/web/smoke.sh origin` 定向检查。切换后去掉 origin 参数复测公网，确认响应带 X-Folio-Region: hk。支付只验证访客隔离。
- 两域名原先均绑定 folio-global-reader 的 production 环境。先切 www，验证 308 和 OAuth 307，再切根域。每次仅解绑对应的自定义域并创建同名代理 A 记录。出现 5xx、证书异常、登录失败或语言回退时，移除对应香港 A 记录并在旧 Worker 的域和路由中重新绑定该自定义域。核对公网健康、各语言和回调，确认香港标识消失。保留原 Worker、KV、密钥和其他域名记录。避免旧 Wrangler 配置自动重绑域名。

## 定时任务

- folio-sync.timer 每轮结束 30 分钟后再检查两个源站目录。目录改变或距全量核验 12 小时时重建快照，每次最多 1800 次请求。仅对变更字段调用翻译与复核。失败按目录指纹退避，最长 24 小时。已有审核结果按内容缓存。首次迁移仅归档事先列明、海外源站已不可见的章节。此后目录缩减会阻止更新。
- 香港机的模型入口为 `/etc/folio-hk/model.mjs`，与 Web 服务分开维护。更新入口前，将海外翻译服务的 IPv4 地址单独写入 `/etc/folio-hk/translator-host`，确认与专用 `known_hosts` 的条目一致、服务用户可读。模型通过香港机的专用 SSH 身份调用海外后端 /opt/folio-hk-translation/run。远端仅接受香港地址且强制执行翻译命令，禁用转发。模型凭证留在海外后端。停用时先停同步，再撤销专用 authorized_keys 记录。
- folio-health.timer 每 5 分钟检查本机 HTTPS、证书有效期、磁盘余量、同步状态和访客接口。连续两次本机探测失败才尝试恢复。用 `systemctl --failed` 和 `journalctl -u folio-sync -u folio-health` 查看故障。已确认原因并修复后可运行 `systemctl start folio-sync`，仍遵循退避时间。
- /var/lib/folio-hk/current 和 previous 指向校验过的译文目录。执行 `bash /opt/folio-hk/web/rollback.sh` 会暂停自动更新、验证并交换版本。复核后用 `systemctl start folio-sync.timer` 恢复。folio-backup.timer 每日保存一份版本快照至 /var/backups/folio-hk，保留最近三个不同版本。备份不含私钥或生产配置。
