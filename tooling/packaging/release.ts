#!/usr/bin/env node
/**
 * tooling/packaging/release.ts —— 发布产物收拢（Paper 及 Bukkit 系 + Fabric）
 *
 * 前置（本脚本不替你构建）：
 *   KUROBRIDGE_EMBED_TARGETS=<target> pnpm build:jar  → 单平台 Lean JAR（正式按平台分发）
 *   或 pnpm build:jar                                 → 多平台合体 JAR（本地调试）
 *
 * 输出（dist-release/，已 gitignore）：
 *   单平台（manifest.runtimes 仅 1 项，如 linux-x64 / linux-arm64 / win-x64）：
 *     kurobridge-<ver>-<target>.jar            Paper 及 Bukkit 系通用单 JAR
 *     kurobridge-fabric-<ver>-<target>.jar     Fabric mod JAR
 *   多平台（manifest.runtimes > 1 项）：
 *     kurobridge-<ver>.jar
 *     kurobridge-fabric-<ver>.jar
 *   SHA256SUMS.txt
 *
 * 校验（任一失败即 exit 1）：
 *   1) 产物齐全且非空；2) embedded/manifest.json 的 sha256 逐文件比对；
 *   3) JAR 体积下限与必需条目存在；4) JAR 条目名不含三类腾讯闭源件。
 */

import { createHash } from "node:crypto";
import {
    copyFileSync,
    existsSync,
    mkdirSync,
    readFileSync,
    rmSync,
    statSync,
    writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { defaultEmbedStageDir } from "../lib/runtime.ts";

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const OUT_DIR = join(ROOT, "dist-release");
const EMBEDDED_DIR = defaultEmbedStageDir(ROOT);
const MIN_JAR_BYTES = 30 * 1024 * 1024;

/** 腾讯闭源件：wrapper.node、QQNT 运行时库、QQ 安装包（ADR-029 红线） */
const FORBIDDEN_ENTRY_PATTERNS: readonly RegExp[] = [
    /(^|\/)wrapper\.node$/i,
    /(^|\/)QQNT[^/]*\.(dll|exe|so|dylib)$/i,
    /(^|\/)QQ[^/]*\.(exe|apk|dmg|msi)$/i,
];

/** 平台无关的 embedded 条目（每份 JAR 都该有） */
const SHARED_EMBEDDED_ENTRIES: readonly string[] = [
    "embedded/manifest.json",
    "embedded/index.mjs",
    "embedded/NODE_LICENSE",
    "embedded/NAPUKETTO_LICENSES",
    "embedded/napuketto.zip",
];

const PAPER_ENTRIES: readonly string[] = ["plugin.yml"];
const FABRIC_ENTRIES: readonly string[] = ["fabric.mod.json"];

/** embedded/manifest.json 的形状（tooling/packaging/embed.ts 产出的 v2） */
interface EmbeddedManifest {
    readonly schemaVersion: number;
    readonly nodeVersion: string;
    readonly shared: Readonly<Record<string, string>>;
    readonly runtimes: Readonly<Record<string, { readonly file: string; readonly sha256: string }>>;
    readonly napukettoZip?: { readonly sha256: string };
}

function fail(message: string): never {
    console.error(`[release] 失败：${message}`);
    process.exit(1);
}

/** 平台二进制条目由 manifest 的 runtimes 派生（单平台 Lean 构建自动收敛） */
function runtimeEntries(manifest: EmbeddedManifest): string[] {
    return Object.values(manifest.runtimes).map((runtime) => `embedded/${runtime.file}`);
}

/**
 * 推导发布文件名后缀：
 * - 单平台（如 linux-x64）→ "-linux-x64"（按平台分发）
 * - 多平台（本地合体包）→ ""
 */
function resolveTargetSuffix(manifest: EmbeddedManifest): string {
    const targets = Object.keys(manifest.runtimes);
    if (targets.length === 0) {
        fail("embedded 清单 runtimes 为空：先跑 pnpm build:embed 或 pnpm build:jar");
    }
    return targets.length === 1 ? `-${targets[0]}` : "";
}

function readJson<T>(path: string): T {
    return JSON.parse(readFileSync(path, "utf8")) as T;
}

function sha256(path: string): string {
    return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function mustExist(path: string, label: string): void {
    if (!existsSync(path)) {
        fail(`${label} 缺失：${path}（先完成对应构建）`);
    }
    if (statSync(path).size === 0) {
        fail(`${label} 为空文件：${path}`);
    }
}

/** 从 EOCD 反向定位中央目录（不支持 ZIP64；发布产物远小于 4 GB） */
function findEocd(buffer: Buffer): number {
    const earliest = Math.max(0, buffer.length - 65557);
    for (let offset = buffer.length - 22; offset >= earliest; offset -= 1) {
        if (buffer.readUInt32LE(offset) === 0x06054b50) {
            return offset;
        }
    }
    return fail("不是合法 zip：未找到 EOCD 记录");
}

/** 只读中央目录里的条目名，不做解压 */
function readZipEntries(path: string): string[] {
    const buffer = readFileSync(path);
    const eocd = findEocd(buffer);
    const count = buffer.readUInt16LE(eocd + 10);
    let cursor = buffer.readUInt32LE(eocd + 16);
    const names: string[] = [];
    for (let index = 0; index < count; index += 1) {
        if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) {
            fail(`zip 中央目录损坏：${path}`);
        }
        const nameLength = buffer.readUInt16LE(cursor + 28);
        const extraLength = buffer.readUInt16LE(cursor + 30);
        const commentLength = buffer.readUInt16LE(cursor + 32);
        const nameEnd = cursor + 46 + nameLength;
        if (nameEnd > buffer.length) {
            fail(`zip 条目名越界：${path}`);
        }
        names.push(buffer.subarray(cursor + 46, nameEnd).toString("utf8"));
        cursor = nameEnd + extraLength + commentLength;
    }
    return names;
}

/** embedded 清单自校验：shared + runtimes 的 sha256 与磁盘一致，napuketto 指针也一致 */
function verifyEmbeddedManifest(): EmbeddedManifest {
    const manifestPath = join(EMBEDDED_DIR, "manifest.json");
    mustExist(manifestPath, "embedded 清单");
    const manifest = readJson<EmbeddedManifest>(manifestPath);
    if (manifest.schemaVersion !== 2) {
        fail(
            `embedded 清单 schemaVersion 非 2（实际 ${String(manifest.schemaVersion)}）：先重跑 embed`,
        );
    }
    const entries: Array<readonly [string, string]> = [
        ...Object.entries(manifest.shared),
        ...Object.values(manifest.runtimes).map(
            (runtime) => [runtime.file, runtime.sha256] as const,
        ),
    ];
    for (const [name, expected] of entries) {
        const file = join(EMBEDDED_DIR, name);
        mustExist(file, `embedded/${name}`);
        const actual = sha256(file);
        if (actual !== expected) {
            fail(`embedded/${name} sha256 不符：清单 ${expected}，实际 ${actual}`);
        }
    }
    const napuketto = manifest.napukettoZip;
    if (napuketto !== undefined) {
        const actual = sha256(join(EMBEDDED_DIR, "napuketto.zip"));
        if (actual !== napuketto.sha256) {
            fail(`napuketto.zip sha256 不符：清单 ${napuketto.sha256}，实际 ${actual}`);
        }
    }
    console.log(
        `[release] embedded 清单通过：${Object.keys(manifest.shared).length} 个共享文件 + ` +
            `${Object.keys(manifest.runtimes).length} 个平台二进制（${Object.keys(manifest.runtimes).join(", ")}）`,
    );
    return manifest;
}

/** JAR 结构、体积与闭源件红线 */
function assertJar(path: string, required: readonly string[], label: string): void {
    mustExist(path, label);
    const size = statSync(path).size;
    if (size < MIN_JAR_BYTES) {
        fail(`${label} 体积异常（${size} B < ${MIN_JAR_BYTES} B），疑似未嵌入运行时`);
    }
    const entries = readZipEntries(path);
    for (const entry of entries) {
        for (const pattern of FORBIDDEN_ENTRY_PATTERNS) {
            if (pattern.test(entry)) {
                fail(`${label} 命中腾讯闭源件红线：${entry}`);
            }
        }
    }
    for (const entry of required) {
        if (!entries.includes(entry)) {
            fail(`${label} 缺少条目：${entry}`);
        }
    }
    console.log(
        `[release] ${label} 通过：${entries.length} 条目 / ${(size / 1024 / 1024).toFixed(1)} MB`,
    );
}

/** Paper shadowJar + Fabric remapJar 拷入 dist-release 并逐条校验。 */
function packJars(version: string, manifest: EmbeddedManifest): string[] {
    const paperSource = join(ROOT, `minecraft/paper/build/libs/kurobridge-${version}.jar`);
    const fabricSource = join(ROOT, `minecraft/fabric/build/libs/kurobridge-fabric-${version}.jar`);
    mustExist(paperSource, `Paper JAR（版本 ${version}）`);
    mustExist(fabricSource, `Fabric JAR（版本 ${version}）`);

    const suffix = resolveTargetSuffix(manifest);
    const paperOut = join(OUT_DIR, `kurobridge-${version}${suffix}.jar`);
    const fabricOut = join(OUT_DIR, `kurobridge-fabric-${version}${suffix}.jar`);
    copyFileSync(paperSource, paperOut);
    copyFileSync(fabricSource, fabricOut);

    const embeddedEntries = [...SHARED_EMBEDDED_ENTRIES, ...runtimeEntries(manifest)];
    assertJar(paperOut, [...PAPER_ENTRIES, ...embeddedEntries], `Paper JAR${suffix}`);
    assertJar(fabricOut, [...FABRIC_ENTRIES, ...embeddedEntries], `Fabric JAR${suffix}`);
    return [paperOut, fabricOut];
}

function main(): void {
    const { version } = readJson<{ version: string }>(join(ROOT, "package.json"));
    rmSync(OUT_DIR, { recursive: true, force: true });
    mkdirSync(OUT_DIR, { recursive: true });

    const manifest = verifyEmbeddedManifest();
    const targets = Object.keys(manifest.runtimes).join(", ");
    console.log(`[release] 打包 JAR（版本 ${version}，目标：${targets}）`);

    const files = packJars(version, manifest);
    const lines = files
        .sort((left, right) => basename(left).localeCompare(basename(right)))
        .map((file) => `${sha256(file)}  ${basename(file)}`);
    writeFileSync(join(OUT_DIR, "SHA256SUMS.txt"), `${lines.join("\n")}\n`);

    console.log(`[release] 完成：${files.length} 个产物 + SHA256SUMS.txt → ${OUT_DIR}`);
    for (const line of lines) {
        console.log(`  ${line}`);
    }
}

main();
