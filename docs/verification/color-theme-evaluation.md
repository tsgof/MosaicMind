# 背景自动配色选型实验（2026-11-17）

> 范围及推荐条件已纠正：用户要比较软件部件自动配色，且不接受透图程度损耗。本文围绕正文玻璃的 F 推荐已撤回，后续字形保护实验同样偏离范围。当前推荐与真实部件对比见 [软件部件自动配色实验](component-theme-evaluation.md)，以下保留历史测量。

## 上一轮结论（已撤回，保留实验记录）

上一轮针对本图选择 **F：Material Color Utilities（MCU）＋ HCT/Blend ＋ 现有区域采样/玻璃 ＋ 多前景对比度保护**；此选择不满足随后明确的透图硬约束，现已撤回。MCU 自带取色和主题生成；无需同时引入另一套取色器。本轮只是隔离实验，没有把实验策略或依赖接入正式产品。

推荐原因：玫瑰色主题与背景协调；正文、引用与链接同时受到保护；F 六个场景全部达到 4.5 的保守门槛，最弱为 **5.37:1**；与效果近似的 G 相比少一项直接依赖，所用库导出 gzip 从 39.2 降至 23.7 KiB。这是基于本图、可读性、视觉审阅和依赖成本的判断，不是所有背景的普遍最优证明。

预览：[交互比较页](../audit/color-comparison-20261117/comparison.html)、[浅色总览](../audit/color-comparison-20261117/overview-light.jpg)、[深色总览](../audit/color-comparison-20261117/overview-dark.jpg)、[推荐深浅色](../audit/color-comparison-20261117/recommended-light-dark.jpg)。

## 方法与结果

同图、同文、同布局：真实 CherryMarkdownHost、内存合成仓储；Edge 149.0.4022.69 独立 profile。原图 4344×3258，经产品真实本地文件选择/压缩入口处理；未上传图片。算法提色输入统一为原图的 128×96 缩略图、64 色。cover/center、原图亮度/饱和度 100%、全局模糊/遮罩为 0；正文 sans 17px、宽度上限 900px、玻璃清晰度 50。

10 套配置 × 深浅主题 × 1440×1000、900×720、560×760，共 **60 个场景**。所有方案固定原正文和布局，A–E 采用当前仅依据正文颜色的玻璃求解；F/G/I/J 加入同样的多前景保护后再比较，以免只给推荐方案加强保护。H 为 F 同色板的固定 30% 底板/20px 模糊消融对照，不作为生产候选。

隐藏前景但保留实际玻璃后截图，遍历玻璃内部向内 24px 的所有渲染像素，分别与正文、次要文字、链接实色比较。下表是六个场景中各角色的最低值；“全角色通过”要求三类均 ≥4.5。原始 JSON 另存实际段落、引用、链接文本范围的测量。表内较低值表示当前配置不能对整个阅读区保证可读，不代表库本身不能生成合格颜色。

| 方案 | 正文最低 | 次要最低 | 链接最低 | 全角色通过 | 库导出 gzip |
| --- | ---: | ---: | ---: | ---: | ---: |
| A 现有主题 | 5.65 | 2.55 | 2.07 | 0/6 | 0.0 KiB |
| B Vibrant 直接映射 | 5.58 | 2.37 | 6.02 | 0/6 | 5.2 KiB |
| C MCU | 5.63 | 3.31 | 2.29 | 0/6 | 23.7 KiB |
| D Vibrant + MCU | 5.64 | 3.30 | 2.29 | 0/6 | 28.8 KiB |
| E Vibrant + Leonardo | 5.58 | 3.17 | 3.16 | 0/6 | 39.8 KiB |
| F MCU + 多前景保护 | 7.24 | 5.46 | 5.37 | 6/6 | 23.7 KiB |
| G MCU + Culori + 多前景保护 | 7.24 | 5.46 | 5.36 | 6/6 | 39.2 KiB |
| I Vibrant + Leonardo + 多前景保护 | 9.42 | 5.35 | 5.34 | 6/6 | 39.8 KiB |
| J Vibrant + MCU + 多前景保护 | 7.25 | 5.46 | 5.36 | 6/6 | 28.8 KiB |
| H 固定透明度对照 | 1.58 | 1.19 | 1.20 | 0/6 | 23.7 KiB |

包体积使用 esbuild 0.25.12、ES2022、browser/ESM、压缩及 tree shaking，保留本轮所需导出；并非产品最终构建增量。实验适配层、宿主已有玻璃代码未计入第三方库体积。

## 关键发现与取舍

1. 直接使用 Vibrant 色板不足以分配界面语义角色。默认 Vibrant 为 `#b44c4c`，本次 128×96 量化结果中 population=1；DarkVibrant 还是 population=0 的派生色。应结合占比和角色，不把它等同于整图主色。MCU 本轮冻结主色为 `#cf7f83`。
2. MCU/Leonardo 对实色背景生成的对比色，并不自动保证叠加图片后的对比度。C/D/E 的正文达标，引用或链接仍低于门槛；补上同等区域保护后的 F/G/I/J 均通过。这不是 Leonardo 求解失败，而是实际合成背景与它的输入背景不同。
3. F 与 G 视觉接近。两套整屏截图 RGB 单通道平均绝对差：浅色 0.217/255，深色 0.005/255。此指标只说明像素接近，不能代替审美判断。本场景 Culori 的色域和 OKLCH 修正未显示值得额外依赖的收益；有跨色域色彩工具需求时再评估。
4. I 是合格备选，适合进一步需要精确多级对比色阶的场景；本轮约39.8 KiB gzip，且需要独立图片取色器。J 同样合格，但约28.8 KiB gzip，视觉上比 F 偏红，未显示需要额外提色器的优势。
5. 推荐 F 的底板不透明度约 80.9%–82.9%，正文区域比原主题更实；代价是透图减弱。外围图片保持清晰，正文区域以阅读为先。若进一步提高透图，应另做对照，不能仅降低固定透明度。

F 规则：先从 MCU 取色并生成深浅角色；用 HCT 调整强调/次要颜色明度，对可见实色底色目标约8:1；Blend 仅轻调错误、警示、AI 等语义色，保留身份；复用产品 `sampleRegion` 与 `glassMaterial`，同时要求正文/次要/链接在区域样本上至少4.75:1，再保留3.5%底板余量。适配不是另写一套取色算法。

| 模式 | 背景 | 正文 | 次要文字 | 强调/链接 |
| --- | --- | --- | --- | --- |
| light | `#fffbff` | `#201a1a` | `#524343` | `#873039` |
| dark | `#201a1a` | `#ece0df` | `#d7c1c1` | `#ffb3b5` |

## 稳定性与性能边界

另比较 64×48、128×96、256×192：原始主色会随量化而变化，MCU 原始 seed 的 OKLab 距离最高约 15.70（×100）；归一到 HCT 浅色 primary 后，差异最高约 0.92。本轮不把原始 seed 明度变化直接当作最终主题不稳定。量化也存在细微重复运行差异；实施时应固定采样尺寸、算法版本，并按图片 hash 缓存派生主题，避免每次渲染重新取色。

热态 Node 计时见 `palettes.json`：MCU 的量化计时使用预解码像素，Vibrant 包括小 PNG 文件解码；两者口径不同，不作速度排名。没有把 Node 计时当作完整桌面换图延迟或 GPU 绘制时间。

## 验证、来源与复现

- `node docs/audit/color-comparison-20261117/run-browser.mjs`：**69 项检查通过，错误0**；包括60场景真实像素、实例/原文/选区保持、F/G/I/J角色保护、H固定透明度负例、交互报告方案/主题/窗口切换、交换按钮与键盘、窄屏无整页横向溢出。
- `npm test -- src/editor/glass/glass.test.ts`：**4/4** 通过。未修改产品源码，未跑全产品构建或原生验收。
- 本轮未验证：其他背景、标准/兼容输入与四模式完整交叉、用户自定义文字色、整应用所有控件/图表/语法色、WebView2、IME、物理 DPI、长时性能和无障碍认证。不会沿用既有桌面通过结论冒充本轮验收。
- 原始材料、合成夹具、依赖锁定、脚本和截图全部保存在忽略目录 `docs/audit/color-comparison-20261117/`；产品 package.json/lock 未改。

直接依赖来源/固定版本（实验；正式集成还需走项目许可证登记）：

- `@material/material-color-utilities@0.4.0`：Apache-2.0，来源 `https://github.com/material-foundation/material-color-utilities.git`。
- `@adobe/leonardo-contrast-colors@1.1.0`：Apache-2.0，来源 `git@github.com:adobe/leonardo.git`。
- `culori@4.0.2`：MIT，来源 `git@github.com:Evercoder/culori.git`。
- `node-vibrant@4.0.4`：MIT，来源 `https://github.com/Vibrant-Colors/node-vibrant.git`。

复现入口位于上述 audit 目录：先安装 `runtime/package-lock.json` 的依赖；用该 runtime 的 esbuild 打包 `palette-engine.mjs` 为 `palette-engine.bundle.mjs`，排除本目录 Node Vibrant / Leonardo 路径的打包，再运行；执行 `measure-dependencies.mjs`、`run-browser.mjs`。`seed-stability.mjs` 同样经 esbuild 运行，最后执行 `python compose-artifacts.py`。实验文件使用真实本地原图路径，复现需该文件存在。

原图 SHA-256：`39ad6f9c6827da27177fe94bde91e7887a90a5f097adf8cc8ed2c2ace91d99cb`。
