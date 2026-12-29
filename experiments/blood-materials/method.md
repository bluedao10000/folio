# Folio 材质烘焙 P0

只在 experiments/blood-materials 运行。基线 1d2e6f9c，Apple M5，16 GiB，macOS，Node 24.13.0，Sharp 0.34.5，Blood 0.0.25。原始数据见 [results.json](results.json)。

## 复现

在此目录执行，需已安装仓库依赖、Node 头文件、Blood 和 Xcode 命令行工具。构建脚本面向 macOS。out 下保留母图、WebP、对比图、每次计时，每次重跑覆盖对应组的输出。

```sh
set -e
(cd native && blood test && blood check && blood lint)
sh build.sh
for n in 512 1024 2048 4096
do
  node run.mjs A "$n" 1
done
sh series.sh C
sh series.sh B
node verify.mjs
node report.mjs
```

## 设计与边界

- A 直接读取 [原版](../../game/art/materials.mjs)，仅在内存调整边长、模块解析和计时入口。三组均使用 [正式配方](../../game/evidence/results.json) 的 delivery.material。未更改游戏或正式制包入口。
- B 使用 agy 的 JS 内核，合并计算与着色，三行高度和两行材质参数循环复用。C 使用 Blood 原生动态库，按三行高度和两对材质参数滚动，C 语言桥仅传递数据和校验 ABI。借鉴 bloodshot 的 src/shading/texture/tex2d_mineral.blood 按行分块与确定性验收。这里由 Node 工作线程调用 Blood，未引入 bloodshot 运行库。
- B、C 共享相同调度。主线程生成 256² 噪声表和角度，按原 LCG 递推跳到分块前一行，各线程自行计算上下邻行，写入 RGB 的互斥区间。数字 1、4 指烘焙工作线程数，Sharp 保持默认配置。A 在主线程直接计算。
- 每格为独立新进程处理 12 张的单次总计，按组串行执行。纯计算累计每张从种子准备到 RGB 就绪的墙钟时间，含线程通信和原生调用。完整加工包含纯计算、线程池创建与关闭、PNG 编码和落盘、144px 参考图、WebP 逐档试压和解码、MAE/PSNR 门槛、对比图及写盘。不含编译、Node 启动、模块导入、实验报告与事后跨组校验。RSS 取整个 Node 进程的 process.resourceUsage().maxRSS，含所有线程、Sharp 和原生内存，无基线扣除。首次加载动态库的 512 冒烟不计入表格，未清系统缓存。小幅波动不能推断稳定优势。
- MAT-PIX、MAT-FILE、MAT-THREAD 通过。20 批、240 次加工全部通过原质量门槛。每个尺寸和配方做 A1 对 B1/B4/C1/C4、B1 对 B4、C1 对 C4、B4 对 C4 共 7 对检查。336 对 PNG 解码后全量 RGB 比较，差异像素和最大通道误差均为 0。每对的母图 PNG、WebP 和对比 PNG 的 SHA-256 均相同。仅验证本机这 12 个配方、四档尺寸与两种线程数，未证明所有平台浮点实现都一致。

## 实测

| 边长 | 组别 | 纯计算秒 | 完整加工秒 | 峰值 RSS MiB |
| ---: | :--- | ---: | ---: | ---: |
