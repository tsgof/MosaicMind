# MosaicMind 整体架构评审与演进计划

基于 2026-10-29 架构评审，2026-11-10 核对启动/关闭的已落地接缝。本文维护架构目标与差距；任务完成度见台账，不把整份方案标为已实施或未实施。

落实本提案时使用[可执行开发计划](DEVELOPMENT_PLAN.md)及[任务台账](development-tasks.json)：任务卡、依赖、检查组、工作量、状态与回退方式以该处为准。

本文维护全产品模块边界、跨域数据流、改造顺序和架构验收。已实现状态仍以 [STATUS](STATUS.md) 为准；不可破坏的行为以 [CONTRACTS](CONTRACTS.md) 为准；AI 专项沿用 [ADR](AI_PLUGIN_ARCHITECTURE.md)、[R1-A](ai/R1A_SPEC.md)及[持久化设计](ai/PERSISTENCE_DESIGN.md)，不在这里另建提案状态机。R2/R3 仍为按需研究，不因本计划而启动。

## 1. 结论与设计取舍

详见 [overview](ARCHITECTURE_PLAN.overview.md)。

## 2. 当前架构：证据与缺口

详见 [overview](ARCHITECTURE_PLAN.overview.md)。

## 3. 目标模块与依赖方向

详见 [modules](ARCHITECTURE_PLAN.modules.md)。

## 4. 数据权威、会话与视图

详见 [reliability](ARCHITECTURE_PLAN.reliability.md)。

## 5. 生命周期与可靠操作

详见 [reliability](ARCHITECTURE_PLAN.reliability.md)。

## 6. 持久化与素材重设计

详见 [reliability](ARCHITECTURE_PLAN.reliability.md)。

## 7. 证据知识与多视图

详见 [reliability](ARCHITECTURE_PLAN.reliability.md)。

## 8. AI/MCP 与扩展：在现有计划上收口

详见 [delivery](ARCHITECTURE_PLAN.delivery.md)。

## 9. 性能、资源与可验证边界

详见 [delivery](ARCHITECTURE_PLAN.delivery.md)。

## 10. 实施路线与可交付切片

详见 [delivery](ARCHITECTURE_PLAN.delivery.md)。

## 11. 架构验收与决策维护

详见 [delivery](ARCHITECTURE_PLAN.delivery.md)。

## 12. 历史评审依据

详见 [delivery](ARCHITECTURE_PLAN.delivery.md)。
