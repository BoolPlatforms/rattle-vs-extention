const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"),
    Module = require("node:module");
const manifest = require("../package.json");
const { images, details } = require("../scripts/details.cjs");
const { example, callOffset } = require("../out/example");

test("the walkthrough references packaged media and registered commands", () => {
    const { commands, walkthroughs } = manifest.contributes;
    const ids = new Set(commands.map((c) => c.command));
    const actions = new Set();
    const steps = walkthroughs[0].steps;
    assert.equal(new Set(steps.map((s) => s.id)).size, steps.length);
    for (const step of steps) {
        const file = step.media.markdown || step.media.image;
        assert(fs.statSync(file).size > 0);
        assert(
            fs
                .readFileSync(".vscodeignore", "utf8")
                .split(/\r?\n/)
                .includes("!" + file),
        );
        if (step.media.image) assert(step.media.altText);
        const links = [...step.description.matchAll(/\(command:([\w.]+)\)/g)].map((m) => m[1]);
        assert(links.length);
        for (const link of links) {
            assert(ids.has(link), link);
            actions.add(link);
        }
        for (const event of step.completionEvents)
            assert(links.includes(event.replace(/^onCommand:/, "")));
    }
    for (const name of [
        "example",
        "suggest",
        "newProject",
        "tools",
        "setup",
        "build",
        "run",
        "verifyProject",
        "report",
        "dashboard",
    ])
        assert(actions.has("rattle." + name));
});

test("display credit and all four PNGs survive local and repository packaging modes", () => {
    assert.equal(manifest.author, "Bool Platforms");
    assert.equal(manifest.displayName, "Rattle Language");
    assert.equal(manifest.version, "0.1.0");
    const local = details({}),
        publicSource = details({
            repository: { url: "https://github.com/owner/repo.git" },
        });
    assert.equal(images.length, 4);
    for (const asset of images) {
        assert(
            local.includes("data:image/png;base64," + fs.readFileSync(asset).toString("base64")),
        );
        assert(publicSource.includes(asset));
    }
    assert(!publicSource.includes("data:image/"));
    assert.throws(() => details({ repository: { url: "http://localhost/test" } }));
    for (const id of ["rattle", "antt", "activity"])
        assert.doesNotMatch(
            fs.readFileSync("media/" + id + ".svg", "utf8"),
            /<(?:text|script|image|foreignObject)\b|href=/i,
        );
});

function onboarding(t, api) {
    const original = Module._load;
    Module._load = function (id, ...rest) {
        return id === "vscode" ? api : original.call(this, id, ...rest);
    };
    for (const name of ["../out/onboarding", "../out/config"])
        delete require.cache[require.resolve(name)];
    t.after(() => {
        Module._load = original;
    });
    return require("../out/onboarding");
}

test("example and completion open only scratch buffers and position the cursor after ke", async (t) => {
    const calls = [],
        documents = [];
    const editor = {};
    const api = {
        Selection: class {
            constructor(a, b) {
                this.anchor = a;
                this.active = b;
            }
        },
        workspace: {
            isTrusted: false,
            openTextDocument(opt) {
                documents.push(opt);
                return { positionAt: (i) => i };
            },
        },
        window: { activeTextEditor: editor, showTextDocument: () => editor },
        commands: { executeCommand: (name) => calls.push(name) },
    };
    const { openExample } = onboarding(t, api);
    await openExample(false);
    assert.deepEqual(documents[0], { language: "rattle", content: example });
    assert.equal(calls.length, 0);
    await openExample(true);
    assert.equal(editor.selection.active, callOffset + 2);
    assert.equal(documents[1].content.slice(callOffset, callOffset + 5), "ke(7)");
    assert.deepEqual(calls, ["editor.action.triggerSuggest"]);
    api.window.activeTextEditor = {};
    await openExample(true);
    assert.equal(calls.length, 1);
});

test("configure picker detects paths without execution and opens only the chosen setting", async (t) => {
    const calls = [];
    let select = false;
    const api = {
        workspace: {
            isTrusted: false,
            workspaceFolders: [],
            getConfiguration: () => ({
                get: (name) => (name === "anttPath" ? process.execPath : "relative"),
            }),
        },
        window: {
            showQuickPick: (items, options) => {
                assert.equal(items.length, 4);
                const item = items.find((x) => x.id === "antt");
                assert.equal(item.description, process.execPath);
                assert.equal(items.find((x) => x.id === "bazel").description, "Path missing");
                return select ? item : undefined;
            },
        },
        commands: { executeCommand: (...args) => calls.push(args) },
    };
    const { setup } = onboarding(t, api);
    await setup();
    assert.equal(calls.length, 0);
    select = true;
    await setup();
    assert.deepEqual(calls, [["workbench.action.openSettings", "@id:rattle.anttPath"]]);
});
