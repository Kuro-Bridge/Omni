# minecraft/ —— Java 服务端薄壳

> Java 服务端适配（Gradle 多模块，ADR-019：一个服务端 = 一个模块）：`:core` 薄壳核心
> （IPC 编解码 + 进程管理，零 Bukkit API）+ 各服务端适配模块。业务核心在 Node 侧
> `bridge/core`，Java 只做桥接薄壳。实况以 [docs/status.md](../docs/status.md) 为准。

## 模块状态

| 模块 | 状态 |
|---|---|
| `core/` | 主力在用（IPC 编解码 / 进程生命周期，JUnit 覆盖） |
| `paper/` | 主力在用（Paper 及 Bukkit 系分支 universal 单 JAR，`shadowJar` 产出可分发 JAR） |
| `fabric/` | 首版 mod 壳已实现（chat/join/quit/death/status 五事件对齐 paper，chat/status 两格有登记差异） |

## 文档

- 模块设计与运行期契约：[docs/modules/je.md](../docs/modules/je.md)
- fabric 包级设计（首版）：[fabric/docs/design.md](fabric/docs/design.md)
