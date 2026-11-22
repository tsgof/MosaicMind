# W06 隔离工作台验收

2026-11-22 · **本轮三个验收场景通过；正式构建仍关闭。** 仅源码模式和分栏左侧的标题章节；未扩展代码块、引用、列表或表格折叠，也不改右侧已有的预览功能。

后续已补长文 CRLF、键盘、分栏滚动、深色窄窗和无障碍树，见 [W06 发布前补验](markdown-source-fold-release-gates.md)。下文保留首轮隔离验收记录。当前状态见[默认构建回归](markdown-source-fold-default.md)。

## 构建与隔离

从仓库根目录运行 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-w06-workbench.ps1`。首轮使用 Vite `w06-workbench` 模式；现在脚本用默认 Vite 构建与独立 Cargo 输出目录、独立 appId，不生成安装包。产物和 `candidate.json` 在 `docs/audit/w06-workbench-<时间戳>/`。实际验收 EXE SHA-256：`430fc7ed0c1a40f2013e61fa129b0b462db06b68172508b8f412c3ac264c7f41`。

隔离 Win11 (`MosaicMind-D02-Win11`)，独立标识 `com.mosaicmind.w06workbench`、应用数据目录及 WebView2 用户数据目录。验证 `msedgewebview2.exe` 确实由该测试 EXE 启动（WebView2 157.0.4341.60），只用合成笔记，无正式安装或真实数据。结束后退出测试程序、关闭调试端口，恢复虚拟机输入法列表并正常关机；简体中文基础词典留在隔离虚拟机内。

## 同一工作台进程实测

| 项目 | 结果 |
| --- | --- |
| 真实微软拼音 | 兼容输入、分栏左侧：首次点已折叠的标题行，立即用 Windows 键盘输入 `nihao`。第一键 `n` 进入实际预编辑；候选显示 `你好` 时，编辑器原文和 SQLite 正文均未改变。空格选词后通篇比对，仅当前标题增加 `你好`；一次真实 `Ctrl+Z` 恢复完整原文，折叠保留。 |
| 分栏和导航 | 左侧隐藏章节，右侧仍显示被隐藏的文本和子标题。查找命中展开并选中准确文本；目录命中展开并定位到子标题。夹具中仅四个标题有折叠标记，围栏、引用、列表和表格无标记。 |
| 保存和切换 | 源码／分栏、兼容／标准输入往返保留折叠、非空选区、当前草稿及撤销历史。折叠前后 SQLite 原文、revision 和历史版本数完全相同（revision 6，版本数 6）；另做后续真实保存链测试，编辑和跨切换撤销分别在 SQLite 读回，最终原文恢复。 |

- 同一最终进程使用 `scripts/check-w06-workbench-desktop.mjs` 完成 `rearm → pending → commit → undo → navigation`。`prepare` 用于空白隔离库造夹具；`rearm` 只接受已保存的同一合成正文。Node 22+ 通过 guest localhost CDP 准备夹具和取证；中文输入与候选确认、单次撤销由 Windows 桌面鼠标／键盘完成，不用 CDP 注入 IME。候选弹窗内选了「Not now」，未启用 Bing 联网建议。
- 原始证据保留一次验收脚本误判：真实最终 `input` 及候选 `compositionupdate` 为 trusted，而该实例的 `compositionend` 为 untrusted。修正脚本断言为可信最终 `input`、组合结束及整篇原文一致，在同一输入提交上复核通过；没有重打字或修改候选构建。正式结果以后续比对和原始事件为准。
- `npm run typecheck`、`npm run lint`、`npm test`（161 文件、1,429 通过），隔离前端和 Tauri Release 编译通过。默认宿主折叠探针 4 场景、兼容原型回归 11 项通过。默认宿主有意在核验无默认折叠栏后才注入上游探针。
- 原始截图、事件、SQLite 比对和构建清单：`docs/audit/w06-workbench-20261122-112950/`。尚未验证物理机器/DPI、读屏、长文与 CRLF，深色和窄窗仅做过独立原型检查；本轮不构成正式发布验收。
