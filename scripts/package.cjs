// Pin archive ordering, time zone and timestamps independently of checkout times.
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const manifest = require("../package.json");
if (manifest.version !== "0.1.0") throw Error("This workflow only packages 0.1.0");
const cli = path.resolve("node_modules/@vscode/vsce/vsce");
const fs = require("node:fs");
const { vsixDetails } = require("./details.cjs");
fs.mkdirSync("dist", { recursive: true });
fs.writeFileSync("dist/details.md", vsixDetails(manifest));
const run = spawnSync(
    process.execPath,
    [
        cli,
        "package",
        "--no-dependencies",
        "--readme-path",
        "dist/details.md",
        ...(manifest.repository
            ? ["--githubBranch", "main"]
            : ["--allow-missing-repository", "--no-rewrite-relative-links"]),
        "--out",
        "rattle-language-0.1.0.vsix",
    ],
    {
        stdio: "inherit",
        env: {
            ...process.env,
            SOURCE_DATE_EPOCH: String(Date.UTC(2026, 11, 19) / 1000),
            TZ: "UTC",
            LC_ALL: "C.UTF-8",
        },
    },
);
if (run.error) throw run.error;
process.exitCode = run.status ?? 1;
