# Cherry 桌面原文件定位对照

## 锁定范围

- 上游：`@cherry-markdown/client@0.5.3`，发布 tag 解引用为 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`；内嵌基础库 0.11.13。目标是 Windows 桌面端，非 npm 浏览器示例或 Milkdown 插件。上游根 `LICENSE` 为 Apache-2.0（另列第三方组件）；复用范围仅为 `packages/client/src/components/StatusBar.tsx` 的文件名控件和 `status-bar.css` 的对应样式，不引入整套 Vue 状态栏和上游文件 store。版权、许可证和宿主改动已登记在 `public/EDITOR-THIRD-PARTY-NOTICES.txt`。
- 合成夹具：同一目录放 `原文件, with spaces.md` 与 `邻居.md`，确认是选中文件而不只是打开目录；上游使用中文界面、默认双栏，1200×760。测试上游须使用独立 appId、不安装、不注册文件关联，不在实际使用的上游应用中切换文件。原始资料及夹具在 `docs/audit/cherry-gap-2026-11-26/file-reveal-upstream/`。

## 原生复用取舍

上游锁定 Rust `tauri-plugin-opener` 2.2.5（Apache-2.0 或 MIT），对外导出 Rust `reveal_item_in_dir`。该版本 Windows 实现可能内部降级到打开目录，返回值不能区分「已选中」与「只打开目录」，部分 Shell 错误也不向上层返回。因此不直接调用该插件；沿本项目已有 Windows Shell 接入，明确区分选中请求成功、仅打开目录和失败。只接受已核实的外部会话，不注册上游 renderer opener 权限。

## 行为矩阵

| 上游动作／源码预期 | MosaicMind 入口／验收 | 状态 |
|---|---|---|
| 状态栏左侧显示当前文件名；有路径时可点击，悬停显示说明及全路径；未命名不调用系统 | 仅在已确认的外部原文件窗口出现；复用文件名控件样式，键盘 Tab/Enter/Space 可达；导入副本和预检确认前无入口 | 已实现；底部对话框位置为批准差异 |
| `revealItemInDir` 先打开资源管理器并选中文件 | 用活动会话 ID 解析路径，重验文件身份；包含中文、空格和逗号的路径必须在 Explorer 中实际选中，邻居不能被选中 | 上游与本项目均已实测 Explorer 选中 |
| 定位失败后以 `openPath` 打开所在目录 | 仅允许已核实的原父目录；显示「已打开所在文件夹」而不宣称选中文件。原文件已移动、替换或父目录不能核实时应明确拒绝，不猜测新位置 | 已实现；拒绝移动、替换与失效会话已验，Shell 父目录回退待实测 |
| 两步均失败：显示错误、自动把路径写入剪贴板；复制失败再报错 | 显示可重试错误，保留可选中的路径，不自动覆盖系统剪贴板 | 已批准差异；错误重试保留，未接入系统剪贴板 |
| 文件名是带 `title` 的可点击 `span`，不提供按钮原生键盘语义 | 以外观一致的语义按钮补键盘和可见焦点；浅/深色、高对比、窄窗、长路径、省略及完整提示需验收 | 已实现语义按钮，见产品验收 |

## 宿主适配与验收边界

MosaicMind 的外部编辑是有预检的独立对话框，不是 Cherry 的全窗口，也没有 Cherry 状态栏。用户已确认复用原版文件名控件并放在该对话框底部状态行，保留顶部完整路径，不移植整条状态栏；失败可重试，不自动覆写剪贴板。

定位不保存、不检查点、不重新授权；对照运行前后原文 SHA-256 和恢复状态，验证失效会话、同名替换、已删除目标及错误重试。原生接口只接受活动外部文件会话 ID，不开放任意路径或通用 shell。外部 AI/MCP 未有文件主体和授权边界；用同一类型化动作设计，不开放路径、剪贴板或 Explorer 通配权限。替代入口为可信外部文件窗口；文件互操作／MCP 维护者在外部文件独立 Grant 与宿主可见授权可用后复查。隔离桌面回归见[原位保存专项](../verification/external-markdown-save.md#在资源管理器定位原文件)。

## 2026-11-26 · 上游隔离 Windows 实测

- 固定提交源码，以 Node 22.22.0、Yarn 1.22.22 和冻结的 `yarn.lock` 装依赖；内嵌 npm 发布的基础库 0.11.13（SHA-512 与 `scripts/cherry-upstream-browser.mjs` 一致）。在 `packages/client` 执行 `vp build`，再以审计覆盖配置 `tauri build --no-bundle --config <isolated-tauri.json>` 构建。仅覆盖 appId、窗口尺寸及打包设置；没有改上游组件或 handler，未安装、未注册文件关联。
- 通过独立 EXE 打开合成文件，核对 PID、EXE、启动时间、appId 和 WebView2 存储。实测状态栏显示文件名、悬停说明含路径；点击后通过 Explorer 的选中项确认是 `原文件, with spaces.md`，不是仅打开目录。文件字节不变，页面错误 0，独立进程正常关闭。
- 证据均在上文审计目录：`frontend-build.log`、`native-build.log`、`process-identity.json`、`upstream-file-name.png`、`desktop-result.json`、`process-close.json`。打开父目录和剪贴板错误链路本轮仅核源码，未实测；这一段是上游证据，不代替后续产品侧验收。
