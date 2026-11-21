# R06 · 历史差异分段：原版对照及实施候选

2026-11-21 · **实施前的原版与本项目基线。** 当前交付见 [R06 逐行差异](markdown-history-diff.md)；复现脚本现会继续检查已接入的界面。 两端使用相同合成笔记和两处相隔 10 行的修改。

## 实测基线

固定 Tencent Cherry Markdown 桌面端 0.5.3（提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，上游锁定 Vue 3.5.34），在隔离 Chromium 中直接挂载未修改的 `VersionHistoryDialog.tsx`、全局及对话框样式、`localVersions.ts` 和 `diffLines.ts`／`myersDiff.ts`。历史写入实际隔离 IndexedDB；只把 Tauri 文件读取换成合成字符串，禁用确认删除。没有在 Cherry 桌面 EXE 跑真实文件或恢复操作。MosaicMind 使用真实 `NoteHistoryControl`、workspace 和差异渲染，存储由合成内存仓库提供。

| Cherry 原版 | MosaicMind 现状 | 对照结论 |
|---|---|---|
| 右栏「差异／原文」，默认差异。右上 `+2 -2`，相隔的改动各显示相邻的 `-`／`+` 色条；中间原样显示 10 行 | 保留「历史源码／安全预览」，可明确选择与已保存或与可见草稿比较。现用 UTF-16 连续切片，两处之间的相同行各在删除和新增里显示一次 | 复用右栏行差异的可见样式，不把两处变化误呈现成一大块 |
| 方向「磁盘当前 → 选中历史」。窗口最小宽度 640px，560px 视口溢出；原文按钮可键盘切换，独立挂载的组件未自行处理 Esc | 「选中历史 → 点击时的比较对象」，草稿变化仍保留原快照并提示重捕获；返回编辑会还焦 | 保留现有方向、快照语义、焦点与恢复边界；不能用读盘、默认对比或原版宽度替换 |
| 5,002 行夹具里最后一行改动计入摘要，但 DOM 仅显示前 5,000 行，末行改动不可见 | 精确连续切片仍能定位末尾内容 | 超长上下文不能截断掉真实改动；标注省略的未变行或有提示地退回连续切片 |
| 固定 `diffLines` 对稀疏、CRLF、末尾换行等展示能重建原值，但短序列语料 961 对中 **22 对不能重建两侧**；例如 `a\nb` → 空正文却显示删除 `a` 两次；独立 `CR` 被当作行内字符 | 保留精确字符，可核对空白、FEFF、LF、CRLF | 不能把原算法接进历史审查；不用任何归一化结果代替原文 |

## 当时的建议方案（已获确认）

**只把逐行差异显示移植进现有历史详情。** 保留 Cherry 的右栏边框、等宽行、`−/＋` 前缀和色条、右上增删摘要；短文保留全部上下文，长文只省略未改行并注明省略行数。保留 MosaicMind 的历史列表、比较对象、格式／标题、焦点与恢复确认。原版整体需要 Vue、Tauri 的磁盘读取和维护入口，且方向相反，不能整体嵌入 React 并保持现有比较语义。原版界面取材为 Apache-2.0，实施时补足来源、版本和本地改动声明。

算法候选：用 BSD-3-Clause 的 `jsdiff 9.0.0` 的 `diffArrays`，令每行令牌包含原始行终止符，避免吞精确格式；分别限制文本量、行数、计算代价以及可渲染行数，超限明确退回当前精确差异，不隐藏有变化的行。候选以同一 961 对语料 **0 不一致**，另过 7 个精确性用例、末行变更及 3 种预算回退。候选只在审计目录安装，不是生产依赖；参数也只是原型预算，未做桌面性能定档。

验收门槛：两处分段和增删计数、空文档、重复行、BOM/CRLF/孤立 CR、无尾换行、超预算降级、草稿比较过期提示和重捕获、同内容不同标题或格式、只读及助读回焦。不得从差异逆向写正文，恢复仍用原有固定历史快照授权和提交；不扩大外部历史访问或改变冻结 v1。

## 复现

```powershell
npm install --prefix docs/audit/cherry-history-runtime --save-exact --ignore-scripts vue@3.5.34 diff@9.0.0
node scripts/check-cherry-history-upstream.mjs
node scripts/check-cherry-history-diff-candidate.mjs
npm test -- src/services/noteHistory.test.ts src/editor/MarkdownInteractions.test.tsx src/repositories/sqliteNoteRepository.history.integration.test.ts
```

- 浏览器 **8 条观察**、控制台错误 0：`docs/audit/cherry-history-baseline-1795256246157/`，包含对照截图、具体反例、浏览器启动身份；既有历史与工作台 **3 文件／46 项**通过。
- 算法可行性候选：`docs/audit/cherry-history-runtime/candidate-results.json`。实施后的验收结果见 [R06 专项](markdown-history-diff.md)。
