/**
 * 沙盒 Paper 单一入口（Node 24 原生 TS，跨平台，零外部依赖）：
 *   node tooling/paper/paper.ts <start|stop|cmd|qr> [参数...]
 *   或 Windows 快捷入口：tooling\paper\paper.cmd <start|stop|cmd|qr> [参数...]
 *
 * 子命令：
 *   start          安装最新 shadowJar，后台启动沙盒 Paper（由轻量 Node 守护进程代管 stdin/日志）
 *   stop           向 cmd.in 写入 stop 优雅停服，120s 超时强杀
 *   cmd <命令...>  向控制台转发命令并回显 console.log 增量输出
 *   qr             执行 kurobridge qr 并用系统默认看图器打开新鲜二维码
 */

import { spawn, spawnSync } from "node:child_process";
import {
    appendFileSync,
    closeSync,
    copyFileSync,
    createWriteStream,
    existsSync,
    mkdirSync,
    openSync,
    readdirSync,
    readFileSync,
    readSync,
    rmSync,
    statSync,
    writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const IS_WIN = process.platform === "win32";
const SCRIPT_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = resolve(import.meta.dirname, "..", "..");
const SERVER_DIR = join(REPO_ROOT, "sandbox", "server");
const PID_FILE = join(SERVER_DIR, "paper.pid");
const CMD_IN = join(SERVER_DIR, "cmd.in");
const CONSOLE_LOG = join(SERVER_DIR, "console.log");
const QR_PNG = join(SERVER_DIR, "plugins", "kurobridge", "qr.png");
const LINE_SPLIT_RE = /\r?\n/;
const EXCLUDED_JAR_RE = /-(sources|javadoc|plain)\.jar$/;
const HELP_FLAG_RE = /^(--?-?h(elp)?|help)$/;

const USAGE = `用法：node tooling/paper/paper.ts <start|stop|cmd|qr> [参数...]
  start          安装最新插件并后台启动沙盒 Paper
  stop           优雅停服（120s 超时强杀）
  cmd <命令...>  转发控制台命令并回显增量日志
  qr             一键扫码登录并打开二维码图片`;

function isProcessAlive(pid: number): boolean {
    if (!Number.isInteger(pid) || pid <= 0) return false;
    try {
        process.kill(pid, 0);
        return true;
    } catch (err: unknown) {
        return (err as NodeJS.ErrnoException).code === "EPERM";
    }
}

function readPid(): number | null {
    if (!existsSync(PID_FILE)) return null;
    const raw = readFileSync(PID_FILE, "utf8").trim();
    const pid = Number.parseInt(raw, 10);
    return Number.isInteger(pid) && pid > 0 ? pid : null;
}

function forceKillTree(pid: number): void {
    if (IS_WIN) {
        spawnSync("taskkill", ["/F", "/T", "/PID", String(pid)], { stdio: "ignore" });
        return;
    }
    try {
        process.kill(pid, "SIGKILL");
    } catch {
        // 进程已退出
    }
}

function resolveMiseJava(exe: string): string | null {
    const whereRes = spawnSync("mise", ["where", "java@25"], { encoding: "utf8", shell: IS_WIN });
    if (whereRes.status === 0 && whereRes.stdout) {
        const root = whereRes.stdout.trim().split(LINE_SPLIT_RE)[0]?.trim();
        if (root) {
            const cand = join(root, "bin", exe);
            if (existsSync(cand)) return cand;
        }
    }

    const base = IS_WIN
        ? join(
              process.env["LOCALAPPDATA"] ??
                  join(process.env["USERPROFILE"] ?? "", "AppData", "Local"),
              "mise",
              "installs",
              "java",
          )
        : join(process.env["HOME"] ?? "", ".local", "share", "mise", "installs", "java");
    if (!existsSync(base)) return null;

    const versions = readdirSync(base)
        .filter((name) => name.startsWith("25"))
        .sort((a, b) => b.localeCompare(a));
    for (const ver of versions) {
        const cand = join(base, ver, "bin", exe);
        if (existsSync(cand)) return cand;
    }
    return null;
}

function resolveJava25(): string {
    const exe = IS_WIN ? "java.exe" : "java";
    const miseJava = resolveMiseJava(exe);
    if (miseJava) return miseJava;

    if (process.env["JAVA_HOME"]) {
        const cand = join(process.env["JAVA_HOME"], "bin", exe);
        if (existsSync(cand)) return cand;
    }
    return "java";
}

function findLatestShadowJar(): string | null {
    const libsDir = join(REPO_ROOT, "platforms", "je", "paper", "build", "libs");
    if (!existsSync(libsDir)) return null;

    let bestPath: string | null = null;
    let bestMtime = -1;
    for (const name of readdirSync(libsDir)) {
        if (!name.startsWith("kurobridge-") || !name.endsWith(".jar")) continue;
        if (EXCLUDED_JAR_RE.test(name)) continue;
        const full = join(libsDir, name);
        const st = statSync(full);
        if (st.isFile() && st.mtimeMs > bestMtime) {
            bestMtime = st.mtimeMs;
            bestPath = full;
        }
    }
    return bestPath;
}

function readBytesRange(filePath: string, start: number, length: number): string {
    if (length <= 0) return "";
    const fd = openSync(filePath, "r");
    try {
        const buf = Buffer.alloc(length);
        const bytesRead = readSync(fd, buf, 0, length, start);
        return buf.subarray(0, bytesRead).toString("utf8");
    } finally {
        closeSync(fd);
    }
}

async function runServe(): Promise<void> {
    const javaBin = resolveJava25();
    const logStream = createWriteStream(CONSOLE_LOG, { flags: "w", encoding: "utf8" });
    const child = spawn(
        javaBin,
        [
            "-Xmx2G",
            "-Dfile.encoding=UTF-8",
            "-Dstdout.encoding=UTF-8",
            "-Dstderr.encoding=UTF-8",
            "-Dterminal.jline=false",
            "-Dterminal.ansi=false",
            "-jar",
            "paper.jar",
            "nogui",
        ],
        {
            cwd: SERVER_DIR,
            stdio: ["pipe", "pipe", "pipe"],
            windowsHide: true,
        },
    );

    if (child.pid !== undefined) {
        writeFileSync(PID_FILE, `${child.pid}\n`, "utf8");
    }

    child.stdout.pipe(logStream);
    child.stderr.pipe(logStream);

    let offset = existsSync(CMD_IN) ? statSync(CMD_IN).size : 0;
    const poller = setInterval(() => {
        if (!existsSync(CMD_IN)) return;
        const size = statSync(CMD_IN).size;
        if (size < offset) offset = 0;
        if (size > offset) {
            const chunk = readBytesRange(CMD_IN, offset, size - offset);
            offset = size;
            if (chunk.length > 0 && !child.stdin.destroyed) {
                child.stdin.write(chunk);
            }
        }
    }, 150);

    await new Promise<void>((resolveExit) => {
        child.once("exit", () => resolveExit());
        child.once("error", (err) => {
            logStream.write(`[sandbox] 启动 Java 失败：${err.message}\n`);
            resolveExit();
        });
    });

    clearInterval(poller);
    logStream.end();
    if (child.pid !== undefined && readPid() === child.pid) {
        rmSync(PID_FILE, { force: true });
    }
}

async function cmdStart(): Promise<void> {
    const paperJar = join(SERVER_DIR, "paper.jar");
    if (!existsSync(paperJar)) {
        console.error(`[sandbox] 缺少 ${paperJar}（先完成 Paper 下载）`);
        process.exit(1);
    }

    const existingPid = readPid();
    if (existingPid !== null && isProcessAlive(existingPid)) {
        console.log(`[sandbox] Paper 已在运行（pid=${existingPid}），如需重启请先执行 stop。`);
        return;
    }

    mkdirSync(join(SERVER_DIR, "plugins"), { recursive: true });
    const pluginJar = findLatestShadowJar();
    if (pluginJar) {
        copyFileSync(pluginJar, join(SERVER_DIR, "plugins", "kurobridge.jar"));
        console.log(`[sandbox] 已安装插件：${pluginJar}`);
    } else {
        console.error(
            "[sandbox] 警告：未找到 shadowJar（platforms/je/paper/build/libs/kurobridge-*.jar），本次启动不含 KuroBridge",
        );
    }

    const stubPeer =
        process.env["KUROBRIDGE_STUB_PEER"] ??
        join(REPO_ROOT, "bridge", "embedded", "stub", "peer.ts");
    const env: NodeJS.ProcessEnv = { ...process.env, KUROBRIDGE_STUB_PEER: stubPeer };

    // 清空旧输入与旧 pid，防止回放上轮 stop
    rmSync(PID_FILE, { force: true });
    writeFileSync(CMD_IN, "", "utf8");
    writeFileSync(CONSOLE_LOG, "", "utf8");

    const supervisor = spawn(process.execPath, [SCRIPT_PATH, "_serve"], {
        cwd: SERVER_DIR,
        env,
        detached: true,
        stdio: "ignore",
        windowsHide: true,
    });
    supervisor.unref();

    let pid: number | null = null;
    for (let i = 0; i < 40; i++) {
        await delay(150);
        pid = readPid();
        if (pid !== null) break;
    }

    console.log(`[sandbox] Paper 已后台启动（pid=${pid ?? "?"}），日志：${CONSOLE_LOG}`);
    console.log(`[sandbox] KUROBRIDGE_STUB_PEER=${stubPeer}`);
}

async function cmdStop(): Promise<void> {
    const pid = readPid();
    if (pid === null || !isProcessAlive(pid)) {
        rmSync(PID_FILE, { force: true });
        console.log("[sandbox] Paper 未在运行（无匹配 pid）");
        return;
    }

    appendFileSync(CMD_IN, "stop\n", "utf8");

    for (let i = 0; i < 120; i++) {
        if (!isProcessAlive(pid)) {
            rmSync(PID_FILE, { force: true });
            console.log(`[sandbox] Paper 已优雅退出（pid=${pid}）`);
            return;
        }
        await delay(1000);
    }

    console.error(`[sandbox] 120s 未退出，强杀 pid=${pid}`);
    forceKillTree(pid);
    rmSync(PID_FILE, { force: true });
    if (existsSync(CONSOLE_LOG)) {
        const lines = readFileSync(CONSOLE_LOG, "utf8").trimEnd().split(LINE_SPLIT_RE);
        for (const line of lines.slice(-5)) {
            console.error(line);
        }
    }
    process.exit(1);
}

async function cmdForward(args: string[]): Promise<void> {
    if (args.length === 0) {
        console.error("[paper] cmd 缺少命令参数，例如：paper cmd kurobridge qr");
        process.exit(1);
    }
    if (!existsSync(CMD_IN)) {
        throw new Error(`缺少 ${CMD_IN}（服务器未启动？先运行 tooling\\paper\\paper.cmd start）`);
    }
    if (!existsSync(CONSOLE_LOG)) {
        throw new Error(`缺少 ${CONSOLE_LOG}`);
    }

    const before = statSync(CONSOLE_LOG).size;
    appendFileSync(CMD_IN, `${args.join(" ")}\n`, "utf8");

    const deadline = Date.now() + 8_000;
    while (Date.now() < deadline) {
        await delay(250);
        if (statSync(CONSOLE_LOG).size > before) break;
    }

    const after = statSync(CONSOLE_LOG).size;
    if (after <= before) {
        console.log("（8 秒内 console.log 无新输出：服务器可能还在启动中，或命令无即时响应）");
        return;
    }

    process.stdout.write(readBytesRange(CONSOLE_LOG, before, after - before));
}

function openWithDefaultViewer(filePath: string): void {
    const abs = resolve(filePath);
    if (IS_WIN) {
        spawn("cmd", ["/c", "start", "", abs], { detached: true, stdio: "ignore" }).unref();
        return;
    }
    const opener = process.platform === "darwin" ? "open" : "xdg-open";
    spawn(opener, [abs], { detached: true, stdio: "ignore" }).unref();
}

async function cmdQr(): Promise<void> {
    await cmdForward(["kurobridge", "qr"]);

    if (!existsSync(QR_PNG)) {
        console.log("（qr.png 尚未生成：napuketto 还没到扫码阶段？以日志为准）");
        return;
    }

    const ageMinutes = (Date.now() - statSync(QR_PNG).mtimeMs) / 60_000;
    if (ageMinutes > 3) {
        console.log(
            `（qr.png 是 ${Math.floor(ageMinutes)} 分钟前的残留图，未打开：napuketto 还没生成新码，等 30~60 秒重跑本命令）`,
        );
        return;
    }

    openWithDefaultViewer(QR_PNG);
    console.log(
        "（已用系统默认看图器打开二维码图片；服务器约 2 分钟自动换码，提示过期就重跑本命令）",
    );
}

async function main(): Promise<void> {
    const [action, ...rest] = process.argv.slice(2);
    switch (action) {
        case "start":
            await cmdStart();
            return;
        case "stop":
            await cmdStop();
            return;
        case "cmd":
            await cmdForward(rest);
            return;
        case "qr":
            await cmdQr();
            return;
        case "_serve":
            await runServe();
            return;
        default: {
            const isHelp = !action || HELP_FLAG_RE.test(action);
            if (!isHelp) console.error(`[paper] 未知子命令：${action}`);
            console.log(USAGE);
            process.exit(isHelp ? 0 : 1);
        }
    }
}

main().catch((err: unknown) => {
    console.error(`[paper] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
});
