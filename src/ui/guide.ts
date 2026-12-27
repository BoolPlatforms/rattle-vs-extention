import * as v from "vscode";
import { readFile } from "node:fs/promises";

// This panel contains only trusted, packaged HTML. No workspace source or tool output.
export function visualGuide(context: v.ExtensionContext) {
    let panel: v.WebviewPanel | undefined;
    function revealExisting() {
        if (!panel) return false;
        panel.reveal();
        return true;
    }
    context.subscriptions.push({ dispose: () => panel?.dispose() });
    return async () => {
        if (revealExisting()) return;
        const html = await readFile(context.asAbsolutePath("dist/guide.html"), "utf8");
        if (revealExisting()) return;
        const view = v.window.createWebviewPanel(
            "rattle.visualGuide",
            "Rattle · Visual guide",
            v.ViewColumn.Active,
            {
                enableScripts: false,
                localResourceRoots: [],
                enableCommandUris: [
                    "rattle.example",
                    "rattle.suggest",
                    "rattle.setup",
                    "rattle.newProject",
                    "rattle.dashboard",
                    "rattle.report",
                    "rattle.guide",
                ],
            },
        );
        panel = view;
        view.onDidDispose(() => {
            if (panel === view) panel = undefined;
        });
        view.webview.html = html;
    };
}
