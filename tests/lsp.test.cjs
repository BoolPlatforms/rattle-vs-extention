const test = require("node:test"),
    assert = require("node:assert/strict"),
    { spawn } = require("node:child_process");
const fs = require("node:fs"),
    path = require("node:path"),
    { pathToFileURL } = require("node:url"),
    os = require("node:os");
const { createProject } = require("../out/tools/project");
// Exercise the bundled JS and, when explicitly configured, the upstream checker over actual LSP stdio.
async function launch(t, exe, args, cwd) {
    const child = spawn(exe, args, { cwd, stdio: "pipe" });
    let buffer = Buffer.alloc(0),
        seq = 0,
        stderr = "";
    const queue = new Map(),
        notes = [];
    child.stderr.on("data", (s) => (stderr += s));
    t.after(() => child.kill());
    const send = (obj) => {
        const data = JSON.stringify({ jsonrpc: "2.0", ...obj });
        child.stdin.write("Content-Length: " + Buffer.byteLength(data) + "\r\n\r\n" + data);
    };
    child.on("exit", () => {
        for (const { reject } of queue.values())
            reject(Error("LSP exited: " + stderr.slice(-2000)));
    });
    child.stdout.on("data", (s) => {
        buffer = Buffer.concat([buffer, s]);
        for (;;) {
            const n = buffer.indexOf("\r\n\r\n");
            if (n === -1) return;
            const length = Number(
                /Content-Length: (\d+)/i.exec(buffer.subarray(0, n).toString())[1],
            );
            if (buffer.length < n + 4 + length) return;
            const msg = JSON.parse(buffer.subarray(n + 4, n + 4 + length));
            buffer = buffer.subarray(n + 4 + length);
            if (msg.method) {
                if (msg.id !== undefined) send({ id: msg.id, result: null });
                else notes.push(msg);
            } else {
                const p = queue.get(msg.id);
                queue.delete(msg.id);
                if (msg.error) p.reject(Error(JSON.stringify(msg.error)));
                else p.resolve(msg.result);
            }
        }
    });
    const call = (method, params) =>
        new Promise((resolve, reject) => {
            const id = ++seq;
            queue.set(id, { resolve, reject });
            send({ id, method, params });
        });
    const { capabilities } = await call("initialize", {
        processId: null,
        rootUri: pathToFileURL(cwd).href,
        capabilities: {},
    });
    send({ method: "initialized", params: {} });
    const open = (uri, text, languageId) =>
        send({
            method: "textDocument/didOpen",
            params: { textDocument: { uri, text, version: 1, languageId } },
        });
    return { capabilities, open, send, notes, call };
}
test(
    "bundled LSP: lifecycle, symbols, hover, call assistance, references, completion, tokens, rename and live diagnostics",
    { timeout: 10000 },
    async (t) => {
        const { open, call, notes, send } = await launch(
            t,
            process.execPath,
            ["dist/server.js", "--stdio"],
            process.cwd(),
        );
        const uri = "file:///app.rt",
            textDocument = { uri },
            text = "fn pick(x: u8) -> u8 { x }\nfn main() {\n pick(1);\n}";
        open(uri, text, "rattle");
        const request = (name, line = 2, character = 2, extra = {}) =>
            call("textDocument/" + name, {
                textDocument,
                position: { line, character },
                ...extra,
            });
        assert.equal((await request("documentSymbol"))[0].name, "pick");
        assert.match((await request("hover")).contents.value, /pick/);
        assert.equal((await request("definition"))[0].range.start.line, 0);
        assert.equal(
            (
                await request("references", 2, 2, {
                    context: { includeDeclaration: true },
                })
            ).length,
            2,
        );
        assert.equal(
            (await request("signatureHelp", 2, 6)).signatures[0].parameters[0].label,
            "x: u8",
        );
        assert((await request("completion")).some((x) => x.label === "ensures"));
        assert((await request("semanticTokens/full")).data.length >= 10);
        assert((await request("foldingRange")).length);
        assert.equal(
            (await request("rename", 0, 8, { newName: "value" })).documentChanges[0].edits.length,
            2,
        );
        assert.equal((await call("workspace/symbol", { query: "pick" })).length, 1);
        send({
            method: "textDocument/didChange",
            params: {
                textDocument: { uri, version: 2 },
                contentChanges: [{ text: "fn broken() {" }],
            },
        });
        await request("documentSymbol");
        assert.match(
            notes.filter((x) => x.method === "textDocument/publishDiagnostics").at(-1).params
                .diagnostics[0].message,
            /Missing/,
        );
        await call("shutdown", null);
        send({ method: "exit" });
    },
);
test(
    "native AnTT LSP: initialization and real hover",
    { skip: !process.env.ANTT_BIN, timeout: 20000 },
    async (t) => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "antt-server-"));
        t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
        const cwd = createProject(dir, "demo"),
            file = path.join(cwd, "src", "Lib.antt"),
            uri = pathToFileURL(file).href;
        const { capabilities, open, call, send, notes } = await launch(
            t,
            process.env.ANTT_BIN,
            ["lsp", "--stdio"],
            cwd,
        );
        assert(capabilities.hoverProvider);
        open(uri, fs.readFileSync(file, "utf8"), "antt");
        const hover = await call("textDocument/hover", {
            textDocument: { uri },
            position: { line: 2, character: 15 },
        });
        assert(hover?.contents);
        assert.equal(capabilities.positionEncoding, "utf-16");
        const td = { textDocument: { uri } };
        assert((await call("textDocument/semanticTokens/full", td)).data.length > 0);
        const defs = await call("textDocument/definition", {
            ...td,
            position: { line: 2, character: 15 },
        });
        assert(defs);
        const edits = await call("textDocument/formatting", {
            ...td,
            options: { tabSize: 2, insertSpaces: true },
        });
        assert(Array.isArray(edits));
        send({
            method: "textDocument/didChange",
            params: {
                textDocument: { uri, version: 2 },
                contentChanges: [
                    {
                        text: fs.readFileSync(file, "utf8").replace(" = x\n", " = ?goal\n"),
                    },
                ],
            },
        });
        const goal = await call("textDocument/hover", {
            ...td,
            position: { line: 2, character: 16 },
        });
        assert(goal?.contents);
        assert(
            notes.some(
                (x) =>
                    x.method === "textDocument/publishDiagnostics" && x.params.diagnostics.length,
            ),
        );

        await call("shutdown", null);
        send({ method: "exit" });
    },
);

test(
    "bundled server keeps local scope and embedded clause context across whitespace",
    { timeout: 10000 },
    async (t) => {
        const { open, call, send } = await launch(
            t,
            process.execPath,
            ["dist/server.js", "--stdio"],
            process.cwd(),
        );
        const uri = "file:///test.rt",
            textDocument = { uri };
        open(
            uri,
            "fn alpha(outer: u8) { let leaked = outer; }\nfn beta(inner: u8) -> u8\n    ensures {    result ≡ inner }\n{ inner } // hidden",
            "rattle",
        );
        const completion = (line, character) =>
            call("textDocument/completion", {
                textDocument,
                position: { line, character },
            });
        const list = (await completion(2, 16)).map((i) => i.label);
        assert(list.includes("unfolding"));
        assert(list.includes("inner"));
        assert(!list.includes("leaked"));
        assert(!list.includes("outer"));
        assert.deepEqual(await completion(3, 17), []);
        await call("shutdown", null);
        send({ method: "exit" });
    },
);
