# 猫猫陪聊实机演示

视频录自当前分支构建的读者站。镜头从 390 × 844 的手机页面截取对话卡片，触屏点按、小人运动、输入、会话创建、接话选择和「✦ 态度松动」都由实际客户端渲染。录制器只添加触点光圈和片尾署名。

## 在仓库根目录复现

需要 Node 24、已安装的工作区依赖、Python 3、Chromium、中文字体、支持 libx264 与 AAC 的 FFmpeg、ffprobe 和 libwebp 的 img2webp。macOS 使用苹方，其他系统建议安装 Noto Sans CJK SC。若本机没有浏览器缓存，将 `CHROME_BIN` 设为可执行文件路径。

```sh
export CHROME_BIN="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
export FOLIO_SITE_DOMAIN=example.org
export VITE_IMAGE_PUBLIC_ORIGIN=https://img.example.org
export VITE_MEDIA_PUBLIC_ORIGIN=https://media.example.org
npm run build:web
npm run check -w @anime/web
node tools/maomao/record.mjs --proof
node tools/maomao/record.mjs
node tools/maomao/export.mjs
```

片尾域名按 `MAOMAO_CTA_DOMAIN`、本地 `.local/site-domain`、`example.org` 的顺序选取。它只用于画面署名。录制使用本地回环 HTTP 服务，阻止发往外部的浏览器请求。若 FFmpeg 缺少动态库，请先确认当前终端下的 `ffmpeg -version` 和 `ffprobe -version` 均可运行。

## 录制内容与边界

- 默认入口是猫猫角色页，场景取自公开的第 12 集「星空下的长椅」第 2 版开场。演示采用已看完该集的虚拟读者和仓库里的备用头像。没有真实账号、线上写入或付费模型调用。
- `fixture.mjs` 提供本地接口数据。三轮回复、动作提示、情绪、态度变化和两条追问均为预设演示剧情。等待约 0.7 秒是剪辑节奏，不能用来估计在线服务的速度。请在对外发布时注明演示使用预设对白。
- `record.mjs` 驱动 Chromium 虚拟时钟、触屏及 CDP 输入。0–3 秒双点翻滚、抛籽开花，3–10 秒问簪子，10–18 秒用药材换故事，18–25 秒点「怎么接？」并追问。片尾定格 1.8 秒。预演会跑全程，仅保存 25 张抽帧。资源解码和页面调度时序可能让闲置动作、蝴蝶位置及相应拟音略有变化，每次录制均按实际动作重新取时。
- `foley.py` 依据实际动作帧合成轻木敲击、抛落、气泡、开花和风铃等音效。音轨为 48 kHz 立体声，无背景音乐。
- `export.mjs` 从 1170 × 2082 的无损源帧输出 1080 × 1920、30 fps 的 H.264 视频。它核对流格式、时长、帧数，逐帧检查舞台固定道具，检查每个拟音落点并抽取 16 张关键帧。README 使用同批源帧的 10.5–20.5 秒片段，720 × 1280、15 fps、无限循环，超过 5 MB 时停止交付。

## 文件

默认输出目录为 `.local/maomao/`，可以用 `MAOMAO_BUILD` 更改。每次录制覆盖该目录下对应文件，完整录制约需 1 GB 临时空间。

| 文件 | 用途 |
| --- | --- |
| `maomao-companion-chat.mp4` | 25 秒竖屏成片 |
| `keyframes.png`、`keyframes/` | 总览和全尺寸抽帧，时间表见 `keyframes/times.json` |
| `timeline.json`、`events.json` | 逐帧状态与拟音时间 |
| `ffprobe.json` | 编码和流校验数据 |
| `docs/assets/demo.webp` | 固定写入仓库根目录下的 README 动图 |

如只修改了拟音或输出参数，保留 `frames/`、`timeline.json` 和 `events.json` 即可重新运行导出步骤。
