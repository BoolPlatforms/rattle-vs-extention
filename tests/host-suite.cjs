const assert = require("node:assert/strict"),
    v = require("vscode"),
    path = require("node:path");
const manifest = require("../package.json");
exports.run = async () => {
    const ext = v.extensions.getExtension(manifest.publisher + "." + manifest.name);
    assert(ext);
    const start = performance.now();
    await ext.activate();
    assert(ext.isActive);
    console.log(
        JSON.stringify({
            extension: ext.id,
            version: ext.packageJSON.version,
            host: v.version,
            remote: v.env.remoteName ?? "local",
            activationMs: performance.now() - start,
        }),
    );
    assert.equal(ext.packageJSON.version, "0.1.0");
    for (const [file, language] of [
        ["separate.rt", "rattle"],
        ["Lib.antt", "antt"],
    ]) {
        const doc = await v.workspace.openTextDocument(path.join(__dirname, "fixtures", file));
        assert.equal(doc.languageId, language);
        await v.window.showTextDocument(doc);
        const result = await v.commands.executeCommand(
            "vscode.executeDocumentSymbolProvider",
            doc.uri,
        );
        assert(result?.length);
        const pos = doc.positionAt(
            doc.getText().indexOf(language === "rattle" ? "ensures" : "larger") + 1,
        );
        const hover = await v.commands.executeCommand("vscode.executeHoverProvider", doc.uri, pos);
        assert(hover?.length);
        await v.commands.executeCommand("rattle.dashboard");
    }
    const commands = await v.commands.getCommands(true);
    for (const c of ext.packageJSON.contributes.commands) assert(commands.includes(c.command));
    await v.commands.executeCommand("rattle.report");
    const reportOpen = () =>
        v.window.tabGroups.all.some((group) =>
            group.tabs.some((tab) => tab.label === "Rattle · Proof report"),
        );
    for (let n = 0; n < 50 && !reportOpen(); n++)
        await new Promise((resolve) => setTimeout(resolve, 100));
    assert(reportOpen());
};
