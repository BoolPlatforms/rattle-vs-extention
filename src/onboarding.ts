import * as v from "vscode";
import { example, callOffset } from "./example";
import { detect, hostDescription } from "./config";
import { platformAllowed, Tool } from "./tools/process";

// A scratch document never writes to a workspace or launches a tool.
export async function openExample(complete: boolean) {
    const content = complete
        ? example.slice(0, callOffset + 2) + example.slice(callOffset + 4)
        : example;
    const doc = await v.workspace.openTextDocument({
        language: "rattle",
        content,
    });
    const editor = await v.window.showTextDocument(doc, { preview: false });
    const cursor = doc.positionAt(callOffset + 2);
    editor.selection = new v.Selection(cursor, cursor);
    if (complete && v.window.activeTextEditor === editor)
        await v.commands.executeCommand("editor.action.triggerSuggest");
}

const tools: [Tool, string, string][] = [
    ["antt", "AnTT", "Standalone proofs, formatting and native language server"],
    ["bazel", "Bazel or Bazelisk", "Build, run and verify Rattle targets"],
    ["rattle", "Rattle compiler", "Optional standalone help. Bazel selects its own compiler."],
    ["formatter", "Rattle formatter", "Optional upstream rattle_format binary"],
];

export async function setup() {
    const items = tools.map(([id, label, detail]) => ({
        id,
        label,
        detail,
        description: detect(id) ?? "Path missing",
    }));
    const chosen = await v.window.showQuickPick(items, {
        title: "Rattle tools · " + hostDescription(),
        placeHolder: !platformAllowed()
            ? "Editing only here. For compilation, connect to Linux x64 with AVX2 via Remote SSH or WSL."
            : !v.workspace.isTrusted
              ? "Restricted Mode · tools cannot run here"
              : "Select a tool to edit its path in Settings. Paths are checked without running tools.",
        matchOnDetail: true,
    });
    if (chosen)
        await v.commands.executeCommand(
            "workbench.action.openSettings",
            "@id:rattle." + chosen.id + "Path",
        );
}
