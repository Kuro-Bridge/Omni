<div align="center">
<h1 id="kurobridge-omni">
  <img src=".github/assets/wordmark.svg" alt="KuroBridge Omni" width="800">
</h1>
<p>
  <a href="https://github.com/Kuro-Bridge/Omni/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Kuro-Bridge/Omni/ci.yml?style=flat-square&label=CI" alt="CI"></a>&emsp;
  <a href="https://github.com/Kuro-Bridge/Omni/releases"><img src="https://img.shields.io/github/v/release/Kuro-Bridge/Omni?style=flat-square&label=release" alt="Release"></a>&emsp;
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="License"></a>
</p>
</div>

**KuroBridge Omni** 是面向面板服 / 单 JAR 部署场景的 KuroBridge 全量线 Java 服务端实现，以轻薄的 Java 插件/模组看护内嵌 Node.js 子进程运行 `bridge/core` 与 `kurobridge-ws` 服务端，同时支持内嵌 `napuketto` 与外接独立 [Adapter-Koishi](https://github.com/Kuro-Bridge/Adapter-Koishi)，协议契约单向消费自 [Protocol](https://github.com/Kuro-Bridge/Protocol)（`@kuro-bridge/protocol`）。

## 运行形态

| 形态 | 说明 | 适用场景 |
| :--- | :--- | :--- |
| **`embedded`** | JAR 内嵌 Node.js 运行时与 `napuketto`，开箱扫码直连 | 单机服主快速部署 |
| **`external`** | 纯净 `kurobridge-ws` 服务端，监听 `ws.port` 待外部对端连入 | 独立 [Adapter-Koishi](https://github.com/Kuro-Bridge/Adapter-Koishi) 或跨机部署 |

## 平台支持

| 服务端 | 状态 | 说明 |
| :--- | :--- | :--- |
| **Paper（及 Bukkit 系分支）** | 可用 | 主形态，`1.12.2 ~ 26.3` 通用单 JAR（Paper / Purpur / Leaves / Spigot），按宿主平台分包（`linux-x64` / `linux-arm64` / `win-x64`） |
| **Fabric** | 首版 | 1.21.4 Mod 薄壳，支持四事件、status 与命令，同按宿主平台分包 |

## 快速开始

- **运行环境**：Node.js（见 `tooling/runtime-manifest.json`）、pnpm、JDK 25（Java 字节码 target 8；产物自带对应平台 Node 运行时，面板服服主无需装 Node）
- **开发与构建**：

```bash
pnpm install
KUROBRIDGE_EMBED_TARGETS=linux-x64 pnpm build:jar   # 单平台 Lean JAR（推荐面板服分发，约 50 MB）
pnpm build:jar                                      # 全平台合体 JAR（本地调试）
pnpm check                                          # 构建前置 + Biome + tsc + 文档/版本/运行时/fallow 门禁
pnpm test                                           # Vitest 测试套件
```

从 [Releases](https://github.com/Kuro-Bridge/Omni/releases) 下载对应运行环境的单 JAR（例如 `kurobridge-<version>-linux-x64.jar`），或将本地构建的 `minecraft/paper/build/libs/kurobridge-<version>.jar` 放入 Paper 的 `plugins/` 目录（Fabric 放入 `mods/`）。首次启动会生成 `plugins/kurobridge/config.jsonc` 并写入随机 `token`，填入 `channels` 即可连接对端（完整配置见[配置参考](./docs/reference/config.md)）。

## 文档

完整文档路由见 [文档索引](./docs/README.md)：

- **架构与运行**：[架构总览](./docs/architecture/overview.md) · [运行时与生命周期](./docs/architecture/runtime.md) · [项目现状](./docs/status.md) · [决策台账](./docs/decisions.md)
- **模块拆解**：[bridge/core](./docs/modules/bridge-core.md) · [bridge/embedded](./docs/modules/bridge-embedded.md) · [Java 服务端薄壳](./docs/modules/je.md)
- **参考与指南**：[配置参考](./docs/reference/config.md) · [协议参考](./docs/reference/protocol.md) · [开发指南](./docs/guides/development.md) · [构建与发布](./docs/guides/build.md) · [工程指南](./AGENTS.md)

## English

**KuroBridge Omni** is the full-line Minecraft server implementation for KuroBridge. Lightweight platform thin shells supervise an embedded Node.js subprocess running the platform-agnostic `bridge/core` and `kurobridge-ws` server, consuming wire contracts strictly from `@kuro-bridge/protocol` ([Protocol](https://github.com/Kuro-Bridge/Protocol)).

- **Modes**: `embedded` (bundles Node.js + `napuketto` for out-of-the-box login) or `external` (standalone WS server for external peers like `Adapter-Koishi`).
- **Build & Check**: `pnpm install && pnpm build:jar`, `pnpm check`, `pnpm test`.
- **Documentation**: Maintained in Chinese; see [docs/README.md](./docs/README.md).

*MIT License ([LICENSE](./LICENSE)).*
