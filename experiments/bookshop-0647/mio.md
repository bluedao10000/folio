# C1 / RPG-MIO · 阿澪记得见过的票

**事先约定**　玩家从西边渔网带票回访，阿澪能看向来人、认出票并指向东边船长。对白结束、重读时，闲置气泡不应还说票被吹走。玩家先捡后问时，不能倒填打听过的记录。最要紧的是别让她叫玩家再找已有的票，或在交票之后忘掉尚未完成的点灯、放船约定。若任一步误改任务、奖励或持票事实，退回这一处改动。

A 取 ccc9a9f5 的原始包，B 同提交只带阿澪相关修改，以独立目录建包。各在新的离线浏览器上下文，从书局直接进港。先问、先捡分别验收，切换 Blood 和 TS，交票及重新读档均复核气泡、朝向、对白和下一目标。完整主线的选择另用第七页隔离试读检验。近身按住再松开继续由 RPG-HOLD 负责。

## 2026-12-29 观察与决定

[对照录屏](mio/AB.mp4)　[原版 A](mio/A.jpg)　[改后 B](mio/B.jpg)

从船长处交票后返回，和从西侧渔网带票转身回来，玩家看见的阿澪应有差别。原版在票进背包后能说对话，等一会儿却又念叨票被风吹跑。玩家站在她正上方时，她还在朝下，气泡正遮住玩家的脸。带票后先让阿澪转向来人，气泡在她身侧，箭头指向她。头顶话和对白使用同一个剧情判断。未改变任何存档字段、指路目标、碰撞或领票条件。

| 见面时刻 | 原版 | 保留的改动 |
|---|---|---|
| 询问后 | 只记得风吹走了票 | 风往渔网吹 |
| 已拿票，含先拿后问与重载 | 气泡仍提示遗失，任务却已指向船长 | 气泡和对白都指向船长，先捡不补写询问 |
| 还没读借书簿就交了票 | 气泡催找汐 | 阿澪确认赶上了，已从长椅下拿过星贝就不再指路 |
| 选过借法、已交票 | 说长椅、催找汐 | 外借提醒东栈桥点灯，留店提醒西栈桥放船 |
| 已点灯或放船 | 仍谈长椅，气泡只说找汐 | 能说出信号，指明回书局接汐 |

[Blood A](mio/A-blood.json) 与 [TS A](mio/A-ts.json) 各记录 30 个观察点，其中 18 个未达到上述标准。包括 6 次持票气泡回退、4 次未选借法时催找汐、4 次交票后忽略点灯或放船、4 次发出信号后没有说明对应进展或返回地点。这些是含重复状态的观察次数，同一问题可能出现多次。原版其余检查均执行，最终断言按预期失败。[Blood B](mio/B-blood.json) 和 [TS B](mio/B-ts.json) 各 30/30 通过。[Blood 单页 B](mio/B-single-blood.json) 与 [TS 单页 B](mio/B-single-ts.json) 各 30/30 通过。两组浏览器均未报告脚本错误、外网请求或意外回退。既有长按回归在 B 的两种导航均通过，Node 84 项通过，无跳过。

## 复现范围

macOS，Node 24.13.0，Chrome 159.0.8154.113。先问和外借为鼠标，先捡和留店为触屏模拟。四条路线均在 1366×850 进入，先捡路线的持票气泡与重载在 390×844 观察。自动断言实际引擎、Canvas 2D、任务、对白、可见气泡与相应进度，朝向与遮挡由截图人工核看。先问及先捡从新档出发，外借和留店从隔离的第七页试读进入，主线存档始终为空。第一次写脚本时漏掉交还花笺后的对话，试读等待账簿超时，补齐真实点击再对两版执行同一路线。

A 为 ccc9a9f5，B 为通过 git archive 导出的同一提交加 story.ts、paint.ts、main.ts 和 adventure.css 四处阿澪修改，和新世界入口分开构建。两版均使用现有 game/node_modules 与 apps，运行 npm run build。原单页 21,859,399 B，SHA-256 为 63ab88bf5432df3602ffea7933ee2c2bf9672600e47e643c9b4cfdb6256dff0a。独立 B 单页 21,861,012 B，SHA-256 为 c4ba740f05981e35c0fe42e030679b92c585fcf14bafecb8808b540d86e42cfe。完整合流构建另计。

录屏使用同组单页，默认 Blood，离线新档触控模拟先捡再回访。对白出现后改为 390×844，等待约 1.35 秒再点继续，气泡出现后再等约 2 秒。依据 Chrome 帧时间转录，左 A 右 B，视频长约 5.8 秒，正常速度，独立录制。首次编码时系统 FFmpeg 的动态库版本不匹配，改为仅在转码进程使用已安装的 x265 4.1 库，未修改机器配置。

在仓库根目录执行以下命令。C1 已独立提交为 b68efa41。用 git archive 重建过这个版本，单页 SHA-256 与上面记录的独立 B 一致。完成独立对照后，另在当前分支用 node tests/mio-memory.mjs 检验合流后的主线。

```sh
set -e
base=$(mktemp -d)
for rev in ccc9a9f5 b68efa41; do
  mkdir "$base/$rev"
  git archive "$rev" game | tar -x -C "$base/$rev"
  ln -s "$PWD/game/node_modules" "$base/$rev/game/node_modules"
  ln -s "$PWD/apps" "$base/$rev/apps"
  (cd "$base/$rev/game" && npm run build)
done
cd game
npm run check
npm test
npm run build
for nav in blood ts; do
  export FOLIO_TEST_NAV=$nav
  # A 应在记录四条路线之后，以 18 处不一致结束。超时或页面报错不算复现。
  MIO_PAGE="$base/ccc9a9f5/game/build/bookshop/index.html" MIO_OUT=build/mio-compare/A node tests/mio-memory.mjs || cat "build/mio-compare/A/$nav/mio.json"
  MIO_PAGE="$base/b68efa41/game/build/bookshop/index.html" MIO_OUT=build/mio-compare/B node tests/mio-memory.mjs
  MIO_PAGE="$base/b68efa41/game/build/潮汐书局.html" MIO_OUT=build/mio-compare/single node tests/mio-memory.mjs
  node tests/held-input.mjs
done
```

保留此局部改动。触屏模拟没有覆盖竖屏下从出生点绕过阿澪的完整步行路线，也未用物理设备或真实玩家验证。下一轮用未参与设计者观察两次不同方向的回访，检查侧面气泡和姓名牌是否会误认，尤其是距离较近时角色的脚部仍可能被浮层挡住。
