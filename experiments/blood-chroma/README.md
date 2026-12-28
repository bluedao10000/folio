# Blood 角色抠图对照实验

目的是在不改变任何角色像素的前提下，测量两段原生循环对完整制包的影响。最容易漏掉的问题是发丝间的空隙、对角连接和贴边衣饰发生变化，但角色包仍能通过通用校验。为此同时检查两个中间掩码、原尺寸 RGBA、最终图集和质检结果。

初始[实验结果](RESULTS.md)、[P0 三组对照](P0.md)和 [P1 正式工具回归](P1.md)保留当时的测量口径。[P2](P2.md) 起默认使用 `auto`，优先加载本地 Blood 库。P1 的对照脚本现显式指定 Python 或 Blood，以便复测。两组共用颜色计算、修复、缩放、编码、质检和 [Node 校验器](../../apps/web/scripts/validate-companion-packs.mjs)。实验只写临时副本和本地报告，不调用生图服务、Ops 或 CDN。

## 复现

在 Apple Silicon macOS 上使用 Blood 0.0.25、Xcode Command Line Tools、Node 24 和装有 [NumPy 与 Pillow](../../tools/companion-pipeline/requirements.txt) 的 Python 3.12。用环境变量 `PY` 选择解释器。以下命令从仓库根目录执行。

```sh
set -eu
PY="${PY:-python3}"
mkdir -p .local
out="$(mktemp -d "$PWD/.local/blood-chroma.XXXXXXXX")"
echo "$out"
(
  cd experiments/blood-chroma/native
  blood test --engine native --release
  blood check
  blood lint
  blood build chroma --emit cdylib --emit-header "$out/chroma.h" -o "$out/libchroma.dylib"
)
"$PY" -B experiments/blood-chroma/verify.py "$out/libchroma.dylib" "$out/masks.json"
"$PY" -B experiments/blood-chroma/bench.py "$out/libchroma.dylib" "$out/full"
```

默认只用仓库里的[猫猫素材](../../examples/chat-companion/art/source)和[校正数据](../../examples/chat-companion/art/calibration.json)，配合通用制包器的 full 动作配置，生成 24 帧并处理 3 张替换图。只比较同一制包器的两个版本，不与手工调整过的线上图集比较。

要加测本地批次，在两个 Python 命令末尾都加 `--local`。只有已存在的 `.local/companion-batch/characters/<work>/<character>/spec.json` 和带图片的 `raw_chroma/` 才参加。不要为了复现执行付费生图或发布。验算可用 `--jobs 5` 并行；完整计时始终串行，可用 `--rounds 3` 重复。每次使用新的报告目录，避免与之前的数据混用。

## 实验场景

- **CHROMA-01** 在 [mask.blood](native/mask.blood) 中实现四邻域边界泛洪与八邻域前景筛选。只保留面积至少为 `max(25, largest // 500)` 的连通块。Blood 测试覆盖对角、单行单列、碎片临界值、最大块最后出现、行边界和非法输入。
- **CHROMA-02** 用 [verify.py](verify.py) 将同一个输入交给 Python 和 Blood。逐个字节比较两组二值掩码，发现差异报告首个坐标并退出。另测 42 组固定种子或构造的边界掩码。源图中的人工修复也会走真实提取逻辑。直接带完整透明度的素材会按原规则绕过抠图，无掩码调用的样本会报错。
- **CHROMA-03** 用 [bench.py](bench.py) 交替安排两种实现先跑，同一对使用相同输入的两份临时副本。每包都要通过 Python 质检和 Node 校验。解码比较原尺寸动作图、图集、后备图和明暗质检图的每个 RGBA 像素，再比对所有这些 PNG、角色配置、图集 JSON 与质检 JSON 的文件字节。任一差异均使本轮失败。
- **CHROMA-04** 每包、每种实现独立启动一次解释器。主指标 `wall_s` 从启动到退出，包含导入、加载动态库、掩码转换、制包、落盘和 Node 校验。另列 `compile_s` 表示原 `compile_character` 调用耗时。两者都不含预编译、样本复制、输出对比和临时目录回收。累计时间是独立进程串行之和，正式批处理会在同一进程内处理多个角色。

[适配器](kernels.py) 直接调用制包器中的 Python 参考函数和 [原生后端](../../tools/companion-pipeline/blood_chroma.py)。`native` 链接到正式工具的同一份源码。初始实验和 P0 的 `bench.py`、`p0.py` 仍测量底层接口，正式命令请用 `p1.py` 和 `p1_batch.py`。P0 会校验制包器摘要，代码更新后需要在新目录先重跑 `bench.py --local` 生成配套基线，不能覆盖或混用历史记录。

## 证据与口径

- `masks.json` 含每个样本的掩码调用数、像素总量和差异数。并行校验时记录的函数耗时包含多进程争用且固定 Python 先跑，仅作诊断。
- `full/pairs.jsonl` 每行是一对已通过完整对照的样本，包含运行顺序、调用数、图集摘要、像素数、时间、内存及采样次数。只有全部样本完成才写 `full/summary.json`。
- `self_peak_bytes` 来自 macOS 的 `getrusage(RUSAGE_SELF)`，包括进程内的 Blood 库。`tree_peak_bytes` 由外部[采样器](peak.py)以约 2 ms 为目标间隔，取同一次采样中主进程及子孙进程 RSS 总和的最大值。必须采到校验子进程。采样可能漏掉很短的峰值，共享页也可能重复计入。两项均不含测量程序本身。不得把父子进程在不同时刻达到的峰值直接相加。
