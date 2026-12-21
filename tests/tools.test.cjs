const test = require("node:test"),
    assert = require("node:assert/strict"),
    fs = require("node:fs"),
    path = require("node:path"),
    os = require("node:os");
const { execute, validLabel, findTool, platformAllowed } = require("../out/tools/process");
const { argumentsFor, createProject, nearest } = require("../out/tools/project");
const { anttResult, bazelResult, rattleFindings } = require("../out/tools/evidence");
const temp = (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rattle-test-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
};
const run = (args, ms, signal = new AbortController().signal) =>
    execute({ exe: process.execPath, args, cwd: process.cwd() }, ms, signal);
test("executes literal arguments without a shell", async () => {
    const arg = "hello $(exit 2); && *";
    const r = await run(["-e", "console.log(process.argv[1])", arg], 3000);
    assert.equal(r.code, 0);
    assert.equal(r.out.trim(), arg);
});
test("timeout terminates process group", async () => {
    assert.equal((await run(["-e", "setInterval(()=>{},1000)"], 100)).stopped, "Timed out");
});
test("abort before and during execution", async () => {
    const c = new AbortController();
    const task = run(["-e", "setInterval(()=>{},1000)"], 5000, c.signal);
    setTimeout(() => c.abort(), 75);
    assert.equal((await task).stopped, "Cancelled");
    assert.equal((await run([], 500, c.signal)).stopped, "Cancelled");
});
test("tool discovery ignores workspace PATH and relative paths, supports explicit path", (t) => {
    const dir = temp(t),
        file = path.join(dir, "antt");
    fs.symlinkSync(process.execPath, file);
    assert.equal(findTool("antt", "", [dir], dir), undefined);
    assert.equal(findTool("antt", "", [], "."), undefined);
    assert.equal(findTool("antt", file, [dir]), file);
    assert.equal(findTool("antt", "./antt", []), undefined);
    assert(!platformAllowed("darwin", "x64"));
    assert(!platformAllowed("linux", "arm64"));
    assert(platformAllowed("linux", "x64"));
});
test("Bazel labels and exact upstream actions", () => {
    for (const bad of ["--help", "//...", "//foo:bar;sh", "//:x y", "//../:x", "//:all", "//:x\n"])
        assert(!validLabel(bad));
    assert.deepEqual(argumentsFor("goals", "//a:b"), ["run", "//a:b.dev"]);
    assert.deepEqual(argumentsFor("verify", "//:program", "/tmp/e"), [
        "build",
        "--build_event_publish_all_actions",
        "--build_event_json_file=/tmp/e",
        "//:program",
    ]);
    assert.deepEqual(argumentsFor("format", "/tmp/f.rt"), [
        "run",
        "//tools/format/cli:rattle_format",
        "--",
        "/tmp/f.rt",
    ]);
    assert.deepEqual(argumentsFor("fmt", "/a.antt"), ["fmt", "--stdout", "/a.antt"]);
    for (const cmd of ["build", "run", "test"])
        assert.deepEqual(argumentsFor(cmd, "//x:y"), [cmd, "//x:y"]);
});
test("wizard creates both templates without overwriting an existing folder", (t) => {
    const dir = temp(t),
        demo = createProject(dir, "demo"),
        pkg = createProject(dir, "hello", "/tool/rattle");
    assert.equal(nearest(path.join(demo, "src"), dir, ["antt-project.json"]), demo);
    assert(fs.readFileSync(path.join(pkg, "BUILD.bazel"), "utf8").includes("rattle_binary"));
    assert.throws(() => createProject(dir, "demo"));
    assert.throws(() => createProject(dir, "../etc"));
});
test("Rattle compiler excerpt navigation, open goals, assumptions", () => {
    const x = rattleFindings(
        "error: failed\n  --> src/main.rt:5:2\n    goal something : T\naxiom A",
    );
    assert.equal(x[0].message, "failed");
    assert.equal(x[0].line, 5);
    assert.equal(x[1].file, "src/main.rt");
    assert.equal(x[2].kind, "assumption");
});
const success = { code: 0, out: "", err: "" };
test("Bazel fixture requires exact fresh theorem, verdict, configuration, completion and successful exit", () => {
    const id = { label: "//:program", configuration: { id: "a" } };
    const action = (type) => ({
        id: { actionCompleted: { ...id, primaryOutput: "app." + type } },
        action: {
            type: "Rattle" + type,
            success: true,
            commandLine: [
                "bin/rattle",
                type.toLowerCase(),
                "--crate-name",
                "program",
                "--output",
                "app." + type,
                type === "Verdict" ? "app.Theorem" : "main.rt",
            ],
        },
    });
    const events = [
        action("Theorem"),
        action("Verdict"),
        { id: { targetCompleted: id }, completed: { success: true } },
        { finished: { exitCode: { name: "SUCCESS" } } },
    ];
    const check = (ev, r = success) =>
        bazelResult(r, id.label, ev.map((x) => JSON.stringify(x)).join("\n"), true).state;
    assert.equal(check(events), "Verified");
    for (const x of events) assert.equal(check(events.filter((v) => v !== x)), "Unverified");
    assert.equal(check(events, { ...success, code: 1 }), "Failed");
    assert.equal(check(events, { ...success, stopped: "Cancelled" }), "Unverified");
    assert.equal(
        check(
            events.slice(0, 1).concat(
                [
                    {
                        ...events[1],
                        id: { actionCompleted: { ...id, label: "//other:b" } },
                    },
                ],
                events.slice(2),
            ),
        ),
        "Unverified",
    );
    events[0].action.commandLine.push("--unproved-module");
    assert.equal(check(events), "Unverified");
    assert.equal(bazelResult(success, id.label, "", false).state, "Unverified");
});
test("malformed, unrelated, hole and partial AnTT evidence cannot verify", () => {
    for (const content of [
        "",
        "{}",
        "null",
        '{"verdict":"accepted"}',
        JSON.stringify({
            verdict: "accepted:with-holes",
            file: "/a",
            modules: [],
            antt: { kernel_build: "x" },
        }),
    ]) {
        assert.notEqual(anttResult({ ...success, out: content }, "/a", false).state, "Verified");
    }
});
test(
    "real AnTT checker: file, project, formatter, hole, scope error and stale report",
    { skip: !process.env.ANTT_BIN },
    async (t) => {
        const cwd = createProject(temp(t), "demo"),
            file = path.join(cwd, "src/Lib.antt");
        const call = (f, action = "report") =>
            execute(
                { exe: process.env.ANTT_BIN, args: argumentsFor(action, f), cwd },
                30000,
                new AbortController().signal,
            );
        const good = await call(file);
        assert.equal(anttResult(good, file, false).state, "Verified");
        assert.equal(anttResult(good, file + "2", false).state, "Unverified");
        assert.equal(anttResult({ ...good, code: 2 }, file, false).state, "Unverified");
        assert.equal(anttResult(await call(cwd), cwd, true).state, "Verified");
        assert.match((await call(file, "fmt")).out, /identity A x = x/);
        const src = fs.readFileSync(file, "utf8");
        for (const [value, kind] of [
            ["?goal", "goal"],
            ["missing", "error"],
        ]) {
            fs.writeFileSync(file, src.replace(" = x", " = " + value));
            for (const f of [file, cwd]) {
                const res = anttResult(await call(f), f, f === cwd);
                assert.equal(res.state, "Failed");
                assert(res.items.some((x) => x.kind === kind && x.line > 0));
            }
        }
    },
);
