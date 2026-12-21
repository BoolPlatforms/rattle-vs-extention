// Render the exact report vector used by the webview. Requires an installed AnTT and Inkscape.
const fs = require("node:fs"),
    os = require("node:os"),
    path = require("node:path"),
    { execFileSync, spawnSync } = require("node:child_process");
const { createProject } = require("../out/tools/project");
const { anttResult } = require("../out/tools/evidence");
const { reportSvg } = require("../out/ui/report");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "rattle-preview-"));
const bin = process.env.ANTT_BIN;
if (!bin || !path.isAbsolute(bin)) throw Error("Set ANTT_BIN to an installed checker");
try {
    const cwd = createProject(temp, "demo"),
        file = path.join(cwd, "src/Lib.antt");
    for (const mode of ["verified", "goal"]) {
        if (mode === "goal")
            fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace(" = x\n", " = ?goal\n"));
        const r = spawnSync(bin, ["report", "--no-cache", file], {
            cwd,
            encoding: "utf8",
        });
        if (r.error) throw r.error;
        const result = anttResult({ out: r.stdout, code: r.status, err: r.stderr }, file, false);
        if (
            result.state !== (mode === "verified" ? "Verified" : "Failed") ||
            (mode === "goal" && !result.items.some((i) => i.kind === "goal"))
        )
            throw Error("Unexpected checker result");
        const svg = reportSvg({
            result,
            scope: file,
            tool: "AnTT",
            code: r.status,
            report: r.stdout,
        });
        const output = path.resolve("docs", mode + ".png");
        const source = path.join(temp, mode + ".svg");
        if (process.env.REPORT_DIR) {
            fs.writeFileSync(path.join(process.env.REPORT_DIR, mode + ".json"), r.stdout);
            fs.writeFileSync(path.join(process.env.REPORT_DIR, mode + ".svg"), svg);
        }
        fs.writeFileSync(source, svg);
        execFileSync("inkscape", [
            source,
            "--export-type=png",
            "--export-filename=" + output,
            "--export-width=1344",
        ]);
        console.log(mode, r.status, result.state);
    }
} finally {
    fs.rmSync(temp, { recursive: true, force: true });
}
