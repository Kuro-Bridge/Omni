# KuroBridge Omni 工程指南

> **上下文省流铁律（必读）**：
> 1. **按需读文档**：严禁开局通读 `docs/`！按「文档地图」只读当前改动直接涉及的那一篇；仅在涉及跨层契约变更时再读 `docs/architecture/`。
> 2. **单测 / 单包静默验证**：日常验证优先跑单测文件（`pnpm exec vitest run <文件> --reporter=dot`）或单包静默构建（`pnpm --filter <包名> build:quiet`）；Java 侧优先 `pnpm build:je:quiet`。`pnpm check` 已包含 `build:quiet`、`biome check`、根 `tsc` 及全部门禁，**不要在 `pnpm check` 之外重复调用 `pnpm lint` 或裸 `pnpm -r build`**。
> 3. **禁止通读生成物与三方目录**：`dist/`、`node_modules/`、`build/`、`.cache/`、`dist-release/` 均为构建产物、缓存或第三方代码，禁止通读；行为以源码与配置文件为准，协议契约直接看 `@kuro-bridge/protocol` 公开导出类型。

## 项目概览

**KuroBridge Omni**：面向面板服 / 单 JAR 开箱即用场景的 KuroBridge Java 服务端全量线实现（MC 服务器 ↔ 社交平台群服互通插件）。核心业务与自研 WS 服务端 `kurobridge-ws` 位于 Node（TypeScript），Java 侧只提供薄壳桥接与子进程看护，对外同时支持内嵌 `napuketto`（`embedded`）与外接独立 `Adapter-Koishi` 或其他协议端（`external`）。

模块分层：

- **业务与引导层（TypeScript）**：
  - `bridge/core`（`@kuro-bridge/bridge-core`）：平台无关业务核心（绑定、管理员、转发、配置 schema）与 `KurobridgeServer` / `Relay`。
  - `bridge/embedded`（`@kuro-bridge/bridge-embedded`）：Node 引导层（`stdin/stdout` IPC、`ws` 服务端、`config.jsonc` 读写、内嵌 `napuketto` 进程托管与 QR 文件交接），打包为单文件打入 JAR。
- **Java 服务端薄壳（`minecraft/`）**：
  - `minecraft/core`（`:core`）：零服务端 API 的 IPC / 看护 / 运行时解压核心。
  - `minecraft/paper`（`:paper`）：Paper 及 Bukkit 系分支（Paper / Purpur / Leaves / Spigot）universal 单 JAR 主力实现（Java 8 字节码，经典 `plugin.yml`，1.12.2 ~ 26.3）。
  - `minecraft/fabric`（`:fabric`）：Fabric mod 薄壳实现（release 21）。
- **工具链（`tooling/`）**：收口 Java 构建入口、文档 / 版本 / 运行时门禁、按平台嵌入式打包、原生冒烟与分平台 JAR 发布收拢。

## 硬性约束

1. **许可证 MIT，全自研**：只借鉴设计思路，严禁复制 GPL-3.0 代码（如 HuHoBot / NapCat）；腾讯闭源件（`wrapper.node` / QQNT 二进制）仅在运行期由 `napuketto` 发现拷贝，严禁打入 JAR（打包期扫描断言）。
2. **业务核心在 TS 侧，平台薄壳零业务**：绑定、管理员、转发规则、配置校验均归 `bridge/core`；Java 薄壳只负责游戏事件采集、命令执行、广播、权限门与子进程看护。
3. **`bridge/core` 平台无关**：严禁使用任何 Node API（含 `ws`、`process`、`fs`、`pino`）以及裸 `setTimeout` / `Date.now`；传输层、logger、时钟均通过接口注入，保持 target `ES2020` 与 `erasableSyntaxOnly`，无全局单例（状态由 `CoreContext` 持有）。
4. **协议 SSOT 在姊妹仓 `Protocol`（ADR-031 / ADR-035）**：本仓无协议副本，只经 npm 依赖 `@kuro-bridge/protocol` 消费；任何文件禁止手写消息类型，必须 `import { ... } from "@kuro-bridge/protocol"`（禁止深路径越过 package exports）。协议演进唯一路径是 `Protocol` 仓同步更新并发布新包，本仓升依赖并按需同步 Java 镜像编解码（`IpcFrameCodec`）。
5. **`kurobridge` 永远是 WS 服务端角色**：只认 `kurobridge-ws` 协议并等待对端主动连入；`embedded` 与 `external` 只是打包与引导形态差异，不改变架构与业务核心；不采用 OneBot 11。
6. **IPC 通道边界**：Java 薄壳 ↔ Node 子进程走 `stdin/stdout` JSON-lines（日志只走 `stderr`），薄壳不监听对外端口。
7. **依赖方向（只允许向下）**：
   - `@kuro-bridge/protocol`（npm 包，零框架依赖）
   - `bridge/core` → `@kuro-bridge/protocol` + `zod`
   - `bridge/embedded` → `@kuro-bridge/bridge-core` + `@kuro-bridge/protocol` + `ws` + `@napuketto/cli`
   - `minecraft/`（`:core` / `:paper` / `:fabric`）→ 只做薄壳与内嵌 Node 看护，不直接承担协议状态机与业务。
8. **明确不做的事**：不在本仓开发平台适配器（属独立仓库 `Adapter-Koishi`）或通用消息渲染层；不自建嵌入式 QQ 协议核心（由 `@napuketto/cli` 承担）；不以 `getDataFolder()` 分叉配置目录（两侧统一以服务器根目录下的 `plugins/kurobridge/` 为准）。

## 代码风格

- **TS 格式化与 Lint（Biome 强制）**：4 空格缩进、LF 行尾、双引号、分号、尾逗号、行宽 100。
- **TS 类型与复杂度红线**：
  - 开启 `strict`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`、`verbatimModuleSyntax`、`erasableSyntaxOnly`、`noUnusedLocals/Parameters`。
  - 类型导入一律 `import type`；禁止裸 `any`（特例必须附注释说明原因）。
  - `noFloatingPromises` 为 error（异步调用必须 `await` 或显式 `.catch`）；`noExcessiveCognitiveComplexity(15)` 为 error。
  - 业务错误抛类型化错误，不静默吞掉；日志走注入的 `Logger` 接口。
- **Java**：
  - `minecraft/` 采用 `-Xlint:all -Werror` 与 Spotless（Palantir），`:core` / `:paper` main 源集使用 `--release 8`，`:fabric` 使用 release 21。
- **Fallow 静态卫生（`.fallowrc.jsonc`）**：新增/修改代码不得引入未用文件、未用导出、未用类型或未用依赖；`.fallowrc.jsonc` 中的豁免必须精确并写明具体根因，严禁无脑放宽阈值。

## 工作流与门禁

常用命令（仓库根目录执行）：

```bash
pnpm install                  # 安装依赖
pnpm check                    # 全量静态门禁（pre-commit 与 CI ts job 同款）：
                              #   build:quiet → biome → 根 tsc → check:docs
                              #   → check:versions → check:runtime → check:fallow
pnpm test                     # Vitest 单元测试（agent 静默输出，含金样本契约与行为回放）
pnpm fix                      # Biome 自动修复 + 根 tsc
pnpm build:je:quiet           # Java 薄壳静默构建与测试（= CI java job）
pnpm check:all                # 全仓本地合体门禁（pnpm check + pnpm test + build:je:quiet）
pnpm build:embed              # 嵌入式运行时打包（写共享 staging 目录 .cache/embedded-stage/）
pnpm build:jar                # 全链路打包：TS 构建 → embed → :paper:shadowJar → :fabric:remapJar
pnpm smoke:handshake          # 宿主平台原生冒烟（--version → ready → hello/query → 优雅关停）
pnpm release:pack             # 发布产物收拢与校验（dist-release/，单平台自动带 -<target> 后缀）
```

单点门禁脚本：`pnpm check:docs`（旧 npm scope 口径 + Markdown 相对链接死链）、`pnpm check:versions`（bridge 六点版本与协议两份版本对齐）、`pnpm check:runtime`（内嵌 Node 版本对齐 `tooling/runtime-manifest.json`）、`pnpm check:fallow`（死代码与依赖卫生）。

构建与 CI 机制：

- **构建顺序**：`pnpm -r build` 产出 TS 构建物 → `tooling/packaging/embed.ts` 将目标平台 Node 运行时、`bridge/embedded` 与 `@napuketto/cli` 写入 `.cache/embedded-stage/` → Paper / Fabric Gradle 通过 `processResources` 只读消费。
- **自动化流水线**：
  - `.github/workflows/ci.yml`：包含 `ts`、`java`、`embed`（三平台原生冒烟矩阵）三个 job。
  - `.github/workflows/release.yml`：tag `v*` 或手动触发，按 `linux-x64` / `linux-arm64` / `win-x64` 矩阵并行构建单平台 Lean JAR、跑原生冒烟并统一重算 `SHA256SUMS.txt`。
  - `.github/workflows/sync-protocol.yml`：定时 / 手动 / `protocol-published` 事件触发，自动同步 `@kuro-bridge/protocol` 最新版并跑通门禁后创建 PR。
  - `.github/dependabot.yml`：按周自动维护 npm、Gradle（`/minecraft`）与 GitHub Actions 依赖更新。
- **环境工具链**：Node 版本 SSOT 为 `tooling/runtime-manifest.json`（与 `.nvmrc`、`mise.toml`、`engines`、`@types/node`、工作流对齐）；Java 侧由 `mise.toml` 提供 JDK 25 并使用 `minecraft/gradlew` wrapper。
- **实现与文档规范**：修改配置、协议或架构时先同步模块文档；`docs/` 按主题分目录，只写现行机制，不写阶段史或任务书，决策结论记入 `docs/decisions.md`。

## 文档地图

| 改动 / 问题 | 先读 |
| --- | --- |
| 文档总索引与写作规则 | `docs/README.md` |
| 整体定位、形态边界、依赖方向与仓库结构 | `docs/architecture/overview.md` |
| 启动、IPC、WS 会话、热载、看护、关停与平台矩阵 | `docs/architecture/runtime.md` |
| 平台支持现状、已知缺口与优先级 | `docs/status.md` |
| 架构与协议决策台账（ADR） | `docs/decisions.md` |
| `bridge/core` 导出面与业务规则 | `docs/modules/bridge-core.md` |
| `bridge/embedded` 引导层、napuketto 托管与 QR 交接 | `docs/modules/bridge-embedded.md` |
| Java 服务端薄壳（`minecraft/`：`:core` / `:paper` / `:fabric`） | `docs/modules/je.md` |
| `config.jsonc` 配置字段、默认值与退出码契约 | `docs/reference/config.md` |
| `kurobridge-ws` 与 IPC 帧目录速查 | `docs/reference/protocol.md` |
| 本地环境、命令、代码规范与扩展方式 | `docs/guides/development.md` |
| 构建链、嵌入式打包、CI、发布与排障 | `docs/guides/build.md` |
| 工具链脚本与沙盒入口盘点 | `tooling/readme.md` |
