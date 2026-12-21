// Explicit, opt-in acceptance against an already bootstrapped, trusted upstream checkout.
const fs = require("node:fs"),
    os = require("node:os"),
    path = require("node:path"),
    assert = require("node:assert/strict");
const { execute, platformAllowed } = require("../out/tools/process");
const { bazelResult } = require("../out/tools/evidence");
const { argumentsFor, createProject } = require("../out/tools/project");
async function run() {
    assert(platformAllowed(), "A Linux x64 extension host is required");
    assert.equal(
        process.env.RATTLE_TRUSTED_BUILD,
        "yes",
        "Select a trusted local checkout and explicitly allow its build rules",
    );
    const cwd = process.env.RATTLE_ROOT,
        bazel = process.env.BAZEL_BIN;
    for (const p of [cwd, bazel])
        assert(p && path.isAbsolute(p), "Set absolute RATTLE_ROOT and BAZEL_BIN");
    const compiler = path.join(cwd, "build", "rattle");
    for (const exe of [compiler, bazel]) fs.accessSync(exe, fs.constants.X_OK);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rattle-qualification-"));
    const abort = new AbortController();
    process.once("SIGINT", () => abort.abort());
    async function call(exe, args, where = cwd) {
        const r = await execute({ exe, args, cwd: where }, 3600000, abort.signal, (s) =>
            process.stderr.write(s),
        );
        console.log(
            JSON.stringify({
                program: path.basename(exe),
                action: args[0],
                code: r.code,
                stopped: r.stopped,
            }),
        );
        assert(!r.stopped);
        return r;
    }
    try {
        const usage = await call(compiler, ["build", "--help"]);
        assert.match(usage.err + usage.out, /usage: rattle STEP/);
        const demo = createProject(dir, "hello", cwd),
            label = "//:program",
            events = path.join(dir, "events.json");
        const build = await call(bazel, argumentsFor("verify", label, events), demo);
        assert.equal(build.code, 0);
        const verdict = bazelResult(build, label, fs.readFileSync(events, "utf8"), true);
        console.log(JSON.stringify(verdict));
        assert.equal(
            verdict.state,
            "Verified",
            "Fresh matching proof actions required. Check the event schema or cached actions.",
        );
        for (const action of ["goals", "run"])
            assert.equal((await call(bazel, argumentsFor(action, label), demo)).code, 0);
        assert.equal(
            (await call(bazel, argumentsFor("test", "//tests/runner/stack:stack_test"))).code,
            0,
        );
        const file = path.join(dir, "format.rt");
        fs.writeFileSync(file, "fn main(  ) {  }\n");
        assert.equal((await call(bazel, argumentsFor("format", file))).code, 0);
        assert.match(fs.readFileSync(file, "utf8"), /fn main\(\)/);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}
run().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
