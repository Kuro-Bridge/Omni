/**
 * tooling/build/platforms.ts —— Java 服务端构建统一入口（跨壳）
 *
 * 与 CI java job 逐条等价（ci.yml）：
 *   je / all → minecraft/ gradlew build（编译 + spotlessCheck + 全部 JUnit 测试）
 *
 * 约束：零新依赖；复用 tooling/lib/proc.ts（wrapper 选择与 UTF-8 注入与 build-jar.ts 同源）。
 *
 * 用法：pnpm build:je | pnpm build:je:quiet（仓库根）
 */

import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gradleUtf8Env, IS_WIN32, resolveGradlew, run } from "../lib/proc.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function requireCommand(command: string, label: string, hint: string): void {
    const result = spawnSync(command, ["--version"], { stdio: "ignore" });
    if (result.error !== undefined) {
        console.error(`[${label}] 未找到命令 \`${command}\`：${hint}`);
        process.exit(1);
    }
}

function buildJe(quiet: boolean): void {
    requireCommand(
        "java",
        "build:je",
        "请先安装 JDK 25（推荐在仓库根执行 `mise install` 后用 `mise x -- pnpm build:je`）",
    );
    const mcDir = join(ROOT, "minecraft");
    run("build:je", resolveGradlew(mcDir), quiet ? ["build", "-q"] : ["build"], {
        cwd: mcDir,
        env: gradleUtf8Env(),
        shell: IS_WIN32,
    });
}

const args = process.argv.slice(2);
const quiet = args.includes("--quiet");
const target = args.find((arg) => !arg.startsWith("-")) ?? "je";
if (target === "je" || target === "all") {
    buildJe(quiet);
} else {
    console.error("用法：node tooling/build/platforms.ts [je|all] [--quiet]");
    process.exit(1);
}
console.log(`[build:platforms] 完成（${target}）`);
