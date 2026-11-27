# Cherry 快捷键录入 · 原版基线

2026-11-26 · 原版与实施前现状对照；宿主方案已获批准，接入与验证结果见[快捷键专项](../verification/markdown-shortcuts.md)。下表记录实施前的差距，不用原版测试替代产品验收。

## 固定环境

- Tencent Cherry Markdown `0.11.13`，提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`；发布包 `package.json` 声明 Apache-2.0，测试助手校验包 SHA-512。候选复用范围：`toolbars/ShortcutKeyConfigPanel.js` 的面板结构、样式和随库图标，记录上游来源并保留许可证及适用归属声明；不引入第二份 Cherry 或 CodeMirror 运行时。
- 原版 npm 浏览器全量构建，`zh_CN`，默认 `edit&preview`、默认工具栏和 `sublime` 键位配置，Windows Edge 隔离实例；浅色／深色、1200px／520px，合成正文 `alpha`。不是 Cherry 桌面或独立 Milkdown。当前产品复用的 Cherry 编辑器源码仍是另一个固定版本，不因对标自动升级。

## 行为对照

| 原版动作与结果 | MosaicMind 现状 / 建议 | 证据、状态 |
|---|---|---|
| ⌘ 入口展开锚定面板，默认「自定义」列 20 条映射（含标题、链接、搜索等）；「内置」列 14 条不可编辑说明。 | `?` 帮助里只有加粗、斜体、删除线可改。复用原版入口、双页签、键帽、行布局、顶部操作和浅深色；内置页列宿主实际键位，不展示未提供的命令。 | `01-default` / `02-static` / `10-dark`；完整映射见 `observations.json`。待实施。 |
| 双击键帽或悬停后点编辑；录入 `Ctrl+Shift+Y` 只改变候选，取消还原；Enter 保存后，新键加粗、旧键不再加粗；撤销恢复正文，刷新保留新键。 | 保留原版候选、保存／取消和刷新语义，以宿主偏好落盘；录入不写正文，执行走现有命令和历史。当前产品按下合法组合即应用，无候选步骤。 | `03-candidate` 至 `05-reload`；待实施。 |
| 录入时监听 `document`，实测 Esc／Tab 均不退出；520px 深色窗面板左边界 `x=-108px`，命令名与左侧操作被截。 | 只在聚焦录入控件接键，Esc 取消并归还焦点，Tab 正常离开；保护组合输入，面板两侧都限在视口内，有清晰键盘焦点。 | `03-candidate` / `11-narrow`；本地旧面板已有 Esc／Tab 回归。可访问性适配，待实施。 |
| 全部禁用后产生禁用状态、键帽不可点且自定义格式键不再生效；重新启用、恢复默认后 `Ctrl+B` 再次生效。 | 保留原版总开关与恢复入口，并保留宿主现有单项禁用；总开关仅针对本面板可改绑定，不关掉保存、查找、撤销、普通输入，不清除已保存绑定。 | `06-disable` / `07-reset`；总开关边界待确认。 |
| 先把斜体改到 `Ctrl+Shift+Y`，实测能斜体；再把加粗保存到同一键，两行暂时显示同键，实际只执行加粗；刷新后加粗仍用新键，斜体回到默认键。 | 沿用宿主冲突拒绝：在候选处提示占用者，既不覆盖也不悄悄交换；保留两个既有键位。 | `08-duplicate-display` / `09-duplicate-reload`；差异待确认。 |

## 建议的实施范围

1. 在原版面板上扩展现有宿主绑定：加粗、斜体、删除线、标题 1–5 级、下划线、代码块和公式；已有默认键不改，新增命令默认未绑定。允许安全的修饰键组合，但继续拒绝系统／工作台保留键、AltGr、普通输入及已占用键。图片、链接、搜索、替换、工具栏隐藏和字号预设暂不开放重绑，保留现有入口；不能把这一批称为完整原版对齐。
2. 共享已存在的宿主命令，不移植原版全局监听、键位存储或正文写入。不接管任意按键。如果命令已由 `markdown_format_v1` 等工具授权开放，继续使用原工具；偏好管理沿既有 `workbench.local_view.writing_shortcuts` 例外登记，复核理由、替代入口和复查条件。发现新增命令没有领域接入时，按动作评估并验证，不扩冻结 v1。
3. Vim 是独立模态编辑模式，不是另一种绑定。原版默认不是 Vim，现有 vendored 编辑器的懒加载代码也不是产品入口；单独评估许可证、双输入、组合输入、历史及退出路径，本轮不启用。

第 1 项的命令范围和默认键，以及上表的总开关和冲突策略已确认。验收需覆盖三模式下实际按键路径、双输入、只读、组合输入、重载、冲突、窄窗双主题、高对比／焦点，以及工程和适用的原生桌面专项；不以本文证据代替。

## 复现与证据

```powershell
$env:MOSAICMIND_CHROMIUM = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/check-cherry-shortcuts-upstream.mjs docs/audit/cherry-gap-2026-11-26/cherry-markdown-0.11.13.tgz
node scripts/check-markdown-shortcuts.mjs
npm test -- src/editor/markdownShortcutSettings.test.ts
```

- 原版 11 个观察点完成，浏览器错误 0。结果、截图与进程身份在 `docs/audit/cherry-shortcuts-upstream-1795675171998/`。未逐键验证表内其余动作、Vim、物理键盘、读屏或真实输入法。
- 当前产品 17 项浏览器检查通过，浏览器错误 0，证据 `docs/audit/markdown-shortcuts-1795674625922/`；定向单测 3 项通过。现有[重绑专项](../verification/markdown-shortcuts.md)仍是已接入范围；此次没有运行生产变更的全量工程或原生验收。

## 下一批：查找／替换与选区字号重绑（已确认）

同一固定 npm 包及默认浏览器配置，1200px 浅色，用选中的 `alpha` 逐个按 9 个默认组合，每项重新加载页面。浏览器阻断非夹具来源。结果和截图在 `docs/audit/cherry-shortcut-followup-upstream-1795705346374/`，浏览器错误 0。这是原版按键观察，不是宿主功能验收，也不代表物理键盘、其他主题或其他 Cherry 配置。

| 动作 | 原版实测 | 实施范围及批准差异 |
|---|---|---|
| `Ctrl+F`／`Ctrl+H` | 分别显示查找／替换输入，预填 `alpha`；不改正文。 | 宿主已有固定入口。只在现有 Cherry 双页签面板增加重绑，保留默认键、编辑器焦点边界，阅读模式仍只查找。关闭自定义总开关时回到固定默认键，不禁用查找／替换；校验默认保留键及重复绑定。 |
| `Alt+1` 至 `Alt+4` | 包内配置是 12／17／24／32；实际四次均写出 `!17 alpha!`，保留 `alpha` 选区。 | 不复刻四键写出同一值。候选行按宿主已有 12／18／24／32 px，默认未绑定，只允许宿主校验通过的组合；第二档复用既有 18 px，不扩冻结协议。执行沿既有选区字号动作、一次撤销。 |
| `Ctrl+L`、`Ctrl+G`、`Ctrl+0` | 在这组配置和夹具里未观察到正文修改或查找／快捷键面板开启；不能仅凭映射列表认定动作已启用。 | 本批不接入。链接、受管资源和快捷键面板保留现有入口；工具栏隐藏、Vim 单独立项。 |

沿用 `workbench.local_view.writing_shortcuts` 本机交互例外；字号已有 `markdown_format_v1`，不新增协议、不开放任意按键。用户已确认表内宿主差异。按[快捷键专项](../verification/markdown-shortcuts.md)验双输入、阅读只查找、绑定冲突、禁用回退、退出与焦点、一次撤销、偏好重载及隔离桌面；现有设置和默认键需有回归。

复现：`node scripts/check-cherry-shortcut-followup-upstream.mjs docs/audit/cherry-gap-2026-11-26/cherry-markdown-0.11.13.tgz`。
