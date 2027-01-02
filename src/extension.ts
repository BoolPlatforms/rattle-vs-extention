import * as v from "vscode";
import { LanguageClient, TransportKind } from "vscode-languageclient/node";
import { Commands, wizard } from "./commands";
import { openExample, setup } from "./onboarding";
import { visualGuide } from "./ui/guide";
import { Views } from "./ui/views";
import { approve, guard, requireTool } from "./config";
let local: LanguageClient | undefined, native: LanguageClient | undefined;
export async function activate(ctx: v.ExtensionContext) {
    const log = v.window.createOutputChannel("Rattle Language");
    const views = new Views(ctx);
    const commands = new Commands(views, log);
    ctx.subscriptions.push(log, { dispose: () => commands.cancel() });
    const owns = (d: v.TextDocument) =>
        Boolean(
            native?.isRunning() &&
            d.uri.scheme === "file" &&
            d.languageId === "antt" &&
            v.workspace.getWorkspaceFolder(d.uri) === v.workspace.workspaceFolders?.[0],
        );
    const startLocal = async () => {
        local = new LanguageClient(
            "rattleLocal",
            "Rattle outline",
            {
                module: ctx.asAbsolutePath("dist/server.js"),
                transport: TransportKind.stdio,
            },
            {
                outputChannel: log,
                middleware: {
                    provideHover: (d, p, t, next) => (owns(d) ? null : next(d, p, t)),
                    provideDefinition: (d, p, t, next) => (owns(d) ? null : next(d, p, t)),
                    provideDocumentSemanticTokens: (d, t, next) => (owns(d) ? null : next(d, t)),
                },
                documentSelector: ["rattle", "antt"].flatMap((language) =>
                    ["file", "untitled"].map((scheme) => ({ language, scheme })),
                ),
            },
        );
        await local.start();
    };
    let switching = false;
    async function changeNative(start: boolean) {
        if (switching || Boolean(native) === start) return;
        switching = true;
        try {
            if (start) {
                guard();
                const exe = requireTool("antt"),
                    args = ["lsp", "--stdio"];
                const folder = v.workspace.workspaceFolders?.[0];
                if (!folder || v.workspace.workspaceFolders?.length !== 1)
                    throw Error("Open a single trusted AnTT project folder.");
                if (!(await approve(exe, args, folder.uri.fsPath))) return;
                native = new LanguageClient(
                    "anttNative",
                    "AnTT",
                    {
                        command: exe,
                        args,
                        options: { cwd: folder.uri.fsPath, shell: false },
                    },
                    {
                        documentSelector: [
                            {
                                language: "antt",
                                scheme: "file",
                                pattern:
                                    folder.uri.path.replace(/[?*{}[\]]/g, (c) => "[" + c + "]") +
                                    "/**/*.antt",
                            },
                        ],
                        workspaceFolder: folder,
                        connectionOptions: { maxRestartCount: 0 },
                        outputChannel: log,
                    },
                );
                try {
                    await native.start();
                    log.appendLine(
                        "Native AnTT is active for " +
                            folder.uri.fsPath +
                            ". Local symbols, references and completion remain available.",
                    );
                } catch (e) {
                    native = undefined;
                    throw e;
                }
            } else {
                await native?.stop();
                native = undefined;
            }
        } finally {
            switching = false;
        }
    }
    const actions: Record<string, () => unknown> = {
        example: () => openExample(false),
        suggest: () => openExample(true),
        setup,
        visualGuide: visualGuide(ctx),
        newProject: wizard,
        report: () => views.report(),
        dashboard: () => v.commands.executeCommand("rattle.proofs.focus"),
        log: () => log.show(),
        tools: () => commands.diagnose(),
        cancel: () => commands.cancel(),
        inspect: () => commands.inspect(),
        settings: () =>
            v.commands.executeCommand("workbench.action.openSettings", "@ext:" + ctx.extension.id),
        guide: () =>
            v.commands.executeCommand(
                "workbench.action.openWalkthrough",
                ctx.extension.id + "#start",
                false,
            ),
        startAntt: () => changeNative(true),
        stopAntt: () => changeNative(false),
    };
    for (const key of [
        "compilerHelp",
        "verifyFile",
        "verifyProject",
        "goals",
        "format",
        "build",
        "run",
        "test",
    ])
        actions[key] = () => commands.launch(key);
    for (const [name, action] of Object.entries(actions)) {
        ctx.subscriptions.push(
            v.commands.registerCommand("rattle." + name, async () => {
                try {
                    await action();
                } catch (e) {
                    const message = e instanceof Error ? e.message : String(e);
                    log.appendLine(message);
                    void v.window.showErrorMessage("Rattle · " + message);
                }
            }),
        );
    }
    const start = performance.now();
    await startLocal();
    log.appendLine("Bundled LSP ready in " + Math.round(performance.now() - start) + " ms");
    ctx.subscriptions.push(v.languages.registerCodeLensProvider(
        { language: "rattle", scheme: "file" },
        { provideCodeLenses(document) {
            const lenses: v.CodeLens[] = [];
            const lines = document.getText().split(/\r?\n/);
            for (let i = 0; i < lines.length; i++) if (/^\s*fn\s+main\s*\(/.test(lines[i])) {
                const range = new v.Range(i, 0, i, lines[i].length);
                lenses.push(new v.CodeLens(range, { title: "Build Bazel target", command: "rattle.build" }));
                lenses.push(new v.CodeLens(range, { title: "Run Bazel target", command: "rattle.run" }));
            }
            return lenses;
        } },
    ));
}
export async function deactivate() {
    await Promise.all([native?.stop(), local?.stop()]);
    native = local = undefined;
}
