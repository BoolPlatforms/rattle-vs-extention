const test = require("node:test"),
    assert = require("node:assert/strict"),
    { anttResult } = require("../out/tools/evidence");
const fs = require("node:fs"),
    path = require("node:path");
const fixture = JSON.parse(
    fs.readFileSync(path.join(__dirname, "fixtures", "accepted.json"), "utf8"),
);
function check(d) {
    return anttResult({ code: 0, out: JSON.stringify(d), err: "" }, fixture.file, false);
}
test("real report fixture and inconsistent success fields fail closed", () => {
    assert.equal(check(fixture).state, "Verified");
    for (const edit of [
        (d) => delete d.antt,
        (d) => delete d.caught,
        (d) => (d.trust.clean = false),
        (d) => (d.holes.goals = 1),
        (d) => (d.elaborated_this_run = false),
        (d) => (d.verdict = "accepted:with-axioms"),
        (d) => (d.declarations[0].assumed = true),
        (d) => (d.declarations[0].kernel_checked = false),
        (d) => (d.declarations[0].status = "has-holes"),
        (d) => (d.declarations[0].errors = [{ message: "refused" }]),
        (d) => (d.axioms = ["extra"]),
    ]) {
        const d = structuredClone(fixture);
        edit(d);
        assert.notEqual(check(d).state, "Verified");
    }
});
test("real proof context and rejection fixture locate the original term", () => {
    for (const [name, kind] of [
        ["hole", "goal"],
        ["failed", "error"],
    ]) {
        const d = require("./fixtures/" + name + ".json"),
            result = check(d);
        assert.equal(result.state, "Failed");
        const finding = result.items.find((x) => x.kind === kind);
        assert.equal(finding.line, 3);
        assert.equal(finding.column, 16);
    }
});
