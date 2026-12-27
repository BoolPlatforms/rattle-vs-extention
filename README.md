<img src="media/icon.png" width="72" alt="Orange rattlesnake with a gold tail">

# Rattle Language

Explore Rattle contracts, complete code and inspect AnTT proofs in VS Code. Try the interactive proof exercise without installing a compiler.

Built by **[Bool Platforms](https://www.boolplatforms.com)**. This independent project is unaffiliated with Anthropic.

## Get started

1. [Install Rattle Language](https://marketplace.visualstudio.com/items?itemName=RattleLanguage.rattle-language) in VS Code 1.96 or later.
2. Press **Ctrl+Shift+P** (**Cmd+Shift+P** on Mac) and choose **Rattle: Open Visual Guide**.
3. Try autocomplete, then switch from **Leave ?goal** to **Use x**. Compare the recorded reports to see why the proof closes.

## Explore the editor

Open a `.rt` or `.antt` file for highlighting, suggestions, signatures and symbol navigation. **Rattle: Open Visual Guide** works offline.

![Highlighted Rattle code with completion, signature and hover help](docs/editor.png)

*Offscreen preview from the bundled grammar and language server.*

## Check a proof

With AnTT installed, run **Rattle: Create Project…** and choose **AnTT · standalone**. In `src/Lib.antt`, replace the last `x` with `?goal`. Save and run **Rattle: Verify Project…**.

![AnTT reports an unfinished proof on line 3](docs/goal.png)

The goal needs a value of type `A`. Restore `x`, save and verify again.

![The corrected proof has no open goals](docs/verified.png)

*Both proof panels show offscreen renders of recorded AnTT checks.*

## Tools and platforms

Editing works on Windows, macOS and Linux. External tools need a trusted Linux x64 workspace. Use WSL, Remote SSH or a compatible Dev Container. Choose **Rattle: Configure Toolchain…** to set paths.

Install [AnTT](https://github.com/anthropics/rattle/blob/main/antt/README.md) for proofs. Rattle builds also need AVX2, Bazel and the [Rattle compiler](https://github.com/anthropics/rattle/blob/main/rattle/README.md). Bazel verification is experimental. A successful build alone does not prove a contract.

## Contribute

[Report a bug](https://github.com/BoolPlatforms/rattle-vs-extention/issues/new/choose) or [read the contribution guide](CONTRIBUTING.md). See the [development guide](docs/DEVELOPMENT.md) for local setup and the [security policy](SECURITY.md) for private reports.

[Apache License 2.0](LICENSE)
