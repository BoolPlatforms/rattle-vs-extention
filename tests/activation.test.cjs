const test = require("node:test"),
    assert = require("node:assert/strict"),
    Module = require("node:module");
test("activation against VS Code API double registers all commands and both views, restricted mode blocks tools", async (t) => {
    const registered = new Map(),
        errors = [],
        views = [],
        clients = [];
    const original = Module._load;
    t.after(() => (Module._load = original));
    const stub = () => ({ dispose() {} });
    const api = {
        EventEmitter: class {
            event = stub;
            fire() {}
        },
        StatusBarAlignment: { Left: 1 },
        commands: {
            registerCommand: (name, action) => {
                registered.set(name, action);
                return stub();
            },
        },
        window: {
            createOutputChannel: () => ({ appendLine() {} }),
            createStatusBarItem: () => ({ hide() {} }),
            createTreeView: (id) => views.push(id),
            onDidChangeActiveTextEditor: stub,
            showErrorMessage: (m) => errors.push(m),
        },
        workspace: {
            isTrusted: false,
            createFileSystemWatcher: () => ({
                onDidChange: stub,
                onDidCreate: stub,
                onDidDelete: stub,
            }),
            onDidChangeTextDocument: stub,
        },
        languages: { createDiagnosticCollection: () => ({ clear() {} }), registerCodeLensProvider: stub },
    };
    Module._load = function (name, ...args) {
        if (name === "vscode") return api;
        if (name === "vscode-languageclient/node")
            return {
                TransportKind: { stdio: 0 },
                LanguageClient: class {
                    constructor(id) {
                        clients.push(id);
                    }
                    start() {}
                    stop() {}
                },
            };
        return original.call(this, name, ...args);
    };
    const extension = require("../out/extension");
    await extension.activate({ subscriptions: [], asAbsolutePath: (x) => x });
    assert.deepEqual(
        [...registered.keys()].sort(),
        require("../package.json")
            .contributes.commands.map((x) => x.command)
            .sort(),
    );
    assert.deepEqual(views.sort(), ["rattle.files", "rattle.proofs"]);
    for (const id of ["run", "verifyFile", "format", "startAntt"])
        await registered.get("rattle." + id)();
    assert.equal(errors.length, 4);
    assert(errors.every((x) => x.includes("Restricted Mode")));
    assert.deepEqual(clients, ["rattleLocal"]);
    await extension.deactivate();
});
