import * as v from "vscode";
import * as path from "node:path";
import * as fs from "node:fs";
import * as os from "node:os";
import { approve, config, detect, guard, requireTool, roots, hostDescription } from "./config";
import { execute, inside, platformAllowed, Tool, validLabel } from "./tools/process";
import { argumentsFor, createProject, nearest } from "./tools/project";
import { anttResult, bazelResult, unknown } from "./tools/evidence";
import { Views } from "./ui/views";
import { terminal } from "./ui/terminal";
export async function wizard() {
    if (!v.workspace.isTrusted) throw Error("Create projects from a trusted window.");
    const kind = await v.window.showQuickPick(["AnTT · standalone", "Rattle · Bazel binary"], {
        title: "Choose a starter",
    });
    if (!kind) return;
    const pick = async (title: string) =>
        (
            await v.window.showOpenDialog({
                title,
                canSelectFolders: true,
                canSelectFiles: false,
                canSelectMany: false,
            })
        )?.[0]?.fsPath;
    let upstream;
    if (kind.startsWith("Rattle")) {
        upstream = await pick("Choose the upstream rattle/ folder containing bazel/rules.bzl");
        if (!upstream) return;
        if (/\s/.test(upstream) || !fs.existsSync(path.join(upstream, "bazel/rules.bzl")))
            throw Error(
                "Choose an upstream rattle/ directory without whitespace for the Bazel import.",
            );
    }
    const parent = await pick("Choose the parent directory");
    if (!parent) return;
    const name = await v.window.showInputBox({
        title: "Project name",
        value: "demo",
        validateInput: (x) =>
            /^[a-z][a-z0-9_]{0,50}$/.test(x)
                ? null
                : "Use lowercase letters, digits or underscores, starting with a letter.",
    });
    if (!name) return;
    const dir = createProject(parent, name, upstream);
    await v.commands.executeCommand("vscode.openFolder", v.Uri.file(dir), true);
}
export class Commands {
    private running?: AbortController;
    private raw = "";
    constructor(
        private views: Views,
        private log: v.OutputChannel,
    ) {}
    cancel() {
        this.running?.abort();
    }
    async inspect() {
        if (!this.raw) {
            this.log.show();
            return;
        }
        await v.window.showTextDocument(
            await v.workspace.openTextDocument({
                language: "plaintext",
                content: this.raw,
            }),
            { preview: true },
        );
    }
    async diagnose() {
        this.log.show();
        this.log.appendLine(
            "Host " +
                hostDescription() +
                " · trusted = " +
                v.workspace.isTrusted +
                " · supported tool host = " +
                platformAllowed(),
        );
        for (const name of ["bazel", "antt", "rattle", "formatter"] as Tool[]) {
            const exe = detect(name);
            if (!exe) {
                this.log.appendLine(name + ": not found. Configure rattle." + name + "Path.");
                continue;
            }
            this.log.appendLine(name + ": " + exe);
            if (name === "bazel") {
                try {
                    const result = await execute(
                        { exe, args: ["--version"], cwd: roots()[0] ?? os.tmpdir() },
                        5,
                        new AbortController().signal,
                    );
                    this.log.appendLine(result.code === 0
                        ? "  " + (result.out || result.err).trim()
                        : "  version probe unavailable (exit " + result.code + ")");
                } catch (error) {
                    this.log.appendLine("  version probe failed: " + String(error));
                }
            } else this.log.appendLine("  present; version probe not documented for this executable");
        }
        for (const root of roots())
            for (const rel of [
                "build/rattle",
                "rattle/build/rattle",
                "target/release/antt",
                "antt/target/release/antt",
            ]) {
                const p = path.join(root, rel);
                if (fs.existsSync(p))
                    this.log.appendLine("Workspace candidate (not selected automatically): " + p);
            }
        this.log.appendLine(
            "Discovery checks paths only. Bazel chooses its compiler through its own module configuration.",
        );
    }
    async launch(action: string) {
        guard();
        if (this.running) throw Error("A tool is already running. Cancel it first.");
        const abort = (this.running = new AbortController());
        let temp: string | undefined,
            started = false;
        try {
            const doc = v.window.activeTextEditor?.document;
            const active = doc?.uri.scheme === "file" ? doc : undefined;
            const wf =
                (active && v.workspace.getWorkspaceFolder(active.uri)) ??
                (v.workspace.workspaceFolders?.length === 1
                    ? v.workspace.workspaceFolders[0]
                    : await v.window.showWorkspaceFolderPick());
            if (!wf || wf.uri.scheme !== "file")
                throw Error("Open the project folder on the workspace host.");
            const root = wf.uri.fsPath;
            const file = active && inside(root, active.fileName) ? active.fileName : undefined;
            const folder = file ? path.dirname(file) : root;
            const project = nearest(folder, root, ["antt-project.json"]);
            const bazel = nearest(folder, root, ["MODULE.bazel", "WORKSPACE", "WORKSPACE.bazel"]);
            const format = action === "format",
                isFile = ["verifyFile", "goals", "format"].includes(action);
            if (
                isFile &&
                (!file ||
                    !/\.(rt|antt)$/.test(file) ||
                    !inside(fs.realpathSync(root), fs.realpathSync(file)))
            )
                throw Error("Open a saved .rt or .antt source inside the workspace.");
            if (
                v.workspace.textDocuments.some(
                    (d) => d.isDirty && d.uri.scheme === "file" && inside(root, d.fileName),
                )
            )
                throw Error("Save edited files before checking or formatting.");
            const antt = Boolean(
                project &&
                (file?.endsWith(".antt") ||
                    (action === "verifyProject" && !bazel && !file?.endsWith(".rt"))) &&
                ["verifyFile", "verifyProject", "goals"].includes(action),
            );
            const verify = action === "verifyFile" || action === "verifyProject";
            const cwd = antt
                ? project!
                : format && file?.endsWith(".antt")
                  ? (project ?? folder)
                  : (bazel ?? root);
            let exe: string,
                args: string[],
                subject = file ?? root;
            const temporary = () =>
                (temp ??= fs.mkdtempSync(path.join(os.tmpdir(), "rattle-vscode-")));
            const version = active?.version;
            if (action === "compilerHelp") {
                exe = requireTool("rattle");
                args = ["build", "--help"];
            } else if (format) {
                if (subject.endsWith(".antt")) {
                    exe = requireTool("antt");
                    args = argumentsFor("fmt", subject);
                } else {
                    const tool = detect("formatter");
                    if (!tool && config().get<string>("formatterPath"))
                        throw Error("Invalid formatter path");
                    if (!tool && !fs.existsSync(path.join(cwd, "tools/format/cli/BUILD.bazel")))
                        throw Error(
                            "Set rattle.formatterPath to the upstream rattle_format executable.",
                        );
                    exe = tool ?? requireTool("bazel");
                    const copy = path.join(temporary(), "input.rt");
                    fs.writeFileSync(copy, active!.getText(), { flag: "wx" });
                    args = tool ? [copy] : argumentsFor("format", copy);
                }
            } else if (antt) {
                exe = requireTool("antt");
                subject = action === "verifyProject" ? project! : file!;
                args = argumentsFor("report", subject);
            } else {
                if (!bazel)
                    throw Error(
                        "Open the Bazel module or a folder containing antt-project.json for standalone proofs.",
                    );
                exe = requireTool("bazel");
                const pkg = nearest(folder, cwd, ["BUILD.bazel", "BUILD"]) ?? cwd;
                const suggested =
                    config(active?.uri).get<string>("target") ||
                    "//" +
                        path.relative(cwd, pkg) +
                        ":" +
                        (pkg === cwd ? "program" : path.basename(pkg));
                const label = await v.window.showInputBox({
                    title:
                        action === "goals"
                            ? "Owning target for a .dev trial"
                            : "Exact Bazel target · confirm ownership and proof settings",
                    prompt: "Checks apply only to this target. File membership is not inferred.",
                    value: suggested,
                    validateInput: (s) => (validLabel(s) ? null : "Use //package:name or //:name."),
                });
                if (!label) return;
                subject = label;
                args = argumentsFor(
                    verify ? "verify" : action,
                    label,
                    verify ? path.join(temporary(), "events.json") : undefined,
                );
            }
            const revision = this.views.generation;
            const assertSaved = () => {
                if (
                    v.workspace.textDocuments.some(
                        (d) => d.isDirty && d.uri.scheme === "file" && inside(root, d.fileName),
                    )
                )
                    throw Error("Save edited files and run the check again.");
                if (isFile && (!active || active.isClosed || active.version !== version))
                    throw Error("The selected document changed during review.");
            };
            assertSaved();
            // Tie a standalone report to unchanged bytes even if the file watcher lags.
            const input =
                antt && action !== "verifyProject" && file ? fs.readFileSync(file) : undefined;
            if (!(await approve(exe, args, cwd)) || abort.signal.aborted) return;
            assertSaved();
            if (this.views.generation !== revision)
                throw Error("Inputs changed during review. Start again.");
            const scope = cwd + " · " + subject;
            this.log.appendLine(
                "\n" + new Date().toISOString() + " " + JSON.stringify({ exe, args, cwd }),
            );
            const timeout =
                Math.max(1, Math.min(86400, config().get<number>("timeoutSeconds", 900))) * 1000;
            if (action === "compilerHelp") {
                this.log.show();
                const outcome = await execute({ exe, args, cwd }, 15000, abort.signal, (s) =>
                    this.log.append(s),
                );
                this.log.appendLine(
                    outcome.stopped ??
                        "Help request exited " +
                            outcome.code +
                            ". Upstream returns usage as an error.",
                );
                return;
            }
            started = true;
            this.raw = "";
            this.views.set({ state: "Pending", summary: action, items: [] }, scope);
            const r = await v.window.withProgress(
                {
                    location: v.ProgressLocation.Notification,
                    title: "Rattle · " + action,
                    cancellable: true,
                },
                async (progress, token) => {
                    const sub = token.onCancellationRequested(() => abort.abort());
                    try {
                        progress.report({ message: path.basename(exe) + " · " + subject });
                        return await (antt || format
                            ? execute({ exe, args, cwd }, timeout, abort.signal, (s, err) => {
                                  if (err) this.log.append(s);
                              })
                            : terminal({ exe, args, cwd }, timeout, abort, this.log));
                    } finally {
                        sub.dispose();
                    }
                },
            );
            if (abort.signal.aborted) r.stopped = "Cancelled";
            const changed =
                revision !== this.views.generation ||
                Boolean(
                    active &&
                    isFile &&
                    (active.isClosed || active.version !== version || active.isDirty),
                ) ||
                Boolean(input && file && !input.equals(fs.readFileSync(file)));
            const header = JSON.stringify(
                {
                    scope,
                    exe,
                    args,
                    code: r.code,
                    stopped: r.stopped,
                    changed,
                    finished: new Date().toISOString(),
                },
                null,
                2,
            );
            this.log.appendLine("\n" + header);
            this.raw = header + "\n\n" + r.err + "\n" + r.out;
            if (format) {
                this.views.set(unknown("Formatting does not verify code"), scope);
                if (
                    r.stopped ||
                    r.code !== 0 ||
                    changed ||
                    !active ||
                    active.version !== version ||
                    active.isClosed ||
                    active.isDirty
                )
                    throw Error(
                        r.stopped ?? "Formatting refused or source changed. See Rattle output.",
                    );
                const value = subject.endsWith(".antt")
                    ? r.out
                    : fs.readFileSync(path.join(temp!, "input.rt"), "utf8");
                if (!value.trim() && active.getText().trim())
                    throw Error("Formatter returned empty output.");
                if (value !== active.getText()) {
                    const edit = new v.WorkspaceEdit();
                    edit.replace(
                        active.uri,
                        new v.Range(
                            active.positionAt(0),
                            active.positionAt(active.getText().length),
                        ),
                        value,
                    );
                    if (!(await v.workspace.applyEdit(edit)))
                        throw Error("Formatting edit could not be applied.");
                }
                return;
            }
            let bep = "";
            if (temp) {
                const events = path.join(temp, "events.json");
                if (
                    fs.existsSync(events) &&
                    fs.lstatSync(events).isFile() &&
                    fs.statSync(events).size < 64 * 1024 * 1024
                )
                    bep = fs.readFileSync(events, "utf8");
            }
            const result = changed
                ? unknown("Sources changed during execution. Check again.")
                : antt
                  ? anttResult(r, subject, action === "verifyProject")
                  : bazelResult(r, subject, bep, verify);
            this.raw = JSON.stringify(result, null, 2) + "\n\n" + this.raw;
            this.log.appendLine(result.state + " · " + result.summary);
            this.views.set(result, scope, cwd, {
                result,
                scope: subject,
                tool: antt ? "AnTT" : "Bazel",
                code: r.code,
                report: antt && !changed && !r.stopped ? r.out : undefined,
            });
            if (verify || action === "goals" || r.code !== 0)
                await v.commands.executeCommand("rattle.proofs.focus");
        } catch (e) {
            if (started) this.views.set(unknown(String(e)), "");
            throw e;
        } finally {
            this.running = undefined;
            if (temp) fs.rmSync(temp, { recursive: true, force: true });
        }
    }
}
