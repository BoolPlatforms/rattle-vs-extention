// Use trusted packaged assets for the offline guide and a tagged repository for public Markdown.
const fs = require("node:fs");
const images = ["media/icon.png", "docs/editor.png", "docs/goal.png", "docs/verified.png"];
function details(manifest) {
    const repository = manifest.repository?.url?.replace(/\.git$/, "");
    if (manifest.repository && !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(repository || ""))
        throw Error("Use the confirmed HTTPS GitHub repository URL.");
    let md = fs.readFileSync("README.md", "utf8");
    for (const name of images) {
        if (md.split(name).length !== 2) throw Error("Missing or repeated image " + name);
        const data = fs.readFileSync(name);
        if (!data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")))
            throw Error("Expected PNG");
        if (!repository) md = md.replace(name, "data:image/png;base64," + data.toString("base64"));
    }
    return md;
}

// VS Code can strip data: sources from an installed extension's Details page.
// Keep inline PNGs inside our own restricted guide and avoid empty image slots.
function vsixDetails(manifest) {
    const source = details(manifest);
    if (manifest.repository) return source;
    const example = [
        "```rattle",
        "fn keep(x: u8) -> u8",
        "    ensures { result ≡ x }",
        "{",
        "    x",
        "}",
        "```",
    ].join("\n");
    return (
        source
            .split("\n")
            .map((line) => {
                if (line.startsWith("![Highlighted Rattle")) return example;
                if (
                    line.startsWith("<img ") ||
                    line.startsWith("![") ||
                    line.startsWith("*Offscreen") ||
                    line.startsWith("*Both proof panels")
                )
                    return "";
                return line;
            })
            .join("\n")
            .replace(/\n{3,}/g, "\n\n")
            .trim() + "\n"
    );
}

function visualGuideHtml() {
    const png = details({}).match(/data:image\/png;base64,[a-zA-Z0-9+/=]+/g);
    if (png?.length !== images.length) throw Error("Missing visual guide image");
    const [logo, editor, goal, verified] = png;
    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
body{max-width:840px;margin:auto;padding:28px 5% 52px;line-height:1.6;font:var(--vscode-font-size) var(--vscode-font-family);color:var(--vscode-foreground);background:var(--vscode-editor-background)}
header{display:flex;align-items:center;gap:16px}header img{width:72px;height:72px}
h1{font-size:1.95rem;line-height:1.2;margin:0 0 4px}h2{font-size:1.35rem;margin:30px 0 8px}
p{max-width:75ch;line-height:1.55}small,figcaption{color:var(--vscode-descriptionForeground);line-height:1.5}
figure{margin:20px 0}figure img{display:block;width:100%;height:auto;margin:0 0 8px}
a{display:inline-block;padding:7px 12px;margin:3px 6px 3px 0;border-radius:4px;background:var(--vscode-button-background);color:var(--vscode-button-foreground);text-decoration:none}
a:hover{background:var(--vscode-button-hoverBackground);color:var(--vscode-button-foreground)}a:focus-visible{outline:2px solid var(--vscode-focusBorder);outline-offset:2px}
code{font-family:var(--vscode-editor-font-family);background:var(--vscode-textCodeBlock-background);padding:1px 4px}
</style></head><body>
<header><img alt="" src="${logo}"><div><h1>Rattle Language</h1><small>Bool Platforms · 0.1.0</small></div></header>
<h2>Read your first contract</h2>
<p>Open a scratch file. Hover over <code>ensures</code> and jump from the call to <code>keep</code> to its definition. In the autocomplete exercise, select <code>keep</code> after <code>ke</code>.</p>
<a href="command:rattle.example">Open example</a><a href="command:rattle.suggest">Try autocomplete</a>
<figure><img src="${editor}" alt="The keep function, its completion, signature and postcondition"><figcaption>Offscreen preview from the grammar and language server. This example has no main function.</figcaption></figure>
<h2>Find the compiler</h2>
<p>The editor works on its own. To compile, connect to a trusted Linux x64 workspace with AVX2 and a bootstrapped Rattle toolchain. On macOS use Remote SSH. Select the tools icon in the editor to inspect paths.</p>
<p>Choose Create Project and select the Rattle starter. Open <code>src/main.rt</code>. Build or run <code>//:program</code> with Bazel. A successful build alone does not prove a contract.</p>
<a href="command:rattle.setup">Configure toolchain</a><a href="command:rattle.guide">Open walkthrough</a>
<h2>Read a proof report</h2>
<p>In an AnTT standalone project, replace the final <code>x</code> in <code>src/Lib.antt</code> with <code>?goal</code>. Save and verify the project. Select the finding in Verification to locate the goal.</p>
<figure><img src="${goal}" alt="One unresolved goal in Lib.antt"><figcaption>Recorded AnTT example · unresolved goal on line 3</figcaption></figure>
<p>The goal needs a value of type <code>A</code>. The context already contains <code>x</code> of that type. Restore it, save and verify again.</p>
<figure><img src="${verified}" alt="Corrected starter with zero goals"><figcaption>Recorded AnTT example · offscreen proof report for the corrected starter. Use Open Proof Report for your own result.</figcaption></figure>
</body></html>`;
}
module.exports = { images, details, vsixDetails, visualGuideHtml };
