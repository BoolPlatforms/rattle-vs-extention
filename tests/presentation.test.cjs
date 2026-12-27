const test = require("node:test"),
    assert = require("node:assert/strict"),
    fs = require("node:fs"),
    Module = require("node:module");
const { images, vsixDetails, visualGuideHtml } = require("../scripts/details.cjs");
const manifest = require("../package.json");
test("private Details uses portable code while GitHub keeps image links", () => {
    const local = vsixDetails({});
    assert.doesNotMatch(local, /data:image|<img|!\[|rattle-community|mint rattlesnake/i);
    assert.match(local, /result ≡ x/);
    assert.match(local, /Open Visual Guide/);
    const hosted = vsixDetails({
        repository: { url: "https://github.com/owner/project.git" },
    });
    for (const name of images) assert(hosted.includes(name));
    assert.match(local, /Bool Platforms/);
    assert.notEqual(manifest.publisher, "rattle-community");
    assert.match(manifest.publisher, /^[a-z0-9][a-z0-9-]*$/i);
});
test("transparent extension icon and three gold segments in Rattle branding", () => {
    const png = fs.readFileSync("media/icon.png");
    assert.equal(png.readUInt32BE(16), 256);
    assert.equal(png.readUInt32BE(20), 256);
    assert.equal(png[25], 6);
    const mark = fs.readFileSync("media/rattle.svg", "utf8");
    assert.equal((mark.match(/fill="#fbae13"/g) || []).length, 3);
    assert.match(mark, /fill="#fb590e"/);
    assert.doesNotMatch(mark + fs.readFileSync("media/antt.svg", "utf8"), /<rect|#09192e/);
    const { reportSvg } = require("../out/ui/report");
    const report = reportSvg({
        scope: "demo.rt",
        tool: "Bazel",
        code: null,
        result: { state: "Unverified", summary: "No check", items: [] },
    });
    assert(report.includes(mark.slice(mark.indexOf("<path"), mark.indexOf("</svg>"))));
});
test("offline guide isolates images and actions from workspace content", async (t) => {
    const html = visualGuideHtml();
    assert.doesNotMatch(html, /<script|https?:|file:|<iframe/i);
    assert.match(html, /default-src 'none'; img-src data:/);
    const encoded = [...html.matchAll(/src="data:image\/png;base64,([^"]+)"/g)];
    assert.equal(encoded.length, 4);
    images.forEach((name, i) =>
        assert(Buffer.from(encoded[i][1], "base64").equals(fs.readFileSync(name))),
    );
    const original = Module._load;
    let options,
        created = 0,
        reveals = 0,
        disposed;
    const panel = {
        webview: {},
        onDidDispose: (f) => {
            disposed = f;
        },
        reveal: () => reveals++,
        dispose: () => disposed(),
    };
    const api = {
        ViewColumn: { Active: -1 },
        window: {
            createWebviewPanel: (id, title, col, opts) => {
                created++;
                options = opts;
                return panel;
            },
        },
    };
    Module._load = function (id, ...args) {
        return id === "vscode" ? api : original.call(this, id, ...args);
    };
    t.after(() => {
        Module._load = original;
    });
    const context = { subscriptions: [], asAbsolutePath: (x) => x };
    const open = require("../out/ui/guide").visualGuide(context);
    await open();
    await open();
    assert.equal(created, 1);
    assert.equal(reveals, 1);
    assert.equal(panel.webview.html, html);
    assert.equal(options.enableScripts, false);
    assert.deepEqual(options.localResourceRoots, []);
    const commands = [...html.matchAll(/href="command:([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(commands, options.enableCommandUris);
    for (const cmd of commands)
        assert(manifest.contributes.commands.some((c) => c.command === cmd));
    assert(!commands.some((c) => /build|verify|run|test|format/i.test(c)));
    context.subscriptions[0].dispose();
    await open();
    assert.equal(created, 2);
});
test("source editor exposes setup and guide without starting a compiler", () => {
    const items = manifest.contributes.menus["editor/title"];
    assert.deepEqual(
        items.map((i) => i.command),
        ["rattle.setup", "rattle.visualGuide"],
    );
    for (const item of items) {
        assert.equal(item.when, "editorLangId == rattle || editorLangId == antt");
        assert(manifest.contributes.commands.find((c) => c.command === item.command)?.icon);
    }
});

test("proof exercise compares recorded results without executing a checker", () => {
    const html = visualGuideHtml();
    assert.match(html, /id="start" checked/);
    assert.match(html, /id="fix"/);
    assert.match(html, /Switching answers never checks your files/);
    assert.match(html, /command:rattle.dashboard/);
    assert.match(html, /command:rattle.report/);
    assert.match(
        html,
        /identity A x = <strong class="hole">\?goal<\/strong><strong class="answer">x/,
    );
});

test("Marketplace details link to the publisher website", () => {
    assert.equal(manifest.homepage, "https://www.boolplatforms.com");
    assert.ok(vsixDetails(manifest).includes("[Bool Platforms](" + manifest.homepage + ")"));
});
