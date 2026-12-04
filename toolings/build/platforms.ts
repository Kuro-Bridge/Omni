/**
 * toolings/build/platforms.ts —— 平台侧构建统一入口（跨壳）
 *
 * 背景：三侧构建此前只有 TS 侧有根级入口（pnpm -r build / pnpm check）；Java 侧要手动
 * cd platforms/je 跑 gradlew，C++ 侧（endstone）更是只有 CI 里三条裸命令。本脚本把平台
 * 两侧收敛为根级一条命令，与 CI 各 job 逐条等价（ci.yml）：
 *
 *   je       → gradlew build（= java job：编译 + spotlessCheck + 全部测试）
 *   endstone → cmake --preset core && cmake --build --preset core && ctest --preset core
 *              （= endstone job：portable 层配置 + 构建 + ctest 五目标；dll 轨道
 *              windows-clang-cl 仍是手动 SOP，见 platforms/be/endstone/readme.md）
 *   all      → je + endstone（TS 侧不在此重复：pnpm -r build / pnpm check 已覆盖）
 *
 * 约束：零新依赖；gradle 侧复用 toolings/lib/proc.ts（wrapper 选择与 UTF-8 注入与
 * build-jar.ts 同源）。ctest 集成目标缺 node.exe 时自跳过（endstone readme 语义）。
 *
 * 用法：pnpm build:je | pnpm build:endstone | pnpm build:all（仓库根）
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
    const jeDir = join(ROOT, "platforms", "je");
    run("build:je", resolveGradlew(jeDir), quiet ? ["build", "-q"] : ["build"], {
        cwd: jeDir,
        env: gradleUtf8Env(),
        shell: IS_WIN32,
    });
}

function buildEndstone(quiet: boolean): void {
    if (!IS_WIN32) {
        console.error(
            "[build:endstone] 当前 Endstone portable 层含 Win32 进程管理实现，仅支持在 Windows 上构建（POSIX 移植未立项）。",
        );
        process.exit(1);
    }
    requireCommand("cmake", "build:endstone", "请安装 CMake ≥ 3.29 与 Ninja / MSVC 工具链");
    requireCommand(
        "ninja",
        "build:endstone",
        "CMake core preset 要求 Ninja 构建器，请确保 ninja 在 PATH 中",
    );
    const beDir = join(ROOT, "platforms", "be", "endstone");
    // cmake/ctest 都是真实可执行文件（非 .bat），无需 shell 中介
    run("build:endstone configure", "cmake", ["--preset", "core"], { cwd: beDir });
    run("build:endstone build", "cmake", ["--build", "--preset", "core"], { cwd: beDir });
    run(
        "build:endstone ctest",
        "ctest",
        quiet ? ["--preset", "core", "--quiet"] : ["--preset", "core"],
        { cwd: beDir },
    );
}

const args = process.argv.slice(2);
const quiet = args.includes("--quiet");
const target = args.find((arg) => !arg.startsWith("-"));
if (target === "je") {
    buildJe(quiet);
} else if (target === "endstone") {
    buildEndstone(quiet);
} else if (target === "all") {
    buildJe(quiet);
    buildEndstone(quiet);
} else {
    console.error("用法：node toolings/build/platforms.ts <je|endstone|all> [--quiet]");
    process.exit(1);
}
console.log(`[build:platforms] 完成（${target}）`);
