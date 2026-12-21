import * as v from "vscode";
import * as fs from "node:fs";
import * as path from "node:path";
import { parse } from "../language/parser";
import { inside, platformAllowed } from "../tools/process";
import { Result, unknown } from "../tools/evidence";
import { reportHtml, Snapshot } from "./report";
function row(label: string, icon: string, description = "", command?: v.Command) {
    const t = new v.TreeItem(label);
    t.iconPath = new v.ThemeIcon(icon);
    t.description = description;
    t.tooltip = label;
    t.command = command;
    return t;
}
const open = (uri: v.Uri, selection?: v.Range) => ({
    command: "vscode.open",
    title: "Go to source",
    arguments: [uri, { selection }],
});
export class Views implements v.TreeDataProvider<v.TreeItem> {
    private change = new v.EventEmitter<void>();
    onDidChangeTreeData = this.change.event;
    private status = v.window.createStatusBarItem(v.StatusBarAlignment.Left, 35);
    private diagnostics = v.languages.createDiagnosticCollection("Rattle tools");
    private result = unknown("No check in this session");
    private scope = "";
    private findings: v.TreeItem[] = [];
    private latest?: v.TextDocument;
    private revision = 0;
    private panel?: v.WebviewPanel;
    private snapshot?: Snapshot;
    private outline?: {
        doc: v.TextDocument;
        version: number;
        rows: v.TreeItem[];
    };
    report() {
        if (!this.panel) {
            const panel = v.window.createWebviewPanel(
                "rattle.report",
                "Rattle · Proof report",
                v.ViewColumn.Beside,
                {
                    enableScripts: false,
                    localResourceRoots: [],
                    enableCommandUris: ["rattle.dashboard", "rattle.inspect"],
                },
            );
            this.panel = panel;
            panel.onDidDispose(() => {
                this.panel = undefined;
            });
            panel.webview.html = reportHtml(this.snapshot);
        } else this.panel.reveal();
    }
    readonly files: v.TreeDataProvider<v.TreeItem> = {
        getTreeItem: (item) => item,
        getChildren: async () => {
            const uris = await v.workspace.findFiles(
                "**/{BUILD,*.rt,*.antt,*.bazel,*.bzl,antt-project.json}",
                "**/{node_modules,.git,bazel-*,target,dist}/**",
                3000,
            );
            return uris
                .filter((u) => !u.path.endsWith(".json") || u.path.endsWith("/antt-project.json"))
                .sort((a, b) => a.path.localeCompare(b.path))
                .map((u) => row(v.workspace.asRelativePath(u), "file-code", "", open(u)));
        },
    };
    constructor(ctx: v.ExtensionContext) {
        const watcher = v.workspace.createFileSystemWatcher(
            "**/{BUILD,WORKSPACE,*.rt,*.rs,*.antt,*.bzl,*.bazel,.bazelrc,antt-project.json}",
        );

        const changed = new v.EventEmitter<void>();
        this.files.onDidChangeTreeData = changed.event;
        const explorer = v.window.createTreeView("rattle.files", {
            treeDataProvider: this.files,
        });
        const invalidate = () => {
            this.revision++;
            if (this.result.state !== "Pending") {
                this.set(unknown("Sources changed · check again"), "");
            } else this.change.fire();
        };
        const disk = () => {
            invalidate();
            changed.fire();
        };
        const active = (editor?: v.TextEditor) => {
            if (editor && ["rattle", "antt"].includes(editor.document.languageId)) {
                this.latest = editor.document;
                this.status.show();
            } else if (editor) {
                this.latest = undefined;
                this.status.hide();
            }
            this.change.fire();
        };
        this.status.command = "rattle.dashboard";
        ctx.subscriptions.push(
            this.status,
            { dispose: () => this.panel?.dispose() },
            this.change,
            this.diagnostics,
            changed,
            watcher,
            explorer,
            v.window.createTreeView("rattle.proofs", { treeDataProvider: this }),
            v.window.onDidChangeActiveTextEditor(active),
            v.workspace.onDidChangeTextDocument((e) => {
                if (e.contentChanges.length && e.document.uri.scheme === "file") invalidate();
            }),
            watcher.onDidChange(invalidate),
            watcher.onDidCreate(disk),
            watcher.onDidDelete(disk),
        );
        this.set(this.result, "");
        active(v.window.activeTextEditor);
    }
    get generation() {
        return this.revision;
    }
    getTreeItem(t: v.TreeItem) {
        return t;
    }
    getChildren() {
        const result = this.result;
        const rows = [
            row("Last check · " + result.state, this.icon(), this.scope, {
                command: "rattle.inspect",
                title: "Inspect",
            }),
            row(result.summary, "info"),
        ];
        rows.push(...this.findings);
        const d = this.latest;
        if (d && !d.isClosed) {
            if (this.outline?.doc === d && this.outline.version === d.version)
                return rows.concat(this.outline.rows);
            const start = rows.length;
            if (d.getText().length > 1e6) return rows;
            const m = parse(d.getText(), d.languageId === "antt" ? "antt" : "rattle");
            rows.push(row(path.basename(d.fileName), "file-code", "Source outline · unchecked"));
            for (const marker of m.markers.slice(0, 300)) {
                const t = m.tokens[marker.i],
                    at = d.positionAt(t.a);
                rows.push(
                    row(
                        d.lineAt(at.line).text.trim().slice(0, 120),
                        marker.kind === "hole"
                            ? "question"
                            : marker.kind === "assumption"
                              ? "warning"
                              : "symbol-key",
                        "L" + (at.line + 1),
                        open(d.uri, new v.Range(at, at)),
                    ),
                );
            }
            this.outline = { doc: d, version: d.version, rows: rows.slice(start) };
        }
        return rows;
    }
    private icon() {
        return {
            Verified: "pass",
            Failed: "error",
            Pending: "sync~spin",
            Unverified: "circle-outline",
        }[this.result.state];
    }
    set(result: Result, scope: string, cwd = "", snapshot?: Snapshot) {
        this.snapshot = snapshot;
        if (this.panel) this.panel.webview.html = reportHtml(snapshot);
        this.result = result;
        this.scope = scope;
        this.findings = [];
        this.diagnostics.clear();
        this.status.text =
            "$(" +
            this.icon() +
            ") Rattle · Last check " +
            result.state +
            (scope
                ? " · " +
                  path
                      .basename(scope.split(" · ").at(-1)!)
                      .replace(/[^a-zA-Z0-9_:.-]/g, "")
                      .slice(0, 50)
                : "");
        if (result.state === "Unverified" && !platformAllowed()) {
            this.status.text = "$(edit) Rattle · Editing only";
            this.status.tooltip =
                "Build and proof tools require a trusted Linux x64 workspace. Select the tools icon in the editor for setup.";
        } else {
            this.status.tooltip = scope + "\n" + result.summary;
        }
        const grouped = new Map<string, v.Diagnostic[]>(),
            texts = new Map<string, string[]>();
        for (const item of result.items.slice(0, 500)) {
            let action: v.Command | undefined;
            if (item.file && cwd && item.line && Number.isSafeInteger(item.line)) {
                try {
                    const file = path.resolve(cwd, item.file);
                    if (
                        inside(cwd, file) &&
                        /\.(?:rt|antt)$/.test(file) &&
                        inside(fs.realpathSync(cwd), fs.realpathSync(file)) &&
                        fs.statSync(file).isFile() &&
                        fs.statSync(file).size < 4e6
                    ) {
                        if (!texts.has(file))
                            texts.set(file, fs.readFileSync(file, "utf8").split(/\r?\n/));
                        const l = item.line - 1,
                            line = texts.get(file)![l];
                        if (line !== undefined) {
                            const c = Array.from(line)
                                .slice(0, Math.max(0, (item.column ?? 1) - 1))
                                .join("").length;
                            const endLine = (item.endLine ?? item.line) - 1;
                            const last = texts.get(file)![endLine];
                            const endColumn =
                                last !== undefined && item.endColumn
                                    ? Array.from(last)
                                          .slice(0, item.endColumn - 1)
                                          .join("").length
                                    : undefined;
                            const range =
                                endColumn !== undefined && endLine >= l
                                    ? new v.Range(l, c, endLine, endColumn)
                                    : new v.Range(
                                          l,
                                          c,
                                          l,
                                          c + (Array.from(line.slice(c))[0]?.length ?? 0),
                                      );
                            action = open(v.Uri.file(file), range);
                            if (item.kind === "error" || item.kind === "goal") {
                                const group = grouped.get(file) ?? [];
                                group.push(
                                    new v.Diagnostic(
                                        range,
                                        item.message,
                                        item.kind === "error"
                                            ? v.DiagnosticSeverity.Error
                                            : v.DiagnosticSeverity.Warning,
                                    ),
                                );
                                grouped.set(file, group);
                            }
                        }
                    }
                } catch {
                    /* Source may refer to a generated or external file. Keep it in the inspector. */
                }
            }
            const t = row(
                item.message.slice(0, 150),
                {
                    error: "error",
                    goal: "question",
                    assumption: "shield",
                    note: "info",
                }[item.kind],
                item.kind,
                action,
            );
            t.tooltip = item.message;
            this.findings.push(t);
        }
        for (const [file, list] of grouped) this.diagnostics.set(v.Uri.file(file), list);
        this.change.fire();
    }
}
