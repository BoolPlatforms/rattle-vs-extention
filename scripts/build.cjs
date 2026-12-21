const fs = require("node:fs"),
    path = require("node:path");
const build = require("esbuild").buildSync({
    entryPoints: ["src/extension.ts", "src/server.ts"],
    bundle: true,
    platform: "node",
    target: "node20",
    external: ["vscode"],
    outdir: "dist",
    metafile: true,
    minify: true,
    legalComments: "eof",
});
const packages = new Set(
    Object.keys(build.metafile.inputs)
        .filter((x) => x.startsWith("node_modules/"))
        .map((x) => x.split("/")[1]),
);
const notices = [...packages].sort().map((name) => {
    const dir = "node_modules/" + name,
        p = JSON.parse(fs.readFileSync(path.join(dir, "package.json")));
    const license = fs.readdirSync(dir).find((f) => /^licen[sc]e(\..*)?$/i.test(f));
    if (!license) throw Error("Missing license: " + name);
    return name + " " + p.version + "\n" + fs.readFileSync(path.join(dir, license), "utf8");
});
fs.writeFileSync("dist/THIRD_PARTY.txt", notices.join("\n\n"));
fs.writeFileSync("dist/guide.html", require("./details.cjs").visualGuideHtml());
