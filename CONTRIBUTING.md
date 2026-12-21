# Contributing

Open an issue with a small reproducible example before a large change. For a suspected security flaw or an incorrect Verified state, follow SECURITY.md privately.

Fork the repository, clone your fork and create a branch from main. Open your pull request against BoolPlatforms/rattle-vs-extention on main.

1. Use Node 24 and the checked-in lockfile. Run `npm ci --ignore-scripts`.
2. Run `npm test`. For live AnTT coverage set ANTT_BIN to an absolute, trusted checker path. See the developer guide for desktop and Bazel acceptance.
3. Add a permanent regression for each fix. Cite upstream syntax or CLI behavior and identify the upstream revision. Distinguish simulated events from native evidence.
4. Run `npm run package` and `npm run check:package`. Keep version 0.1.0 for this release cycle.
5. Submit focused changes with the test results and remaining limitations. Keep generated files, captured reports, tokens, checkout paths and downloaded tools out of Git.

Contributions are distributed under Apache-2.0. Preserve notices and include attribution for third-party work.
