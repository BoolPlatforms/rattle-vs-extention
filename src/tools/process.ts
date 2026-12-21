import { spawn } from "node:child_process";
import { accessSync, constants, statSync, realpathSync } from "node:fs";
import { isAbsolute, delimiter, join, relative, sep } from "node:path";
export type Tool = "bazel" | "rattle" | "antt" | "formatter";
export function inside(root: string, file: string) {
    const r = relative(root, file);
    return r !== ".." && !r.startsWith(".." + sep) && !isAbsolute(r);
}
export function findTool(
    tool: Tool,
    setting: string,
    roots: string[],
    envPath = process.env.PATH ?? "",
) {
    const names = {
        bazel: ["bazel", "bazelisk"],
        formatter: ["rattle_format"],
        antt: ["antt"],
        rattle: ["rattle"],
    }[tool];
    const candidates = setting
        ? [setting]
        : envPath
              .split(delimiter)
              .filter((d) => isAbsolute(d))
              .flatMap((d) => names.map((n) => join(d, n)));
    for (const candidate of candidates) {
        if (!isAbsolute(candidate)) continue;
        try {
            const resolved = realpathSync(candidate);
            if (
                !setting &&
                roots.some(
                    (root) => inside(realpathSync(root), resolved) || inside(root, candidate),
                )
            )
                continue;
            if (!statSync(resolved).isFile()) continue;
            accessSync(resolved, constants.X_OK);
            return candidate;
        } catch {
            continue;
        }
    }
}
export function platformAllowed(
    platform: NodeJS.Platform = process.platform,
    arch: string = process.arch,
) {
    return platform === "linux" && arch === "x64";
}
export function validLabel(label: string) {
    return (
        /^\/\/(?:[A-Za-z0-9_+-][\w.+-]*(?:\/[A-Za-z0-9_+-][\w.+-]*)*)?:[A-Za-z0-9_+-][\w.+-]*$/.test(
            label,
        ) &&
        !label.includes("..") &&
        !label.endsWith(":all")
    );
}
export type Outcome = {
    code: number | null;
    out: string;
    err: string;
    stopped?: string;
};
export type Invocation = { exe: string; args: string[]; cwd: string };
export function execute(
    cmd: Invocation,
    timeout: number,
    signal: AbortSignal,
    onData: (text: string, err: boolean) => void = () => {},
    input?: (send: (s: string) => void) => void,
): Promise<Outcome> {
    if (!isAbsolute(cmd.exe) || !isAbsolute(cmd.cwd) || !Number.isFinite(timeout) || timeout <= 0)
        throw Error("Invalid tool configuration");
    return new Promise((resolve, reject) => {
        if (signal.aborted) {
            resolve({ code: null, out: "", err: "", stopped: "Cancelled" });
            return;
        }
        const child = spawn(cmd.exe, cmd.args, {
            cwd: cmd.cwd,
            detached: true,
            shell: false,
            stdio: ["pipe", "pipe", "pipe"],
        });
        let stopped: string | undefined,
            force: NodeJS.Timeout | undefined,
            out = "",
            err = "",
            length = 0,
            closed = false;
        const kill = (sig: NodeJS.Signals) => {
            if (child.pid)
                try {
                    process.kill(-child.pid, sig);
                } catch {
                    child.kill(sig);
                }
        };
        const stop = (reason: string) => {
            if (stopped || closed) return;
            stopped = reason;
            kill("SIGTERM");
            force = setTimeout(() => {
                kill("SIGKILL");
                // An escaped helper may retain the pipes. Do not let it hold this request open.
                child.stdout.destroy();
                child.stderr.destroy();
                child.stdin.destroy();
            }, 1200);
        };
        const cancel = () => stop("Cancelled");
        const deadline = setTimeout(() => stop("Timed out"), timeout);
        signal.addEventListener("abort", cancel, { once: true });
        child.stdin.on("error", () => {});
        if (input)
            input((s) => {
                if (!closed && child.stdin.writable) child.stdin.write(s);
            });
        else child.stdin.end();
        for (const stream of [child.stdout, child.stderr]) {
            stream.setEncoding("utf8");
            stream.on("data", (s: string) => {
                if (stopped) return;
                length += Buffer.byteLength(s);
                if (length > 24 * 1024 * 1024) {
                    stop("Output exceeded 24 MiB");
                    return;
                }
                if (stream === child.stdout) out += s;
                else err += s;
                onData(s, stream === child.stderr);
            });
        }
        const cleanup = () => {
            closed = true;
            clearTimeout(deadline);
            if (force) {
                clearTimeout(force);
                kill("SIGKILL");
            }
            signal.removeEventListener("abort", cancel);
        };
        child.once("error", (e) => {
            cleanup();
            reject(e);
        });
        child.once("close", (code, sig) => {
            cleanup();
            resolve({
                code,
                out,
                err,
                stopped: stopped ?? (sig ? "Signal " + sig : undefined),
            });
        });
    });
}
