// Regenerate the walkthrough plate from the packaged LSP and real grammar.
// Run npm test first. Requires Inkscape. No editor UI is simulated.
const fs = require("node:fs"),
    path = require("node:path"),
    assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const tm = require("vscode-textmate"),
    onig = require("vscode-oniguruma");
const {
    createMessageConnection,
    StreamMessageReader,
    StreamMessageWriter,
} = require("vscode-languageserver/node");
const { example, callOffset } = require("../out/example");
async function inspect() {
    const child = spawn(process.execPath, ["dist/server.js", "--stdio"], {
        stdio: ["pipe", "pipe", "inherit"],
    });
    const conn = createMessageConnection(
        new StreamMessageReader(child.stdout),
        new StreamMessageWriter(child.stdin),
    );
    const timer = setTimeout(() => {
        child.kill();
        conn.dispose();
        process.exitCode = 1;
    }, 10000);
    try {
        conn.listen();
        await conn.sendRequest("initialize", {
            processId: null,
            rootUri: null,
            capabilities: {},
        });
        await conn.sendNotification("initialized", {});
        const uri = "untitled:example.rt";
        await conn.sendNotification("textDocument/didOpen", {
            textDocument: { uri, text: example, version: 1, languageId: "rattle" },
        });
        const request = (kind, line, character) =>
            conn.sendRequest("textDocument/" + kind, {
                textDocument: { uri },
                position: { line, character },
            });
        const hover = await request("hover", 1, 6);
        const signature = await request("signatureHelp", 7, 9);
        const definition = await request("definition", 7, 5);
        await conn.sendNotification("textDocument/didChange", {
            textDocument: { uri, version: 2 },
            contentChanges: [
                {
                    text: example.slice(0, callOffset + 2) + example.slice(callOffset + 4),
                },
            ],
        });
        const items = await request("completion", 7, 6);
        const match = items.find((item) => item.label === "keep");
        assert(match && hover.contents.value.includes("Postcondition"));
        assert.equal(definition[0].range.start.line, 0);
        assert(signature.signatures[0].label.includes("keep"));
        await conn.sendRequest("shutdown", null);
        await conn.sendNotification("exit");
        return { match, definition, hover, signature };
    } finally {
        clearTimeout(timer);
        conn.dispose();
        child.kill();
    }
}
const escape = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
async function capture() {
    await onig.loadWASM(fs.readFileSync(require.resolve("vscode-oniguruma/release/onig.wasm")));
    const registry = new tm.Registry({
        onigLib: Promise.resolve({
            createOnigScanner: (x) => new onig.OnigScanner(x),
            createOnigString: (x) => new onig.OnigString(x),
        }),
        loadGrammar: async (scope) =>
            JSON.parse(
                fs.readFileSync("syntaxes/" + scope.split(".")[1] + ".tmLanguage.json", "utf8"),
            ),
    });
    const grammar = await registry.loadGrammar("source.rattle");
    const output = await inspect();
    const mono = "DejaVu Sans Mono",
        sans = "DejaVu Sans";
    const label = (x, y, s, color = "#edf4ff", size = 23, font = mono) =>
        `<text x="${x}" y="${y}" font-family="${font}" font-size="${size}" fill="${color}" xml:space="preserve">${escape(s)}</text>`;
    const tint = (scopes) =>
        /contract/.test(scopes)
            ? "#ffc553"
            : /entity.name.function/.test(scopes)
              ? "#36edc2"
              : /storage|keyword/.test(scopes)
                ? "#c1a1ff"
                : /constant/.test(scopes)
                  ? "#ffc553"
                  : /type|support/.test(scopes)
                    ? "#81c9ff"
                    : "#edf4ff";
    let rule = tm.INITIAL;
    const tokens = example
        .trimEnd()
        .split("\n")
        .map((line) => {
            const result = grammar.tokenizeLine(line, rule);
            rule = result.ruleStack;
            return result.tokens.map((t) => ({
                start: t.startIndex,
                text: line.slice(t.startIndex, t.endIndex),
                scopes: t.scopes,
            }));
        });
    registry.dispose();
    assert(tokens[1].some((t) => t.scopes.includes("keyword.control.contract.rattle")));
    const code = tokens
        .map(
            (line, i) =>
                label(40, 117 + i * 35, String(i + 1), "#8398b6", 19) +
                line
                    .map((t) =>
                        label(89 + t.start * 13.85, 117 + i * 35, t.text, tint(t.scopes.join(" "))),
                    )
                    .join(""),
        )
        .join("");
    const { match, definition, hover, signature } = output;
    const caption = (x, y, s) => label(x, y, s, "#9db6d4", 18, sans);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="456" viewBox="0 0 1120 456">
 <rect width="1120" height="456" rx="22" fill="#0b192e"/>
 <rect x="552" y="24" width="544" height="408" rx="15" fill="#132940"/>
 ${label(40, 56, "example.rt", "#ff9a50", 23)}${caption(385, 54, "TextMate")}
 <path d="M40 76H512M582 228H1066" stroke="#314860"/>
 ${code}
 ${caption(585, 67, "COMPLETION  /  ke")}${label(585, 111, match.label, "#ff9a50", 31)}
 ${label(585, 153, signature.signatures[0].label, "#e6edff", 22)}
 ${caption(585, 194, "Definition on line " + (definition[0].range.start.line + 1))}
 ${caption(585, 275, "HOVER  /  ensures")}
 ${hover.contents.value
     .match(/.{1,40}(?:\s|$)/g)
     .map((s, i) => label(585, 321 + 32 * i, s.trim(), "#e6edff", 21, sans))
     .join("")}
 </svg>`;
    fs.mkdirSync("out", { recursive: true });
    fs.writeFileSync("out/editor.svg", svg);
    execFileSync("inkscape", [
        "out/editor.svg",
        "--export-type=png",
        "--export-width=1344",
        "--export-filename=" + path.resolve("docs/editor.png"),
    ]);
    console.log(JSON.stringify({ tokens, ...output }, null, 2));
}
capture().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
