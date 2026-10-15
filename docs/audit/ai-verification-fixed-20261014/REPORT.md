# 浮层遮挡修复与回归报告

本轮修复了素材收件箱遮挡审核工具栏的问题，并在不隐藏 DOM 的情况下完成 AI 页面验收。

## 修改

- `src/App.tsx`：将 `AssetTray` 放入主内容区域，作为正常布局元素渲染。
- `src/styles.css`：移除 fixed 定位和跨页面覆盖，保留独立区域的最大高度与滚动。
- `scripts/desktop-restart-check.mjs`：只选择隔离应用的 1420 页面 target，避免连接到旧 WebView。

## 检查结果

- `npm run typecheck`：通过。
- `npm test`：14 文件、61 项通过。
- `npm run test:integration`：11/11 通过。
- `npm run build`：通过，2160 模块。
- `npm run lint`：通过，0 警告。
- `cargo test --manifest-path src-tauri/Cargo.toml --lib`：3/3 通过。
- AI 页面验收：15 项全部通过；没有隐藏 `.asset-tray`，覆盖审核预览、端点依赖、单条/批量确认、拒绝、编辑待确认、撤销、证据跳转、图谱、搜索索引和 760×560 布局。
- 基础桌面回归：35 项断言通过。第二阶段重启校验受旧 Vite 进程占用 1420 端口影响，未完成；不是产品断言失败。关闭旧进程后需单独重跑重启阶段。

## 结果

此前的素材浮层遮挡问题已解决。剩余阻断是回归脚本清理/端口生命周期问题，以及真实 Provider、PDF/OCR、音频、安装包和真人无障碍环境仍未覆盖。
