const test = require("node:test"),
    assert = require("node:assert/strict");
const { reportHtml, reportSvg } = require("../out/ui/report");
const { anttResult, bazelResult } = require("../out/tools/evidence");
const { parse } = require("../out/language/parser");
const { execute } = require("../out/tools/process");
const good = require("./fixtures/accepted.json"),
    hole = require("./fixtures/hole.json");
function read(d, code = 0) {
    return anttResult({ code, err: "", out: JSON.stringify(d) }, d.file, false);
}
test("kernel acceptance cannot override inconsistent trust or cached/deferred declarations", () => {
    for (const mutate of [
        (d) => (d.trust.assumed = ["oracle"]),
        (d) => (d.trust.native_extensions = ["untrusted"]),
        (d) => (d.declarations[0].clauses_unconfirmed = true),
        (d) => (d.declarations[0].depends_on_holes = ["unresolved"]),
        (d) => (d.declarations[0].reused = true),
        (d) => (d.reused_declarations = 1),
    ]) {
        const d = structuredClone(good);
        mutate(d);
        assert.equal(read(d).state, "Unverified");
    }
});
test("report renders exact checker span and protects webview against markup injection", () => {
    const result = read(hole, 1),
        goal = result.items.find((x) => x.kind === "goal");
    assert.equal(goal.endColumn, 21);
    const s = {
        result,
        scope: "Lib.antt",
        code: 1,
        tool: "AnTT",
        report: JSON.stringify(hole),
    };
    assert.match(reportSvg(s), /LINE 3 .*COL 16/);
    assert.match(reportSvg(s), /goal · A : Type 0, x : A ⊢ A/);
    goal.message = "<script>evil()</script>";
    const html = reportHtml(s);
    assert(html.includes("&lt;script&gt;"));
    assert(!html.includes("<script>"));
    assert(!html.includes("https://"));
    assert.match(html, /default-src 'none'/);
    assert(!reportHtml().includes("Verified"));
});
test("block-local declarations and protected source spans", () => {
    const text = 'fn a() { let local = "hidden"; /* comment */ } fn b() { }';
    const m = parse(text, "rattle");
    assert.equal(
        m.tokens[m.symbols.find((x) => x.name === "let" || x.name === "local").scopeEnd].s,
        "}",
    );
    assert.equal(m.trivia.length, 2);
});
test("conflicting or unsuccessful build events never provide a successful verdict", () => {
    const id = { label: "//:program", configuration: { id: "a" } };
    const action = (type) => ({
        id: { actionCompleted: { ...id, primaryOutput: type } },
        action: {
            type: "Rattle" + type,
            success: true,
            commandLine: [
                "rattle",
                type.toLowerCase(),
                "--crate-name",
                "program",
                "--output",
                type,
                type === "Verdict" ? "Theorem" : "main.rt",
            ],
        },
    });
    const finish = { finished: { exitCode: { name: "SUCCESS" } } };
    const ev = [
        action("Theorem"),
        action("Verdict"),
        { id: { targetCompleted: id }, completed: { success: true } },
        finish,
    ];
    const check = (e) =>
        bazelResult(
            { code: 0, err: "", out: "" },
            id.label,
            e.map((x) => JSON.stringify(x)).join("\n"),
            true,
        ).state;
    assert.equal(check(ev), "Verified");
    for (const x of [
        finish,
        action("Typing"),
        { finished: { exitCode: { name: "FAILURE" } } },
        { id: { actionCompleted: id }, action: { success: false } },
    ])
        assert.equal(check([...ev, x]), "Unverified");
});
test(
    "process ignoring graceful cancellation is force-terminated within bound",
    { timeout: 5000 },
    async () => {
        const abort = new AbortController();
        const outcome = await execute(
            {
                exe: process.execPath,
                cwd: process.cwd(),
                args: [
                    "-e",
                    'process.on("SIGTERM",()=>{});console.log("ready");setInterval(()=>{},500)',
                ],
            },
            4000,
            abort.signal,
            () => abort.abort(),
        );
        assert.equal(outcome.stopped, "Cancelled");
    },
);
