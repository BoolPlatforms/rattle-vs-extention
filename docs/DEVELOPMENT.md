# Developing Rattle Language

## Build

Use Node 24 with npm. Start in the repository root. The lockfile pins build tooling and the protocol libraries. No global vsce is needed.

```sh
npm ci --ignore-scripts
npm test
npm run package
npm run check:package
```

Select **Run Rattle Language** from the debug view after building to launch a development host. The package script type-checks and bundles both entry points with esbuild, leaves vscode external, writes bundled dependency license texts, and packages without node_modules. The extension identifier is BoolPlatforms.rattle-language. This is local development metadata. The package publisher is provisional. The package links to BoolPlatforms/rattle-vs-extention on GitHub. Bool Platforms is the author credit. No publishing token is configured.

## Qualification

```sh
ANTT_BIN=/absolute/path/to/antt npm test
node scripts/scan-upstream.cjs /absolute/path/to/anthropics-rattle
VSCODE_PATH=/absolute/path/to/Code npm run test:host
```

On Linux with a graphical test environment use an installed code executable, for example /usr/share/code/code. A headless runner can prefix the last command with xvfb-run -a after exporting VSCODE_PATH. The host test explicitly requires an installed executable. The ordinary activation test uses API doubles. The server tests use LSP frames and real child processes. Tests requiring the upstream checker skip unless ANTT_BIN is explicitly provided. The CI workflow builds and packages on push or pull request and exercises the GUI only when the runner has a suitable installation. The manual release workflow is gated separately. See docs/RELEASE.md.

For the live Bazel suite, set RATTLE_ROOT to the upstream rattle directory, BAZEL_BIN to an installed Bazel executable and RATTLE_TRUSTED_BUILD=yes only after reviewing the checkout. Run npm run test:live after npm test. This suite starts real Bazel actions and runs a starter program and the upstream stack test. It refuses an unproven build result. Use an isolated host with fresh caches. No downloads of compilers are implemented by the extension.

Run node scripts/capture-editor.cjs after npm test with Inkscape installed to reproduce docs/editor.png. It displays grammar tokens and responses from the bundled stdio server in the walkthrough. The proof panel images can be regenerated after npm test with ANTT_BIN set and Inkscape installed. Run node scripts/capture-reports.cjs to check both examples and rasterize exactly the vector returned by the webview component. The tool accepts no hand-entered verification result. REPORT_DIR optionally retains raw reports in an existing directory outside the checkout.

For a manual Rattle pass use a trusted, bootstrapped checkout. Open rattle/ and build //tests/programs/cat:cat. Inspect its .dev trial separately. Test //tests/runner/stack:stack_test. Check a failing contract on a disposable branch. Confirm the editor navigates to the emitted location. Compare a cold and cached invocation and inspect assumptions before interpreting either. Run the formatter on a copy and undo the resulting edit. These are proposed manual checks, not recorded passes.

## Components

| Path | Responsibility |
| --- | --- |
| src/extension.ts | Command registration, bundled stdio client and optional native AnTT server lifecycle |
| src/server.ts | LSP synchronization, diagnostic publication and request handlers over open documents |
| src/language/parser.ts | Iterative multi-language scanning, delimiter pairs, signatures, symbols and guarded parameter edits |
| src/config.ts | Trust and platform checks, configuration, command review |
| src/tools/process.ts | Executable discovery, literal arguments, deadline, cancellation and output bounds |
| src/tools/project.ts | Nearest module lookup, exact invocations and new project creation |
| src/tools/evidence.ts | Checker verdicts, Bazel events and source location extraction |
| src/commands.ts | Execution lifecycle, snapshot checks, progress, formatting edits and last result |
| src/ui | Native tree views, status item, diagnostics and integrated pseudoterminal |

### Evidence rules

AnTT report parsing expects absolute file or project paths, checker identity, normal exit, accepted verdict, clean trust and kernel checks. File reports include individual goals. Directory reports can expose only the declaration and goal count. A current proof using axioms is left unverified. A proof with a hole is not accepted. The editor never requests allow-holes or allow-axioms.

Bazel verification requests build_event_publish_all_actions and a private JSON event file. The gate requires successful completion and a successful build finish, matching exact label and configuration, executable and command names, crate, primary output and consumption of a RattleTheorem output by RattleTyping or RattleVerdict. Conditional or abbreviated command lines can prevent certification. Bazel events are evidence from a trusted tool and workspace. They cannot defend against a malicious build rule or forged cache. No certificate is persisted. A trial is separate from a verdict.

The extension never sends shell command strings to a terminal. It spawns explicit paths with argument vectors, strips terminal controls and signals the foreground process group on cancellation or deadline. A persistent Bazel server or external worker may outlive the client. External project changes outside workspace watchers may not be observed. Treat tool logs as potentially sensitive. No telemetry or network client is included in the extension.

### Upstream snapshot

Inspected [anthropics/rattle at 3237c1496bb7566637d2bacf51c67d8c984d4e56](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56). Review these sources before updating compatibility.

- rattle/compiler/syntax/src/keyword.rt, lexer.rt, glance.rt, parser/types.rt and rattle/docs/REFERENCE.md for syntax and AnTT boundaries.
- rattle/compiler/cli/src/arguments.rt and render.rt, rattle/bazel/rules.bzl and proofs.bzl, rattle/tools/format/README.md, tests/outside and docs/GUIDE.md for invocation, evidence and templates.
- rattle/library/core/src/option.rt, tests/programs/separate/a and tests/programs/cat for real contracts and proof organization.
- antt/editors/antt.tmLanguage.json is copied verbatim. antt/editors/tree-sitter/grammar.js, antt/crates/antt-cli/src/lib.rs, antt/crates/antt-elab/src/report.rs and antt/docs/tooling.md describe language and checker behavior. The native server directly uses the installed upstream parser and elaborator.
- tests/fixtures/separate.rt and Lib.antt are upstream tests/programs/separate/a/src/lib.rt and specs/Lib.antt. The three report fixtures came from the generated AnTT starter with paths normalized to /sample. The Bazel event fixtures in tests/tools.test.cjs are synthetic and never count as real compiler evidence.

### Updating dependencies

Review package-lock.json and npm audit output before release. The packager emits licenses for bundled packages. Keep the Apache license and upstream NOTICE in redistributions. Debug output, temporary files, external compilers, cached dependencies and proof receipts stay outside the source archive.

The packaging dependency has a scoped minimatch override to use a patched version. It affects vsce only. Confirm the generated archive inventory and verify the packaged language server after updating it.
