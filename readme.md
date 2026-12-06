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

**KuroBridge Omni**（原 `KuroAdapter`）是 KuroBridge 的全量线服务端实现，以各 MC 平台薄壳看护内嵌 Node.js 子进程运行 `bridge/core` 与 `kurobridge-ws` 服务端，协议契约单向消费自 [KuroProtocol](https://github.com/Kuro-Bridge/Protocol)（`@kuro-bridge/protocol`）。

## 运行形态

| 形态 | 说明 | 适用场景 |
| :--- | :--- | :--- |
| **`embedded`** | JAR 内嵌 Node.js 运行时与 `napuketto`，开箱扫码直连 | 单机服主快速部署 |
| **`external`** | 纯净 `kurobridge-ws` 服务端，监听 `ws.port` 待外部对端连入 | 独立 [Adapter-Koishi](https://github.com/Kuro-Bridge/Adapter-Koishi) 或跨机部署 |

## 平台支持

| 家族 | 平台 | 状态 | 说明 |
| :--- | :--- | :--- | :--- |
| **JE** | **Paper** | 可用 | 主形态，`1.12.2 ~ 26.3` universal 单 JAR（自含 Node 运行时） |
| **JE** | **Fabric** | 首版 | 1.21.4 Mod 薄壳，支持四事件、status 与命令 |
| **JE** | **NeoForge / Velocity** | 骨架 | 仅 Gradle 模块占位 |
| **BE** | **LeviLamina / LSE** | 待真机 | TS 薄壳（WS 回环），修改配置需重启 |
| **BE** | **Endstone** | 待真机 | C++ 薄壳，portable 层与 `clang-cl` DLL 已构建 |

## 快速开始

- **运行环境**：Node.js 24.23.0+、pnpm 11+、JDK 25（Java 字节码 target 8；Paper 产物自带运行时，服主无需装 Node）
- **开发与构建**：

```bash
pnpm install
pnpm build:jar    # TS 构建 → 嵌入运行时 → Paper shadowJar + Fabric remapJar
pnpm check        # 构建前置 + Biome + tsc + LSE 类型检查 + 文档与版本门禁
pnpm test         # Vitest 测试套件
```

构建后将 `platforms/je/paper/build/libs/kurobridge-1.0.0.jar` 放入 Paper 的 `plugins/` 目录（或从 [Releases](https://github.com/Kuro-Bridge/Omni/releases) 下载）。首次启动会生成 `plugins/kurobridge/config.jsonc` 并写入随机 `token`，填入 `channels` 即可连接对端（完整配置见[配置参考](./docs/reference/config.md)）。

## 文档

完整文档路由见 [文档索引](./docs/README.md)：

- **架构与运行**：[架构总览](./docs/architecture/overview.md) · [运行时与生命周期](./docs/architecture/runtime.md) · [项目现状](./docs/status.md) · [决策台账](./docs/decisions.md)
- **模块拆解**：[bridge/core](./docs/modules/bridge-core.md) · [bridge/embedded](./docs/modules/bridge-embedded.md) · [JE 平台](./docs/modules/je.md) · [LSE](./docs/modules/be-lse.md) · [Endstone](./docs/modules/be-endstone.md)
- **参考与指南**：[配置参考](./docs/reference/config.md) · [协议参考](./docs/reference/protocol.md) · [开发指南](./docs/guides/development.md) · [构建与发布](./docs/guides/build.md) · [工程指南](./AGENTS.md)

## English

**KuroBridge Omni** (formerly `KuroAdapter`) is the full-line Minecraft server implementation for KuroBridge. Lightweight platform thin shells supervise an embedded Node.js subprocess running the platform-agnostic `bridge/core` and `kurobridge-ws` server, consuming wire contracts strictly from `@kuro-bridge/protocol` ([KuroProtocol](https://github.com/Kuro-Bridge/Protocol)).

- **Modes**: `embedded` (bundles Node.js + `napuketto` for out-of-the-box login) or `external` (standalone WS server for external peers like `Adapter-Koishi`).
- **Build & Check**: `pnpm install && pnpm build:jar`, `pnpm check`, `pnpm test`.
- **Documentation**: Maintained in Chinese; see [docs/README.md](./docs/README.md).

*MIT License ([LICENSE](./LICENSE)).*
