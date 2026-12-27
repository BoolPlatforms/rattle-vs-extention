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
*{box-sizing:border-box}
body{margin:auto;max-width:980px;padding:32px 5%;font:var(--vscode-font-size,15px)/1.55 var(--vscode-font-family,system-ui);background:var(--vscode-editor-background,#14171c);color:var(--vscode-foreground,#edf0f4)}
header,section{border:1px solid var(--vscode-contrastBorder,var(--vscode-panel-border,#38404b));border-radius:14px;padding:clamp(14px,3vw,28px);margin-bottom:16px}
header{background:linear-gradient(115deg,#ff762018,transparent 70%);display:flex;align-items:center;gap:20px;flex-wrap:wrap}
header img{width:74px}header div{flex:1;min-width:min(100%,210px)}
h1,h2,p,figure{margin:0 0 12px}h1{font-size:2em;line-height:1.15;letter-spacing:-.04em;margin:4px 0}
h2{font-size:1.35em}small,figcaption{color:var(--vscode-descriptionForeground,#bfc7d1)}
b{font-size:.8em;letter-spacing:.13em;text-transform:uppercase;color:var(--vscode-textLink-foreground,#ffac72)}
a,label,summary{cursor:pointer}a,label{display:inline-block;padding:8px 14px;border-radius:6px;margin:4px 6px 4px 0;text-decoration:none;background:var(--vscode-button-secondaryBackground,#303844);color:var(--vscode-button-secondaryForeground,#fff)}
a:first-of-type,label:has(:checked){background:#ff893d;color:#18120f;font-weight:600}
a:hover,label:hover,summary:hover{text-decoration:underline}a:focus-visible,label:focus-within,summary:focus-visible{outline:2px solid var(--vscode-focusBorder,#ffa260);outline-offset:3px}
summary{padding:10px 0;font-weight:600}
img{max-width:100%;border-radius:8px}
fieldset{border:0;margin:0;padding:0;min-width:0}legend{padding:0}
input{accent-color:#222;margin:0 6px 0 0}
pre{overflow:auto;background:var(--vscode-textCodeBlock-background,#0b0e13);padding:16px;border-radius:8px}
strong{color:var(--vscode-textLink-foreground,#ffab6d)}
fieldset:has(#fix:checked) .hole,fieldset:has(#start:checked) .answer{display:none}
</style></head><body>
<header><img alt="" src="${logo}"><div><small>Bool Platforms · ${require("../package.json").version}</small>
<h1>Rattle Language</h1>Explore a contract or solve a proof. No compiler needed for these examples.</div></header>
<section><b>01 &nbsp; Rattle</b><h2>What does this function promise?</h2>
<p>Open the example and hover over <code>ensures</code>. The function promises to return its input unchanged. Try completing <code>ke</code> to call it.</p>
<a href="command:rattle.example">Open example</a><a href="command:rattle.suggest">Try autocomplete</a>
<details><summary>Preview the editor</summary><img src="${editor}" alt="Completion and hover for keep"><p>Offscreen preview. This scratch example has no main function.</p></details></section>
<section><b>02 &nbsp; AnTT · Recorded example</b><h2>Fill the missing proof</h2>
<fieldset><legend>The function needs a value of type A. Which expression completes it?</legend>
<label><input type="radio" name="proof" id="start" checked>Leave ?goal</label>
<label><input type="radio" name="proof" id="fix">Use x</label>
<pre>identity : (A : Type 0) → A → A
identity A x = <strong class="hole">?goal</strong><strong class="answer">x</strong></pre>
<figure class="hole"><p>One goal remains. Look for a value of type A in the context below.</p><img src="${goal}" alt="Recorded goal on line 3. The context includes x of type A."></figure>
<figure class="answer"><p>The argument x already has type A. Returning it closes the goal.</p><img src="${verified}" alt="Recorded corrected example with zero remaining goals"></figure>
</fieldset><small>These are recorded AnTT reports. Switching answers never checks your files.</small></section>
<section><b>03 &nbsp; Your workspace</b><h2>Check your own code</h2>
<p>Connect to a trusted Linux x64 workspace. For AnTT, create a standalone project, edit src/Lib.antt, save and choose Rattle: Verify Project. Open the dashboard to jump to a finding.</p>
<a href="command:rattle.setup">Configure tools</a><a href="command:rattle.newProject">Create project</a><a href="command:rattle.dashboard">Proof dashboard</a><a href="command:rattle.report">Last report</a><a href="command:rattle.guide">Walkthrough</a>
<details><summary>Build a Rattle program</summary>Use Linux x64 with AVX2, Bazel and a bootstrapped compiler. From macOS use Remote SSH. Create the Rattle starter, open src/main.rt and build or run //:program. A build alone does not establish a proof.</details></section>
</body></html>`;
}
module.exports = { images, details, vsixDetails, visualGuideHtml };
