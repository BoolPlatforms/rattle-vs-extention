import * as v from "vscode";
import { findTool, platformAllowed, Tool } from "./tools/process";
export function hostDescription() {
    return (v.env?.remoteName ?? "local") + " · " + process.platform + " " + process.arch;
}
export const roots = () => v.workspace.workspaceFolders?.map((x) => x.uri.fsPath) ?? [];
export const config = (uri?: v.Uri) => v.workspace.getConfiguration("rattle", uri);
export function detect(name: Tool) {
    return findTool(name, config().get<string>(name + "Path", ""), roots());
}
export function requireTool(name: Tool) {
    const file = detect(name);
    if (!file)
        throw Error(
            "Cannot find " +
                name +
                ". Run Rattle: Diagnose Toolchain and configure rattle." +
                name +
                "Path on the workspace host.",
        );
    return file;
}
export function guard() {
    if (!v.workspace.isTrusted) throw Error("Tool execution is disabled in Restricted Mode.");
    if (!platformAllowed())
        throw Error(
            hostDescription() +
                " cannot run the compiler here. Reopen in a Linux x64 workspace with AVX2 via WSL, Remote SSH or Dev Containers. Local editing remains available.",
        );
}
export async function approve(exe: string, args: string[], cwd: string) {
    guard();
    const answer = await v.window.showWarningMessage(
        "Run a tool in this trusted workspace?",
        {
            modal: true,
            detail: [
                cwd,
                JSON.stringify([exe, ...args]),
                "Only proceed with trusted tools, sources, build definitions, dependencies and caches. Bazel may fetch dependencies and run code.",
            ].join("\n\n"),
        },
        "Run",
    );
    guard();
    return answer === "Run";
}
