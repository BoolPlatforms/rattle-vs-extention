const test = require("node:test"),
    assert = require("node:assert/strict"),
    fs = require("node:fs"),
    path = require("node:path"),
    os = require("node:os"),
    Module = require("node:module");
const { createProject } = require("../out/tools/project");
test(
    "commands with API double and real AnTT reject dirty buffers, denied reviews and edits during checks",
    { skip: !process.env.ANTT_BIN },
    async (t) => {
        const parent = fs.mkdtempSync(path.join(os.tmpdir(), "rattle-commands-"));
        t.after(() => fs.rmSync(parent, { recursive: true, force: true }));
        const root = createProject(parent, "demo"),
            file = path.join(root, "src/Lib.antt"),
            wf = { uri: { scheme: "file", fsPath: root } };
        const document = {
            uri: { scheme: "file", fsPath: file },
            fileName: file,
            isDirty: true,
        };
        const results = [];
        const views = { generation: 0, set: (r) => results.push(r.state) };
        let permit = false,
            invalidate = false;
        const api = {
            workspace: {
                isTrusted: true,
                textDocuments: [document],
                workspaceFolders: [wf],
                getWorkspaceFolder: () => wf,
                getConfiguration: () => ({
                    get: (k, def) => (k === "anttPath" ? process.env.ANTT_BIN : def),
                }),
            },
            window: {
                activeTextEditor: { document },
                showWarningMessage: () => (permit ? "Run" : undefined),
                withProgress: async (opts, fn) => {
                    const value = await fn(
                        { report() {} },
                        { onCancellationRequested: () => ({ dispose() {} }) },
                    );
                    if (invalidate) fs.appendFileSync(file, "\n");
                    return value;
                },
            },
            commands: { executeCommand() {} },
            ProgressLocation: { Notification: 1 },
        };
        const original = Module._load;
        t.after(() => (Module._load = original));
        Module._load = function (name, ...args) {
            return name === "vscode" ? api : original.call(this, name, ...args);
        };
        const { Commands } = require("../out/commands");
        const cmd = new Commands(views, { appendLine() {}, append() {} });
        await assert.rejects(cmd.launch("verifyFile"), /Save/);
        document.isDirty = false;
        await cmd.launch("verifyFile");
        assert.deepEqual(results, []);
        permit = true;
        await cmd.launch("verifyFile");
        await cmd.launch("verifyProject");
        invalidate = true;
        await cmd.launch("verifyFile");
        assert.deepEqual(results, [
            "Pending",
            "Verified",
            "Pending",
            "Verified",
            "Pending",
            "Unverified",
        ]);
    },
);
