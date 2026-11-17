# 背景图片与所选主题自动配色方案

日期：2026-11-17。推荐基线：**P4＝U4确定性取色与连续彩度＋部件语义色表＋H4文字／Markdown材质适配**。

本文保存计算方法、参数和正式接入要求。已提取U4/H4类型化模块，接入窗口语义token、Markdown显示、持久设置及独立AI/MCP工具；实际产品通过项和保留原色的边界见[接入验收](../verification/image-theme-integration.md)。研究通过项仍以[扩展测试报告](../verification/theme-stress-evaluation.md)为依据，不替代产品验收。

## 1. 目标与约束

根据背景图片或用户所选主题，统一软件部件、字体、Markdown语法与标志的颜色。图片提供整体色彩倾向，语义角色保证同类元素一致，已有材质提供前景求解所需背景。

- 只自动调整颜色，保留现有背景透明度、模糊、亮度、饱和度、玻璃和材质设置。不得为配色增加遮罩、底板、柔光、描边、字重或降低透图程度。
- 显式手动颜色在其作用范围内优先；其次采用用户明确选择的主题；没有指定主题时才由图片计算。没有有效图片时沿原有主题，不强制回退蓝色。
- 同语义角色、同材质、同原透明度、同文字／标志类别共用结果，不按段落随意切换黑白。不同已有材质可以采用不同明度。
- 颜色属于显示层，不修改Markdown原文、整篇AST、编辑器实例、选区、滚动、撤销历史或真实IME组合态。
- 不根据文件名、编号或题材写逐图规则。相同解码像素、主题、模式和算法版本必须可重复计算。
- 风格协调、语义稳定和透图保持是选型目标。对比度用于既定色相／彩度下的前景诊断和明度选择，不以阅读增强分数替代配色目标。

“任意图片”指无需逐图配置的通用入口，仍受格式、解码与资源边界约束；不承诺所有图片审美最优或每个文字位置都达标。

## 2. 开源复用与选择

核心复用 [Material Color Utilities](https://github.com/material-foundation/material-color-utilities)，研究固定 `@material/material-color-utilities@0.4.0`，Apache-2.0。使用QuantizerMap、Score、HCT、TonalPalette、SchemeTonalSpot与Blend.harmonize。正式引入时锁版本、保留许可证及NOTICE要求，不使用审计目录依赖路径作为产品依赖。

| 候选 | 处理与结论 |
| --- | --- |
| Celebi／Wsmeans＋Score | 固定JS版本存在随机初始化，当前不作为确定性路径 |
| Wu32＋Lab归属／计数＋Score | 已测U3组合的同图编码稳定性更差，本轮不采用 |
| 面积最大色 | 确定、简单；用于Score回退，避免主流程只选到复杂图浅色背景 |
| QuantizerMap＋Score＋连续彩度 | U4，当前推荐；固定小样本可复用成熟实现，无需自写聚类器 |

连续彩度限制、角色映射和H4材质分组是本项目适配，不是MCU官方默认策略。测试图来源与许可见测试报告及provenance，不作为正式应用资源。

## 3. 输入与采样

输入上下文至少包含：图像内容指纹、浅深模式及原有底色、可选主题种子、已有背景设置、算法／角色映射版本。研究主题种子使用六位HEX；完整主题色表的覆盖应沿原主题设置处理，不能擅自压成一个种子。

1. 复用 `readBackdropImage` 与 `acquireThumbnail`，沿已有方向／解码／格式转换入口。当前支持PNG、JPEG、WebP、GIF、AVIF、BMP，文件≤30MB；SVG、损坏文件、压缩后超出存储限制等返回明确错误。研究为静态显示，不声明动画支持。
2. 现有导入最长边≤1920，按既有规则转WebP；缩略图最长边≤512。临时ImageBitmap读完尺寸立即关闭，缩略租约成功／失败／取消均释放。以上不构成解码峰值内存保证。
3. 全局主色对全图固定64×48采样，最多3072点；窗口缩放／cover裁切不重新决定全局色相。前景求解另按当前窗格、可见区域、fit和position采样。
4. 透明像素按显示色参与计算，不以alpha阈值丢弃。图片RGB为I，透明度为a，模式原有底色为B：

```text
P = round(a × I + (1 − a) × B)
```

全透明像素的隐藏RGB不影响P。主色阶段B来自模式基线，避免新生成的主题反复改变自己的取色输入。研究按浏览器sRGB通道作显示近似，不自行改为线性RGB混合；前景已有材质须完整合成后读回，见第6节。

正式接入如已有滤镜／玻璃生效，必须计算其实际显示背景；不能为了套用实验参数而关闭用户效果。

## 4. U4：种子与连续彩度

### 4.1 选择确定性种子

对P转ARGB，使用 `QuantizerMap.quantize` 得到颜色及样本数nᵢ。按数量降序、并列ARGB升序确定面积最大色dominant，然后调用：

```text
ranked = Score.score(histogram, {
  desired: 4,
  fallbackColorARGB: dominant
})
seed = explicitThemeSeed ?? ranked[0]
```

Score综合邻近色相占比和彩度；显式指定dominant回退，避免无彩色候选时使用库默认蓝色。完全没有有效显示样本时保留已有主题并说明原因，不生成随机种子。

### 4.2 限制整体彩度

将种子转HCT，得Hseed和Cseed；各显示色的加权平均彩度为：

```text
Cmean = Σ(nᵢ × HCT(Pᵢ).chroma) / Σnᵢ

图片取色：Ceff = min(Cseed, max(0, Cmean − 4.5))
指定主题：Ceff = Cseed
```

它控制近中性色和小面积鲜艳点缀对整套界面的染色强度。4.5是当前实验参数；调整必须更新算法版本并回归，不加入逐图例外。

旧硬门槛在Cmean从4.00升至5.48时让Ceff从0跳到5.48；本方案改为0→0.98。连续的是该限制函数，Score候选切换、色域映射和8位RGB仍可能离散变化，不能据此承诺全局连续。

## 5. 生成部件语义色表

研究使用 `SchemeTonalSpot(seed, dark, 0, '2021')`，再以Hseed覆盖以下色板：

| 色板 | 请求彩度 |
| --- | --- |
| primary | `min(36, Ceff)` |
| secondary | `min(16, 0.6Ceff)` |
| neutral | `min(6, 0.25Ceff)` |
| neutralVariant | `min(8, Ceff / 3)` |

HCT请求值经色域映射得到实际RGB，彩度不保证在所有明度下精确实现。部件使用语义token，不为单个按钮写固定HEX：

| token／用途 | 研究基础映射 |
| --- | --- |
| bg：应用底色 | surface |
| panel：侧栏、检视器 | surfaceContainerLow |
| surface：卡片、浮层、输入表面 | surfaceContainerHigh |
| text／muted：常规／次要文字 | onSurface／onSurfaceVariant |
| border／border-strong：边界 | outlineVariant／outline；强边界后续校正 |
| accent／focus：选中、链接、焦点 | primary |
| accent-text：强调按钮前景 | 在白色与 `#111111` 中选对强调色对比更高者 |
| hover／accent-soft：交互背景 | HCT(Hseed, min(10, 0.3Ceff), 浅91／深22) |
| danger／warning／ai：状态 | 原模式状态色经 `Blend.harmonize(原状态色, seed)` 协调 |

错误、警告、成功等保留语义身份，不能全部改成主色。success／important的文字映射见第6节；这不表示相应全局状态token已经接入。

研究对启用UI的text／muted／accent／focus，在bg、panel、surface、hover四表面作4.6对比保护。强边界初值为HCT(Hseed, min(8, 0.3Ceff), 浅48／深58)，在前三表面作3.05保护。保护沿模式方向以1明度步长搜索，必要时回退深／浅前景；不改变禁用透明度。具体基线见研究色表实现，不作为全软件无障碍认证。

正式接入须覆盖普通、悬停、选中、焦点、禁用和错误状态，让组件引用注册token。实验DOM写样式只能用于选型，不能成为正式插件或AI接口。

## 6. H4：字体、语法与Markdown标志

### 6.1 角色目标色

令H、C为**实际accent token**的HCT色相和彩度，T为明度。表内“浅／深”为目标，之后可在固定请求色相／彩度下求解明度：

| 角色与对象 | 目标规则 |
| --- | --- |
| body：普通正文 | HCT(H, min(6, 0.2C), T=15／90) |
| secondary：次要文字、行号、注释 | HCT(H, min(8, 0.3C), T=35／76) |
| heading／link／code／marker | accent，分别绑定标题、链接、行内代码、列表／任务等标志 |
| emphasis：强调、斜体 | HCT(H, min(18, 0.7C), T=30／85) |
| quote：引用文字 | HCT(H, min(12, 0.5C), T=32／78) |
| keyword／string／number | ai／accent／warning，按语法类别绑定 |
| info／warning／danger | 对应token的色相，彩度分别≤30／35／45，T=35／80 |
| success | HCT(145°, min(26, max(12, 0.6C)), T=35／80) |
| important | HCT(310°, min(30, max(12, 0.6C)), T=35／80) |
| rule：分隔线、表格边框等 | border-strong |

脚注、引用侧线、列表点、复选框、提示标志须绑定实际可见绘制对象。当前复选框由VectorToggle SVG绘制，不能只改隐藏input的accent-color；字色改变不等于所有标志都覆盖。

手动行内颜色跳过自动求解；实验同时保护body的文档textColor设置。正式接入须确认其他手动颜色的作用范围，范围内保持人工值，不能把实验body覆盖推断为所有手动样式均已验收。

### 6.2 合成已有材质

沿目标元素向文档边界遍历祖先，收集非零alpha的CSS background-color，遇不透明层停止。否则以当前图片裁切样本作底，按从外到内顺序叠加：

```text
Bₖ₊₁ = alphaₖ × layerColorₖ + (1 − alphaₖ) × Bₖ
```

实现使用Canvas：先放不透明底色条带，逐层填充原CSS颜色，合成完成后一次读取RGB。不能先在透明Canvas读回各层再手动相乘，否则预乘／反预乘会引入舍入误差。这里只模拟材质，不在软件里增加背景层。

研究覆盖普通CSS背景色层；渐变、背景图片、滤镜、混合模式、组透明度等须正式单独适配。没有适配应明确说明限制或保留已有颜色，不能用不准确模型登记成功。

### 6.3 按语义／材质选择前景

共享缓存键至少包含 `role + materialFingerprint + originalOpacity + thresholdClass`。同键共用颜色，不能包含段落编号。文字阈值4.5、标志阈值3，避免因遍历顺序混用缓存。

固定目标色的HCT色相／彩度，保留目标色候选；另枚举body／secondary的T=8…95，其他角色T=22…88，整数步长。对原前景透明度o和每个背景样本B：

```text
Fvisible = o × candidateRGB + (1 − o) × B
passed = Σ(样本权重 × [contrast(Fvisible, B) ≥ threshold])
contrast(A, B) = (max(L(A), L(B)) + 0.05) / (min(L(A), L(B)) + 0.05)
```

相对亮度L：sRGB通道归一化后，v≤0.04045时除12.92，否则 `((v+0.055)/1.055)^2.4`；RGB权重为0.2126／0.7152／0.0722。

先选passed最多的候选，并列时选离目标T最近者，再在最佳整数附近±1范围以0.25步长细化。重复背景色合并时保留出现次数，不改变样本权重。HCT变换后的实际RGB仍受色域限制。

同一角色／材质可以选较浅或较深前景，但不按段落切色。该局部细化不是全局最优证明；没有候选覆盖所有纹理位置时，保留统一角色色和真实诊断，不增底板或遮罩。

## 7. 缓存、更新与失败处理

全局色表缓存至少绑定图像内容、模式基线、指定主题、算法／映射版本；前景另绑定已有背景设置、材质、可见裁切／窗格尺寸、原透明度与前景类别。缩放、滚动或视图重建时按影响失效，不能因窗口裁切改变全图种子。

每次输入更新递增generation并取消旧解码，应用前后核对代次。解码期间改主题／模式／布局，保留待处理新图和最新选项，不能退回上张图。解码阶段取消保留上一确认结果；错误须可见、可重试，结果与当前图片／主题快照对应。

正式计算、等待、应用应分离，先生成完整结果，再经统一显示状态入口发布，避免半套token混用。研究串行应用与序号保护不代表“应用中取消”原子回滚或产品保存协议已实现。

结果应可查询输入指纹、模式／主题来源、算法版本、种子、Cmean／Ceff、token、角色／材质结果、诊断与限制。正式设置持久化沿已有领域handler与保存／冲突协议，不新建正文写入路径；unknown、conflict、recoveryHold遵循[CONTRACTS](../CONTRACTS.md)。

UI、内部AI、外部MCP应共享类型化计算／查询／应用入口，使用明确授权范围；新能力使用独立版本描述符与schema，不扩写冻结v1。本文不提前虚构工具名、权限枚举或完成数量。

## 8. 正式接入与验收

1. 将算法从审计实验提取成类型化模块，固定依赖／参数／版本；沿既有图片导入和主题入口接线，保留用户效果设置与回退。
2. 逐项注册部件和渲染器语义映射，覆盖文字、实际SVG／CSS标志及交互状态；保护Markdown／旧TipTap边界。预览、源码、即时、分栏、兼容输入分别验收。
3. 补正式缓存／失效、取消／重试、持久化、handler与AI/MCP，验证权限、幂等、冲突、恢复及界面一致性。
4. 单独记录导航、数学／Mermaid、导出、系统窗口和现存材质的覆盖；不可控边界登记例外原因与复查条件，不把未覆盖项标记为完成。

回归必须包括：黑白灰不染蓝、近灰色过渡、小面积点缀、透明／隐藏RGB、确定性、主题优先、多层原生像素、手动颜色、真实文字／标志像素变化、换图竞态／取消、坏图恢复。前景换色前后背景RGB保持；该对照在同一部件主题已生效后进行，不要求不同主题底色相同，也不宣称既有WebP导入原图无损。

已有130输入、188真实界面场景和相关30项单元测试证据；完整数字与复现命令只在[扩展测试报告](../verification/theme-stress-evaluation.md)维护。研究结果不替代正式产品、全模式、桌面或AI/MCP验收。端到端、长文、大像素解码峰值、色彩管理、DPI与真人IME仍需单独验证。

## 9. 研究实现定位

下列材料位于忽略的docs/audit，仅用于本机复现；本文公式与约束保存于可跟踪文档，不依赖审计目录才能理解。

| 内容 | 本机实现路径 |
| --- | --- |
| U4入口 | `docs/audit/theme-stress-20261117/engine.js` |
| 解码、采样、原种子与色表 | `docs/audit/universal-theme-20261117/color-engine.js` |
| 字体／Markdown角色和可见标志 | `docs/audit/foreground-theme-20261117/foreground.js` |
| H4材质与明度 | `docs/audit/theme-stress-20261117/foreground-policy.js` |
| 研究页异步控制 | `docs/audit/theme-stress-20261117/controller.js` |
| 来源、统计、脚本与截图 | `docs/audit/theme-stress-20261117/` |
