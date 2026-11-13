# Markdown 性能与关闭：历史摘要

本页记录 2026-10-20 旧宿主的四轮专项，保留原顺序与结果入口；完整报告、失败列表与诊断解释见[维护与恢复](maintenance.md)。各 JSON 中的候选、原始样本、慢项和证据路径保持原样。当前宿主与验证范围见 [Cherry 子系统](cherry-document-subsystem.md)，不能把旧通过数字套给新候选。

复现流程见[回归手册](regression.md)，当前门槛见 [CONTRACTS](../CONTRACTS.md)。常规输入、隐藏分析、有 DOM 完整预览和独立消费者分别测量；beforeinput 到第二 rAF 与 CDP 往返时钟分开，GC 诊断不算自然内存。各轮未测真实 IME、读屏、DPI 或安装；工程通过不替代人工验收。

<a id="markdown-live-followup"></a>

## 关闭与大文档（2026-10-20）

最终候选 `reliability-final-performance-20261020-4`；[完整结果](markdown-live-followup-results.json)。修复关闭保护抛错后跳过后续独立保存的路径；减少 micromark 事件前缀复制、完整 AST/HAST 传输和无语法长段解析成本。没有更换正文权威、删内容或绕过保存。

当轮四项既定门槛通过，但常规 1 MiB 输入约 99.40/65.10 ms，完整 DOM 预览约 1408.20/1316.70 ms（自动/标准，扣 150 ms）；不宣称全面实时。独立自然长稳 30 分 18.578 秒/67 周期正常关闭；前序关闭超时仍未复现、根因未定，观察器/驱动修订不算根因修复。

<a id="markdown-live-memory-performance"></a>

## 内存归因（2026-10-20）

[完整结果](markdown-live-memory-performance-results.json)。限制可见预览图片缓存，补充主/Worker isolate 与进程树取样，区分可达数据大小、独占 retained size 和自然占用。未通过删撤销、缩文档或强制 GC 制造性能通过。

当轮四项门槛通过，1 MiB 完整 DOM 仍超过 1 秒；常规输入、标题终态和富语法长段仍有慢项。一个诊断驱动等待维护标记失败，修正后正常退出；失败和工程修正保留在原结果/旧稿。原正常关闭超时与总进程内存归因未解决。

<a id="markdown-live-input-parser-continuation"></a>

## Lezer 与 isolate 续测（2026-10-20）

[完整结果](markdown-live-input-parser-continuation-results.json)。减少 Lezer 链接标记的重复前缀扫描，在主线程解码前拒绝已失效预览。与未修改解析器做 3009 项结构/位置/编辑对照；没有分段替换解析器或裁剪完整消费者。

长段仍会整段重解析。遥测文件重名、守卫/时序等失败轮保留；最终输入帧、Worker 与长任务分段核对，不混用普通/即时/长稳样本。改进不证明超长富语法低延迟、总内存改善或原关闭问题已解决。

<a id="markdown-live-long-tail"></a>

## 长段与持有路径（2026-10-20）

最终性能轮 `long-tail-performance-final-20261020-2`；[完整结果](markdown-live-long-tail-results.json)。完善请求排队遥测、派生引用释放与持有路径诊断；前序 runtime/collector 不同及夹具 SHA 不同的轮次分开保留，未选取各轮最优值拼接。

最终自然长稳 68 次取样中 Worker 始终为 1、URL 220/220 释放；主 JS 堆首/末/最大 92.10/24.74/215.51 MiB，进程树 private 首/末/最大 882.47/1103.22/2240.46 MiB。首末状态不同，不能用 JS 下降证明进程内存改善或无泄漏。正常关闭及重启物理核验通过，但原关闭超时根因仍未定。

## 仍适用的限制

1 MiB 编辑与完整预览、富语法整段重解析、renderer/native private bytes 和非预期旧 React state 的最终释放仍需当前候选复测。旧稿中的 T14-G01 阻断描述只对应当时；后续已通过有损确认后新建 Markdown 副本解决该项，当前发布仍受其他桌面/人工门槛阻断，见 [STATUS](../STATUS.md)。
