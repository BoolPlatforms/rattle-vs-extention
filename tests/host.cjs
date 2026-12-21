if (!process.env.VSCODE_PATH)
    throw Error("Set VSCODE_PATH to an installed VS Code executable. No automatic download.");
if (process.platform === "linux" && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY)
    throw Error("An accessible graphical session is required for the Extension Host test");
const { runTests } = require("@vscode/test-electron");
const path = require("node:path");
runTests({
    vscodeExecutablePath: process.env.VSCODE_PATH,
    extensionDevelopmentPath: path.resolve(__dirname, ".."),
    extensionTestsPath: path.resolve(__dirname, "host-suite.cjs"),
    launchArgs: ["--disable-extensions", "--disable-gpu", "--skip-welcome"],
}).catch((e) => {
    console.error(e);
    process.exitCode = 1;
});
