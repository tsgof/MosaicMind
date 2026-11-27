# 单图装饰：Cherry 原版基线

2026-11-26。仅复现上游，不代表 MosaicMind 已实施。对应[差距复核](../research/CHERRY_FEATURE_GAPS_2026-11-26.md)的第二项。

## 原版行为

- 固定 Cherry 基础库 0.11.13、提交 `3a5868d51ce28634cafbf4259e4ff6e3eb36fb57`，使用经 SHA-512 校验的 npm 发行物、分栏、隔离 Edge 和合成数据。夹具让两个引用使用完全相同的 PNG。
- 单击图打开就地工具条。上排依次是边框、阴影、圆角；分隔线下是左／中／右对齐及左／右浮动。已启用状态独立，三个装饰可叠加。
- 逐项检查了实际计算样式与 `#B`、`#S`、`#R` 原文标记。关闭阴影不清除另外两项，第二个引用和图片 URL 不变。`previewOnly` 下单击不开编辑浮条，原文无变化。
- 参考路径为上游 `packages/cherry-markdown/src/utils/imgToolHandler.js`、`toolbars/PreviewerBubble.js`、`sass/previewer.scss` 和 `sass/icons/` 中的 `imgDeco*`／`imgAlign*`。按固定版本核对图标、样式、许可和第三方声明后再引入，不移植上游的 DOM 写回、alt 标记或源码位置推断。

## 入口差异与当时的提案

MosaicMind 的单击和 Enter 已用于[查看大图](markdown-image-viewer.md)，分栏还提供「调整图片」和拖宽。直接接管单击会改变已验收的灯箱手势。已确认采用独立入口，当前状态见[实施专项](markdown-image-decoration.md)。

建议保留单击查看大图，在可写分栏为当前图加独立「图片样式」入口，从该入口打开原版两排就地浮条，复用原图标、顺序和开关状态。已有「调整图片」、拖宽、替换和裁剪保留；只读预览能看效果，不能编辑。装饰按图片引用写入现有 `:image` 语法的受限属性，使用固定快照、类型化局部补丁和主撤销栈。已有图片工具 schema 保持不变，外部 MCP 使用新版本查询／设置入口与现有授权写入。此段为待确认方案，不是产品状态。

后续专项须核对真实开关、同资源引用隔离、一次撤销、关闭与回焦、窄栏及主题、过期与权限负例、图片场景与导出回归，以及隔离桌面保存／重启。

## 复跑

```powershell
node scripts/check-cherry-image-decoration-upstream.mjs docs/audit/cherry-gap-2026-11-26/cherry-markdown-0.11.13.tgz
```

[复现脚本](../../scripts/check-cherry-image-decoration-upstream.mjs)复用隔离浏览器助手，`MOSAICMIND_BROWSER_NODE_MODULES` 指向 Playwright 安装目录，`MOSAICMIND_CHROMIUM` 可指定 Edge。6 条上游观察通过，浏览器错误 0。结果和截图在 `docs/audit/cherry-image-decoration-upstream-1795664158697/`。本轮没有改产品源码，不计 MosaicMind 产品或桌面验收。
