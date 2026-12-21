import * as path from "node:path";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { inside, validLabel } from "./process";
export function nearest(folder: string, root: string, names: string[]) {
    while (inside(root, folder)) {
        if (names.some((n) => existsSync(path.join(folder, n)))) return folder;
        if (folder === root || path.dirname(folder) === folder) break;
        folder = path.dirname(folder);
    }
}
export function argumentsFor(action: string, subject: string, bep?: string) {
    if (action === "report") return ["report", "--no-cache", subject];
    if (action === "fmt") return ["fmt", "--stdout", subject];
    if (action === "format") return ["run", "//tools/format/cli:rattle_format", "--", subject];
    if (!validLabel(subject)) throw Error("Use an exact //package:name label.");
    if (action === "goals") return ["run", subject + ".dev"];
    if (action === "verify" && bep)
        return [
            "build",
            "--build_event_publish_all_actions",
            "--build_event_json_file=" + bep,
            subject,
        ];
    if (["build", "run", "test"].includes(action)) return [action, subject];
    throw Error("Unsupported action");
}
export function createProject(parent: string, name: string, upstream?: string) {
    if (!/^[a-z][a-z0-9_]{0,50}$/.test(name)) throw Error("Choose a lowercase project identifier.");
    const root = path.join(parent, name);
    const files: Record<string, string> = upstream
        ? {
              "MODULE.bazel":
                  'bazel_dep(name = "rattle")\nlocal_path_override(module_name = "rattle", path = ' +
                  JSON.stringify(upstream) +
                  ")\n",
              ".bazelrc": "try-import " + upstream + "/user.bazelrc\n",
              ".bazelversion": "9.3.1\n",
              ".gitignore": "/bazel-*\n",
              "BUILD.bazel":
                  'load("@rattle//bazel:rules.bzl", "rattle_binary")\n\nrattle_binary(\n    name = "program",\n    deps = ["@rattle//library/std"],\n)\n',
              "src/main.rt": "// Run Rattle: Verify Project and choose //:program.\nfn main() {}\n",
          }
        : {
              "antt-project.json": JSON.stringify({ name }, null, 2) + "\n",
              "src/Lib.antt":
                  "-- Replace the final x with ?goal to inspect an unfinished proof.\nidentity : (A : Type 0) → A → A\nidentity A x = x\n",
          };
    mkdirSync(root);
    mkdirSync(path.join(root, "src"));
    for (const [file, content] of Object.entries(files))
        writeFileSync(path.join(root, file), content, { flag: "wx" });
    return root;
}
