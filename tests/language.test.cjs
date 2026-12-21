const test = require("node:test"),
    assert = require("node:assert/strict"),
    fs = require("node:fs");
const tm = require("vscode-textmate"),
    onig = require("vscode-oniguruma");
const { parse, renameSites } = require("../out/language/parser");
const read = (name) => fs.readFileSync(name, "utf8");
test("extensions, comments, indentation, snippets, assets and language configuration", () => {
    const manifest = require("../package.json");
    assert.deepEqual(
        manifest.contributes.languages.map((x) => x.extensions[0]),
        [".rt", ".antt"],
    );
    for (const lang of manifest.contributes.languages) {
        const c = JSON.parse(read(lang.configuration));
        assert.equal(c.comments.lineComment, lang.id === "antt" ? "--" : "//");
        assert(
            new RegExp(c.indentationRules.increaseIndentPattern).test(
                lang.id === "antt" ? "data T : Type 0 where" : "fn f() {",
            ),
        );
        assert(new RegExp(c.indentationRules.decreaseIndentPattern).test(" }"));
        assert(c.brackets.some((x) => x.join("") === "{}"));
        assert(read(lang.icon.light).includes("<svg"));
        assert(Object.keys(JSON.parse(read("snippets/" + lang.id + ".json"))).length >= 3);
    }
});
test("Oniguruma and VS Code TextMate tokenize real Rattle, contracts and nested AnTT comments", async () => {
    await onig.loadWASM(fs.readFileSync(require.resolve("vscode-oniguruma/release/onig.wasm")));
    const reg = new tm.Registry({
        onigLib: Promise.resolve({
            createOnigScanner: (x) => new onig.OnigScanner(x),
            createOnigString: (x) => new onig.OnigString(x),
        }),
        loadGrammar: async (scope) =>
            JSON.parse(read("syntaxes/" + scope.split(".")[1] + ".tmLanguage.json")),
    });
    const tokenize = async (lang, text) => {
        const g = await reg.loadGrammar("source." + lang);
        let rule = tm.INITIAL;
        return text.split("\n").flatMap((line) => {
            const r = g.tokenizeLine(line, rule);
            rule = r.ruleStack;
            return r.tokens.map((t) => [line.slice(t.startIndex, t.endIndex), t.scopes]);
        });
    };
    const rt = await tokenize("rattle", read("tests/fixtures/separate.rt"));
    assert(rt.some(([x, s]) => x === "max" && s.includes("entity.name.function.rattle")));
    assert(rt.some(([x, s]) => x === "ensures" && s.includes("keyword.control.contract.rattle")));
    assert(
        rt.some(
            ([, s]) =>
                s.includes("meta.embedded.block.antt") &&
                s.some((x) => x.endsWith(".antt") && !x.startsWith("meta.")),
        ),
    );
    const a = await tokenize(
        "antt",
        "{- first {- second -} end -}\n" + read("tests/fixtures/Lib.antt"),
    );
    assert(a.some(([x, s]) => x.includes("second") && s.includes("comment.block.antt")));
    assert(a.some(([x, s]) => x === "abbrev" && s.includes("keyword.control.antt")));
    reg.dispose();
});
test("upstream declarations, specs, nested strings and Unicode", () => {
    const rt = parse(read("tests/fixtures/separate.rt"), "rattle");
    assert.deepEqual(rt.issues, []);
    assert(rt.symbols.some((s) => s.name === "max" && s.params.length === 2));
    assert(rt.markers.some((m) => m.kind === "total_if"));
    assert(parse(read("tests/fixtures/Lib.antt"), "antt").symbols.some((s) => s.name === "larger"));
    const m = parse(
        '/* /* fn hidden() */ */ fn f() ensures named { {- } -} record { x = ?goal } } { let x = r##" } "##; }',
        "rattle",
    );
    assert.deepEqual(m.issues, []);
    assert.equal(m.symbols[0].name, "f");
    assert.deepEqual(
        m.markers.map((x) => x.kind),
        ["ensures", "hole"],
    );
});
test("diagnostics distinguish comments and delimiters from strings", () => {
    assert.equal(parse('fn f(){ let v = "{"; }', "rattle").issues.length, 0);
    assert.match(parse("fn f(){", "rattle").issues[0].message, /Missing/);
    assert.match(parse("{- missing", "antt").issues[0].message, /comment/);
    assert.equal(parse("x = f? -- ?hole", "antt").markers.length, 0);
});
test("restricted rename rejects capture, macros, shadowing and proofs", () => {
    const f = (body) => parse("fn f(x: u8) -> u8 " + body, "rattle");
    const m = f("{ x }");
    assert.equal(renameSites(m, 3, "value").length, 2);
    for (const name of ["fn", "f", "type", "super", "_", "X", "x.y", "raw"])
        assert.equal(renameSites(m, 3, name), undefined);
    for (const body of [
        "{ let x = x; x }",
        "{ foo!(x) }",
        "ensures { result ≡ x } { x }",
        "{ x.field }",
    ])
        assert.equal(renameSites(f(body), 3, "value"), undefined);
});
test("deep nesting without recursive stack growth", () => {
    assert.deepEqual(parse("(".repeat(12000) + ")".repeat(12000), "rattle").issues, []);
});
