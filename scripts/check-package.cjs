const fs = require("node:fs"),
    crypto = require("node:crypto"),
    assert = require("node:assert/strict");
const yauzl = require("yauzl-promise");
const p = require("../package.json");
const filename = "rattle-language-0.1.0.vsix";
async function verify() {
    assert.equal(p.version, "0.1.0");
    const zip = await yauzl.open(filename);
    const entries = new Map();
    try {
        for await (const e of zip) {
            assert(!entries.has(e.filename), "Duplicate entry " + e.filename);
            const chunks = [];
            for await (const chunk of await e.openReadStream()) chunks.push(chunk);
            entries.set(e.filename, Buffer.concat(chunks));
        }
    } finally {
        await zip.close();
    }
    const runtime = [
        "dist/server.js",
        "dist/guide.html",
        "dist/extension.js",
        "dist/THIRD_PARTY.txt",
        "media/icon.png",
        "media/activity.svg",
        "media/rattle.svg",
        "media/antt.svg",
        "docs/build.md",
        "docs/editor.png",
        "docs/goal.png",
        "docs/verified.png",
        "docs/read.md",
        "docs/tools.md",
        "docs/create.md",
        "docs/proof.md",
    ];
    for (const lang of ["rattle", "antt"])
        runtime.push(
            lang + "-configuration.json",
            "snippets/" + lang + ".json",
            "syntaxes/" + lang + ".tmLanguage.json",
        );
    const paths = [
        "[Content_Types].xml",
        "extension.vsixmanifest",
        ...["package.json", "NOTICE", "LICENSE.txt", "readme.md", "changelog.md", ...runtime].map(
            (f) => "extension/" + f,
        ),
    ];
    assert.deepEqual([...entries.keys()].sort(), paths.sort());
    for (const f of runtime)
        assert(entries.get("extension/" + f).equals(fs.readFileSync(f)), f + " differs from build");
    const pkg = JSON.parse(entries.get("extension/package.json"));
    for (const k of [
        "author",
        "displayName",
        "description",
        "icon",
        "publisher",
        "name",
        "version",
        "main",
        "engines",
        "contributes",
        "capabilities",
    ])
        assert.deepEqual(pkg[k], p[k]);
    assert(entries.get("extension.vsixmanifest").includes('Version="0.1.0"'));
    assert.equal(pkg.publisher, "RattleLanguage");
    assert(entries.get("extension.vsixmanifest").includes('Publisher="RattleLanguage"'));
    const readme = entries.get("extension/readme.md").toString("utf8");
    const { images } = require("./details.cjs");
    const repo = p.repository?.url.replace(/\.git$/, "");
    for (const image of images) {
        const data = entries.get("extension/" + image);
        assert(data?.length > 1000 && data.equals(fs.readFileSync(image)));
        const guide = entries.get("extension/dist/guide.html").toString("utf8");
        assert(
            guide.includes("data:image/png;base64," + data.toString("base64")),
            "Missing offline image " + image,
        );
        if (repo) assert(readme.includes(repo + "/raw/main/" + image));
    }
    if (!repo) {
        assert.doesNotMatch(readme, /<img|!\[|data:image/i);
        assert.match(readme, /Open Visual Guide/);
        assert.match(readme, /fn keep/);
    }
    for (const tour of pkg.contributes.walkthroughs)
        for (const step of tour.steps)
            assert(entries.has("extension/" + (step.media.image || step.media.markdown)));
    const sha = crypto.createHash("sha256").update(fs.readFileSync(filename)).digest("hex");
    console.log(
        JSON.stringify({
            file: filename,
            extension: p.publisher + "." + p.name,
            version: p.version,
            sha256: sha,
            entries: paths.length,
            commands: p.contributes.commands.length,
        }),
    );
}
verify().catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
