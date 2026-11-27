# 点选公式模板：原版基线与待确认差异

2026-11-26。本文只记录上游基线及当时的适配提案；已批准的差异与本项目状态见[实施专项](markdown-formula-template.md)。这不是点击已渲染公式的[输出操作](markdown-formula-copy.md)。

## 固定范围与实测

- 基础库 0.11.13，提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，校验固定 npm tarball SHA-512。合成正文 `Start\n\nEnd`，1200×760 隔离 Edge，源码／预览分栏；只注册 `formula`，宿主显式用本地 KaTeX，使用上游配置 `showLatexLive: false` 关闭外链。这不是默认整套工具栏或桌面端验收。
- 左栏「快捷工具／公式模板／文本样式」，右栏二级分类依次为常用符号、根式角标、极限对数、三角函数、代数、矩阵、几何、三角、颜色、字号，共 78 个可选项。切分类本身不写正文。
- 点代数根式插入单行公式并关闭面板；点矩阵插入多行公式并关闭面板。插入后选中的公式正文可继续输入；原版不检查选区是否已经处于公式内。先插根式、紧接着点矩阵，实际将块级定界符插入尚未闭合的行内公式，详见 `observations.json`。Escape 不关闭原版面板。

## 来源和待确认方案

Cherry 仓库顶层为 Apache-2.0。`packages/cherry-markdown/src/toolbars/BubbleFormula.js` 引用了 LaTeXLive 的 `json/map_input.json`，且 78 个可选项均携带内嵌 SVG。原引用仓库无法访问（GitHub 返回 Repository not found），尚不能独立核实模板素材与字形的来源和商业分发条件。不要直接复制整份目录或原 SVG 到产品；这不等于已认定其不可分发。

用本项目锁定的 KaTeX 离线解析原目录，76/78 通过；`\sideset{_1^2}{_3^4}X_a^b` 和 `{\color[RGB]{0,0,0} }` 分别遇到未定义命令与颜色语法错误。这是语法解析基线，不是视觉验收。

**请求确认的可见差异：**沿用 Cherry 原面板结构与布局、分类顺序和点选方式，保留现有行内／独立快捷项；另写可分发的标准 LaTeX 目录，使用 KaTeX 本地渲染预览，不复制来源未确认的 SVG，不展示 LaTeXLive 外链。黑色文字可改用 KaTeX 支持的颜色写法；四角标条目若没有同义的兼容写法，先用可核验的角标示例代替，不插入必报错的模板。视觉层级不换成新弹窗，公式字形细节不宣称像素级相同。

写入由宿主处理：单次确认只改当前会话的局部原文、一次撤销；保护快照／选区、只读、冲突、组合输入，禁止在不兼容的已有公式或围栏内嵌套块，焦点可返回，Escape 取消。UI 和 AI 复用类型化模板计划；外部 MCP 走独立版本的目录查询／模板计划及现有受权写入，不模拟点击，不改冻结 v1。

## 复跑

```powershell
node scripts/check-cherry-formula-template-upstream.mjs docs/audit/cherry-gap-2026-11-26/cherry-markdown-0.11.13.tgz
```

[脚本](../../scripts/check-cherry-formula-template-upstream.mjs)复用仓库的隔离浏览器助手；需要 `MOSAICMIND_BROWSER_NODE_MODULES` 指向含 Playwright 的目录，`MOSAICMIND_CHROMIUM` 可指定本机 Edge。4 条上游观察通过、浏览器错误 0，证据在 `docs/audit/cherry-formula-template-upstream-1795660326118/`。产品实现、窄窗／主题／键盘、双输入真实 IME、一次撤销、过期和授权负例尚未验收。
