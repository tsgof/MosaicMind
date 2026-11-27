# 表格联动地图

在项目 Markdown 笔记中，选择 **图示 → 从文中表格制图 → 地图**。可用当前文档已插入的 GeoJSON 附件，也可选本地文件或输入公开 HTTPS URL。导入后在原资源面板确认准备、插入链接，再回到制图面板选附件和区域／数值列；先预览，再确认在表下插入联动地图。外部原文件没有受管附件会话，请先显式导入为项目笔记副本。

## 数据、网络与导出

- `table-map` v1 仅记录列名与本笔记的 `mosaicmind-resource` 绑定；没有 URL、文件路径或几何数据。按唯一表头和 GeoJSON 的 `properties.name` 精确取值，拒绝重复区域、非法数值及未知区域。没有数值的区块和真实 0 不混淆。保留源表和其它正文，预览不改正文，显式插入支持一次撤销；附件准备、关联、确认和原回执沿项目现有资源流程。
- `.geojson` / `.json` 需为 UTF-8 Polygon／MultiPolygon FeatureCollection，最多 2 MiB、500 区域及 50,000 坐标。区域名来自已校验几何，不对实际地名做模糊匹配，不分发真实地图或默认边界。选文件和预览不会发起地图网络请求。
- 从 URL 导入先展示 HTTPS 来源，确认才通过独立原生任务下载，不附正文或登录凭据。仅允许默认端口的公开域名；解析后锁定所检地址，拒绝内部／回环地址、自动代理、重定向及无效证书；总超时 18 秒，下载限单任务、2 MiB，可取消。网络只用于该次显式导入；后续打开、保存和导出读取已授权且核实摘要的本地快照。
- 使用 ECharts 6.0.0 SVG，保留 Cherry 区块、悬停、色标、缩放／平移及图内下载路径。图下有键盘可展开的数据明细。注册槽位限 20 个活动实例，释放时抹去旧几何。分栏、阅读及 HTML／打印用本地数据，渲染或授权失败保留文字明细；没有外网回退。
- Markdown 原文保留绑定。文档包携带已授权的几何副本并把围栏中的 URI 重写为相对文件名；**普通 Markdown 导入不会自动信任相对附件**，重新建立地图时需要显式导入包内的几何并重新绑定。项目备份和草稿恢复以语义引用扫描计入该资源，备份恢复按新绑定 ID 重写，不把任意代码示例当成真引用。
- AI/MCP 专用导入、下载待确认、预览和插入动作未开放。替代：可信 UI；已有受管附件和活动原文时，有效授权内 `notes_patch` 可写固定围栏，但不具备下载、授权或地图预览。Markdown／MCP 维护者在独立版本授权、快照、人工确认、撤销及原回执验收就绪后复查，不扩既有 v1。

## 验收

```powershell
npm test -- src/application/markdownTableMap.test.ts src/domain/managedGeoJson.test.ts src/services/managedMapRender.test.ts src/services/documentResources.test.ts
cargo test --manifest-path src-tauri/Cargo.toml --lib resource_files
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-markdown-chart-desktop.ps1 -Scenario table-map -CdpPort 19975
```

用隔离独立 appId 及合成几何验收。可选 `MOSAICMIND_TEST_MAP_HTTPS=1` 用公共 HTTPS 回显服务验证同一合成夹具；不发送真实笔记或实际地图。验收分别记录合成夹具、工程、原生下载和项目备份／文档包往返，不相互替代。固定原版证据见[高级图表对照](../research/CHERRY_ADVANCED_TABLE_CHART_BASELINE.md)。

### 2026-11-26 结果

- 隔离 Windows Release／WebView2，本地文件：首次 **10 项**、重启 **4 项**，控制台错误 0，`docs/audit/cherry-table-map-desktop-20261126212405/`。浏览器文件选择后用实际附件准备、SQLite 关联、正文局部插入、重开、悬停及真实地图 SVG；跨笔记读取拒绝。
- 独立 Release 身份，公共 HTTPS 合成回显：首次 **11 项**、重启 **4 项**，控制台错误 0，`docs/audit/cherry-table-map-desktop-20261126212112/`。URL 审阅及取消不改正文；确认后实际下载、校验、关联，不将来源写入正文，重启只重绘保存副本。另一回显服务的 HTTP 402 失败有明确信息、未关联；不把该失败计入通过。
- 工程跑全量 `scripts/run-checks.ps1 -Full` **11 检查**通过：前端 1,605、仓储 139、Rust 128，见 `docs/audit/checks-20261126-211340-ff3306e5/`。最后的缺值区配色和请求标识改动再跑前端类型/lint/定向 49、原生资源 14、独立 Release；日志 `docs/audit/map-final-engineering.log`、`docs/audit/map-final-native.log`。关联改动的散点 9、雷达/热力 7 组在隔离 Edge 复测通过。
- GeoJSON 绑定的文档包／备份引用 UTF-16 区间及重映射有定向测试；本轮没有单独做地图文档包/备份的完整 UI 往返，也没有实测地图的物理 DPI、读屏、色标拖动和真实打印。现有 MCP 缺口保留，不标对外可用。
