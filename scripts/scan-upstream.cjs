// Structural regression only. Operates on an already available upstream source tree.
const { parse } = require("../out/language/parser");
const fs = require("node:fs"),
    path = require("node:path");
const root = process.argv[2];
if (!root) throw Error("Pass the directory with rattle/ and antt/. Run npm test first.");
for (const [dir, language, ext] of [
    ["rattle/examples", "rattle", ".rt"],
    ["rattle/compiler/syntax/src", "rattle", ".rt"],
    ["rattle/library/core/src", "rattle", ".rt"],
    ["antt/fixtures/surface/accept", "antt", ".antt"],
]) {
    const base = path.join(root, dir),
        result = { dir, files: 0, symbols: 0, markers: 0, warnings: [] };
    for (const x of fs.readdirSync(base, { recursive: true }).sort()) {
        if (!x.endsWith(ext)) continue;
        const m = parse(fs.readFileSync(path.join(base, x), "utf8"), language);
        result.files++;
        result.symbols += m.symbols.length;
        result.markers += m.markers.length;
        if (m.issues.length) result.warnings.push({ file: x, issues: m.issues });
    }
    console.log(JSON.stringify(result));
    if (!result.files || result.warnings.length) process.exitCode = 1;
}
