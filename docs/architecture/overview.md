# 架构总览

## 1. 定位

KuroBridge 是 Minecraft 服务器的群服互通插件：游戏事件（聊天 / 进服 / 退服 / 死亡 / 状态）发往社交平台群，群消息与群指令回到游戏。

三条硬边界决定了整体形状：

- **kurobridge 永远是 WebSocket 服务端**：协议端主动连入，kurobridge 不反向连接。
- **业务核心在 Node**：绑定、管理员、转发、配置热载都在 TypeScript 的 `bridge/core`；平台薄壳只做事件/命令/权限/进程管理。
- **只认一套自研协议 `kurobridge-ws`**：对端可以是内嵌 napuketto、独立 napuketto、koishi-plugin-kurobridge 或任何其它实现。

## 2. 运行拓扑

```mermaid
flowchart LR
    subgraph HOST["MC 服务端进程"]
        SHELL["Java 平台薄壳<br/>Paper（及 Bukkit 系）/ Fabric"]
        NODE["Node 进程<br/>bridge/core + 引导层"]
        SHELL <-->|"stdin/stdout JSON-lines"| NODE
    end

    NODE <-->|"kurobridge-ws<br/>WS 服务端（子协议 kurobridge-ws.v1）"| PEER["协议端<br/>内嵌 napuketto / Adapter-Koishi / 其它"]
```

| 宿主 | 薄壳语言 | 薄壳 ↔ Node | 产物（按宿主平台分包） |
| --- | --- | --- | --- |
| Paper（及 Bukkit 系） | Java 8 字节码（工具链 25） | stdin/stdout JSON-lines | `kurobridge-<version>-<target>.jar`（shadowJar） |
| Fabric | Java 21 字节码（工具链 25） | stdin/stdout JSON-lines | `kurobridge-fabric-<version>-<target>.jar`（loom remapJar） |

## 3. 两种对端形态

没有顶层 `mode` 开关。差异只在配置与协议端是否随包，**业务核心完全相同**。

|  | embedded | external |
| --- | --- | --- |
| 协议端 | JAR 内含 napuketto CLI，由 Node 拉起为子进程 | 外部进程（Adapter-Koishi 等）主动连入 |
| 开启方式 | `embedded.napuketto.enabled: true` + 固定 `ws.port` | 不写 `embedded` 段 |
| 端口 | **必须固定**（内嵌连接 url 静态注入） | 可固定；缺省 `listen(0)` 动态端口 |
| 平台 | 支持 Windows 与 Linux；非支持平台记 error 后继续做纯 WS 服务端 | 全平台 |
| 开箱即用 | 是（控制台扫码登录） | 需另部署协议端 |

Paper 与 Fabric 均同时支持 `embedded` 与 `external` 两种形态。

## 4. 模块与依赖方向

```
@kuro-bridge/protocol（npm ^1.0.0，姊妹仓 Protocol 发布）
    zod schema + 帧工厂 + 版本常量 + 金样本；零框架依赖
        ▲
        │
bridge/core（@kuro-bridge/bridge-core）
    业务核心 + WS 服务端；零 Node API、零框架、target ES2020
        ▲
        │
bridge/embedded（@kuro-bridge/bridge-embedded）
    Node 引导层：ws / stdin-stdout / fs / napuketto 进程
        │
        └── esbuild 单文件 → minecraft/{paper,fabric} 的 embedded 资源

minecraft/（Gradle 多模块）
    :core    IPC 编解码 + 进程/看护 + JAR 运行时解压（零 Bukkit API）
    :paper   Paper 及 Bukkit 系通用适配
    :fabric  Fabric mod 适配
```

**依赖红线**：

- `bridge/core` 禁止任何 Node API（`ws`、`process`、`fs`、`pino` 等），传输层与 logger 全部依赖注入。
- 平台薄壳不引协议逻辑；消息类型只从 `@kuro-bridge/protocol` 导入，禁止手写帧类型。
- Adapter-Koishi 是独立仓库，不在本仓开发；平台渲染（富文本 / 颜色码 / 长度收敛）只属于那里。

## 5. 业务归属

| 数据 / 逻辑 | 归属 | 说明 |
| --- | --- | --- |
| 绑定频道、管理员映射、转发规则、配置解析与热载 | `bridge/core` | 业务唯一权威 |
| WS 握手 / 鉴权 / 心跳 / 请求-响应 / 查询 | `bridge/core` | `KurobridgeServer` + `Relay` |
| 游戏事件采集、命令执行、广播、进程拉起与看护 | 平台薄壳 | 零业务，只做 API 桥接 |
| 协议端（QQ / Telegram / Discord 连接与平台渲染） | 独立协议端仓库 | napuketto / Adapter-Koishi |
| 协议 schema / 版本 / 金样本 | Protocol 仓 | 本仓经 npm 消费，无副本 |

## 6. 仓库结构

```
Omni/
├── bridge/
│   ├── core/            # @kuro-bridge/bridge-core（平台无关）
│   └── embedded/        # @kuro-bridge/bridge-embedded（Node 引导层）
├── minecraft/           # Gradle 多模块：core / paper / fabric
├── tooling/
│   ├── build/           # platforms.ts：Java 侧构建入口
│   ├── gates/           # docs scope / docs links / versions / runtime-versions
│   ├── lib/             # 构建脚本共用助手
│   ├── packaging/       # embed.ts + build-jar.ts + release.ts
│   ├── smoke/           # node-handshake.ts 原生冒烟
│   └── paper/           # 沙盒入口 paper.cmd 与假人
├── docs/                # 本目录
├── sandbox/             # 运行产物（gitignore）
└── readme.md / AGENTS.md / package.json / pnpm-workspace.yaml / biome.jsonc / tsconfig.json
```

## 7. 技术栈

| 模块 | 语言 / 运行时 | 关键依赖 | 构建 | 测试 |
| --- | --- | --- | --- | --- |
| `bridge/core` | TS → ESM，target ES2020 | zod、`@kuro-bridge/protocol` | tsdown | vitest |
| `bridge/embedded` | TS → ESM 单文件 | `ws`、`@napuketto/cli`（精确 pin） | esbuild | vitest |
| `minecraft/` | Java 8 字节码（工具链 25；`:core`/`:paper` release 8，`:fabric` release 21，ADR-038） | Paper API / Fabric Loader+API（均 compileOnly 类）、Jackson | Gradle：shadowJar / loom remapJar | JUnit 5 |

工程基准：Node（SSOT = `tooling/runtime-manifest.json`，正式发布按 `linux-x64` / `linux-arm64` / `win-x64` 分平台打包 Lean JAR，ADR-044/045/047/048）、pnpm、TypeScript、Java 25（universal 模块 release 8，ADR-038）、Gradle wrapper。

## 8. 红线

1. 平台薄壳不写业务（绑定 / 权限 / 转发）。
2. `bridge/core` 不出现任何 Node API 或框架 API。
3. 消息类型不手写，只 import `@kuro-bridge/protocol`。
4. 不引入 OneBot 11；不复制 HuHoBot / NapCat / Napuketto 代码；全仓 MIT。
5. 腾讯闭源件（`wrapper.node`、QQ 安装包、QQNT 二进制）不进 JAR，构建期扫描断言。
6. Java 薄壳 ↔ Node 只用 stdin/stdout JSON-lines；薄壳不监听对外端口。
