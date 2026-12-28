# Folio Chat Companion 批量制图与 Ops CDN 分发流水线

将「线上作品/角色目录 → Q 版参考图与多动作精灵图生成 → 自动抠图对齐与硬门禁质检 → Ops 审核入库 → R2 CDN 独立分发 → H5/多端零发版上线」串成一条幂等、可断点续跑的流水线。

## 目录分工

| 脚本 | 职责 |
| :--- | :--- |
| `sync_catalog.py` | 拉取线上（或本地快照）作品与角色目录、下载官方立绘并生成每角色 `spec.json` 与 `roster.json` |
| `generate_batch.py` | 带上限控制（`--max-images`）和回执幂等的批量生图器，支持 `prompt-pack` / `gemini` / `openai`（Magpie）/ `ark` |
| `normalize_pack.py` | 通用角色无关的抠图去紫边/去绿边、跨动作等比缩放、躯干居中、脚底对齐、`atlas.png/json` + `fallback.png` + `character.json` 编译及 QA 接触表生成 |
| `run_batch.py` | 统一入口：串联 `sync` / `generate` / `normalize` / `review`（生成可视化动画验收页 `review.html`）/ `stage-ops` |

## 本地制包引擎

`normalize` 和 `normalize_pack.py --char-dir …` 默认使用 `auto`，每个角色先尝试本机 Blood 库。没有安装库也能完成制包。[Blood 实现](native/mask.blood) 只负责四邻域边界泛洪和八邻域前景去碎片。颜色、去溢色、透明素材直通、修复、缩放、PNG 编码和质检仍由原制包器处理。

| 参数 | 行为 |
| --- | --- |
| 省略或 `--engine auto` | 先试 Blood。库不可用、调用失败或原生进程崩溃时，丢弃本次临时输出，用新进程从原始输入重做整个角色。输入错误、质检或 Node 校验失败均不重试。 |
| `--engine python` | 强制使用 Python，跳过动态库加载。需要手动回退时使用此参数。 |
| `--engine blood` | 强制使用本地动态库。加载、调用或子进程失败会使该角色失败，适合验收。 |

在制包机的仓库根目录构建本机库。已验证环境为 Apple Silicon macOS、Blood 0.0.25、Xcode Command Line Tools、Node 24 和安装了 [Python 依赖](requirements.txt) 的 Python 3.12。制包时不会联网下载或自动编译。库位于 Git 忽略目录，部署 H5 不会更新它。

```sh
out="$PWD/.local/companion-blood"
mkdir -p "$out"
(
  set -e
  cd tools/companion-pipeline/native
  blood check
  blood lint
  blood test --engine native --release
  blood build chroma --emit cdylib --emit-header "$out/chroma.h" -o "$out/libchroma.dylib"
)
python3 tools/companion-pipeline/run_batch.py normalize --workspace .local/companion-batch
```

只加载可信的本机构建。可用 `FOLIO_CHROMA_LIB` 指定其他库路径，强制 Python 时忽略它。默认模式及强制 Blood 都要求运行 Node 校验。只有显式指定 `--engine python` 才允许使用原有调试参数 `--skip-validator`。

`auto` 和 `blood` 在制包进程退出后才启动校验器，要求其返回成功且 PASS 匹配当前角色和版本。通过后才更新对应的动作图、包和 QA 文件，保留自定义修复图。不要并发写同一角色。失败时旧包可能仍在，请以本次退出码和逐角色结果为准。

标准错误中的 `CHROMA` 行记录实际引擎、调用次数、进程 ID 及质检结论。发生回退时另有 `fallback`、`failed_worker_pid` 和 `failed_worker_returncode`。诊断不写入交付文件。只做本地制包时到 `normalize` 为止。参见 [P2 回归与故障演练](../../experiments/blood-chroma/P2.md)。

## 标准操作流程

```bash
# 1. 同步线上作品目录与角色立绘到本地工作区（幂等，已存在资产不会覆盖）
python3 tools/companion-pipeline/run_batch.py sync \
  --workspace .local/companion-batch \
  --api-origin https://www.example.org \
  --image-origin https://img.example.org \
  --preset full

# 2a. 零费用导出 Prompt 包（交给 Nano Banana 3 子代理或人工生图）
python3 tools/companion-pipeline/run_batch.py generate \
  --workspace .local/companion-batch \
  --provider prompt-pack \
  --character apothecary-diaries-s3-2026/jinshi

# 2b. 或直接调用生图 API（强制带上限，支持 --dry-run 预览）
python3 tools/companion-pipeline/run_batch.py generate \
  --workspace .local/companion-batch \
  --provider gemini \
  --character apothecary-diaries-s3-2026/jinshi \
  --max-images 5 --dry-run

# 3. 批量抠图、脚底对齐、导出标准角色包并过 Node 校验门禁
python3 tools/companion-pipeline/run_batch.py normalize \
  --workspace .local/companion-batch

# 4. 生成可视化验收面板并浏览器肉眼复核
python3 tools/companion-pipeline/run_batch.py review \
  --workspace .local/companion-batch

# 5. 提交到 Folio Ops 审核并发布到公共 R2 CDN（无需重新构建前端！）
python3 tools/companion-pipeline/run_batch.py stage-ops \
  --workspace .local/companion-batch \
  --ops-origin http://127.0.0.1:3000 \
  --character apothecary-diaries-s3-2026/jinshi
```

也可以直接使用 Ops CLI 直接完成入库、审核与 CDN 发布（包括迁移现有猫猫包到 CDN）：

```bash
npm --prefix apps/ops run companion:publish -- \
  --pack-dir apps/web/src/features/worlds/companion/packs/apothecary-diaries-s3-2026/maomao \
  --approve --publish --enable-global
```
