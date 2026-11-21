# Markdown 受管图片裁剪（2026-11-18）

在「图片调整 → 裁剪图片」中，输入以原图左上角为原点的整数像素坐标及宽高。框外蒙层是裁掉的区域；预览不写正文、不创建资源。首版使用可键盘编辑的矩形数值，不提供旋转、批量裁剪、拖柄或重采样。

「准备裁剪副本」在本机从已获当前文档授权的原图租约取像素，保留矩形像素与透明度，输出**新 PNG**（最多 8 MiB；超出时显式报错，可缩小区域后重试），不承诺保留文件元数据。使用既有资源写入、验证、关联与回执；「确认替换此处引用」才复用引用替换的一次局部事务与撤销。替代文本、标题、显示宽度和对齐不变；原图文件、其他引用、授权和历史不改。使用浏览器 Canvas 2D 与现有资源管道，无新增依赖；矩形复制不需要引入额外图像编辑库。

只允许原图内较小的非空矩形。在固定项目、文档、会话、原文版本及范围失效后不继续关联或替换；已在途或已关联的资源按既有生命周期处理。编码、解码与导入错误不改正文。取消裁剪预览、停止资源任务、只读、IME、重复确认和过期不产生额外提交；保存沿自动保存和显式保存的原协调器。

## AI / MCP

本地像素处理与类型化引用补丁分别使用 `encodeImageCrop` 和 `planMarkdownImageReplacement`。既有 MCP 主体没有按项目、文档与资源绑定的原图读取和生成授权，不开放路径、裸 ID、任意像素输入或裁剪动作，不改 v1。[覆盖矩阵](../mcp/capabilities.csv) `note.image_crop_ui.crop` 记录人工入口、限制、验收人与复查条件。

## 验收与复现

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario images-crop -CdpPort 19896
& scripts/run-checks.ps1
```

| 范围 | 实测与证据（`docs/audit/`） |
| --- | --- |
| 独立 Windows Release | 裁剪 18 项、正常重启 6 项，控制台错误 0：`cherry-images-crop-desktop-20261118213448/`。真实原生选图；从合成 640×320 PNG 的 `(160,80)` 裁出 320×160，实际解码检查两个角点 RGBA（其中一个是单像素标记），排除整图缩放或错误偏移。预览、取消和资源就绪时正文未改。确认仅改一处，回焦、一次撤销及重做、原图副本授权与历史、SQLite 保存及重启像素读回通过；两次正常关闭，无强退。 |
| 引用替换桌面回归 | `cherry-images-replace-desktop-20261118213942/`：15 项及正常重启 5 项通过，控制台错误 0；重新验证两次原生选图及原有替换路径。 |
| Edge 图片专项 | 41 项通过、错误 0：`cherry-workbench-1795009102195/`。含键盘进入/返回、非整数拒绝、560 px 深浅主题裁剪预览；原尺寸和拖宽故障注入按预期失败：`cherry-workbench-1795009124775/failure.json`、`cherry-workbench-1795009142634/failure.json`。 |
| 工程检查 | `checks-20261118-213713-d54e3c26/`：写作契约、覆盖矩阵、类型、lint、Vitest 144 文件 / 1,311 项、仓储集成 131 项、生产构建、两项 Worker 均通过。覆盖取消编码、过期编码结果、编码错误未写入、旧工具拒绝裁剪动作。 |

截图：桌面目录的 `images-crop-preview.png`、`images-replacement-applied.png`、`images-replacement-restart.png`；Edge 目录的 `image-crop-light-560.png`、`image-crop-dark-560.png`。原始证据不提交。

未手验 JPEG/EXIF 方向、透明 PNG 边缘或 8 MiB 实际超限、真人 IME、系统读屏及物理 DPI。不开放 MCP 裁剪，无真实模型裁剪可测；Rust 源码未修改，以独立 Release 验证原生读写及重启，未单跑 Rust 单测或正式安装验收。
