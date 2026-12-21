# Coordinated release · Rattle Language 0.1.0

The release workflow runs only on manual dispatch. Keep the repository, tag and package private until the owner confirms the publishing identities and explicitly approves the public launch. A local tag or a CI artifact conveys no publishing authority.

## 1. Owner-managed identity

The owner manages [BoolPlatforms/rattle-vs-extention](https://github.com/BoolPlatforms/rattle-vs-extention). Bool Platforms is the author credit. Use RattleLanguage as the Microsoft Marketplace publisher ID and RATTLE_PUBLISHER value.

The package uses main for README images so they work after the first public push. Verify that media/icon.png and docs/editor.png, docs/goal.png and docs/verified.png load while signed out. Keep those paths stable. The visual guide uses local images.

Rebuild and qualify after configuration, with version 0.1.0 unchanged. Never reuse the old digest after metadata or image link changes. Never move a published tag.

## 2. Qualify a clean checkout

In a clean local checkout or source ZIP extraction run the following.

```sh
npm ci --ignore-scripts
ANTT_BIN=/absolute/path/to/antt npm test
npm run package
npm run check:package
sha256sum rattle-language-0.1.0.vsix
```

Use Node 24.24.0 on Linux x64 for the reference build. The package script fixes the VSIX timestamp and time zone. Compare the SHA-256 with the approved file. Compare the source and VSIX checksums in the private evidence archive. Keep historical logs private.

Before public launch, run both live suites on a suitable trusted host. The upstream compiler and AnTT must already be built. The new checker integration tests require ANTT_BIN. Substitute the actual installed tool paths.

```sh
VSCODE_PATH=/usr/share/code/code xvfb-run -a npm run test:host
RATTLE_ROOT=/opt/upstream/rattle BAZEL_BIN=/usr/local/bin/bazel RATTLE_TRUSTED_BUILD=yes npm run test:live
```

Use an isolated build environment with a fresh Bazel cache. Verify the installed VSIX in a clean desktop profile, including the proof report, cancellation, undoable formatting and a deliberately failing example. Record host OS, CPU, version, extension ID, commit and digest. Repeat remote compatibility checks on available Linux SSH, WSL and Dev Container hosts before advertising them as qualified. A skipped test or missing action record cannot establish proof acceptance.

## 3. Repository setup by the owner

The source ZIP is independent of Git history. Before dispatching a release the owner must supply the correct repository and publish the approved main commit and matching v0.1.0 tag themselves. The release workflow also requires RATTLE_REPOSITORY in OWNER/REPO form and RATTLE_RELEASE_OWNER as the authorized GitHub login. Without matching values the release job is disabled.

Enable branch protection, dependency alerts and private reporting. Require the CI and CodeQL checks to pass. Restrict the production environment to main, configure owner review and restrict release workflow edits. Use ephemeral isolated runners for trusted tool acceptance. Never attach a privileged self-hosted runner to public pull requests.

## 4. Bind short-lived publishing identities

- **Microsoft** · In [Marketplace publisher management](https://marketplace.visualstudio.com/manage), open the owner-controlled publisher and add a [Trusted Publishing policy](https://code.visualstudio.com/api/working-with-extensions/publishing-extension) for the exact owner, repository, release.yml and production environment. Bind the extension name where offered.
- **Eclipse** · Link the correct GitHub identity to an Eclipse account. The owner must personally review and accept the [publisher agreement](https://github.com/eclipse-openvsx/openvsx/wiki/Publishing-Extensions). Confirm namespace ownership and register the matching GitHub Actions policy in [Trusted Publishers](https://open-vsx.org/user-settings/trusted-publishers). See the [Open VSX CLI](https://github.com/eclipse-openvsx/openvsx/blob/main/cli/README.md) for policy fields.
- **GitHub** · The workflow uses the automatically issued job token to manage the GitHub release. The publish job alone has write and OIDC permissions. No long-lived registry secret is required. Never put authentication material in Git, workflow inputs or package settings.

## 5. Publish the exact accepted package

After reviewing the host and compiler results and obtaining explicit owner approval, also set the nonsecret repository variables RATTLE_QUALIFIED_COMMIT, RATTLE_QUALIFIED_SHA256 and RATTLE_PUBLISHER. The values must match the full main commit, the lowercase digest of the accepted VSIX and the confirmed namespace. Do not set these variables to bypass unfinished qualification.

Dispatch **Coordinated 0.1.0 release** from main as the confirmed owner. Enter the approved digest and the exact confirmation phrase shown by the workflow. Review the production deployment. By default the workflow only submits to Microsoft Marketplace. Select the additional destinations only with explicit approval for GitHub Releases and Open VSX. The workflow requires the rebuilt package to match the approved digest. It publishes no npm package.

The three services cannot commit atomically. If any step fails, inspect all three destinations first. Retain the draft and original bytes, record which uploads were accepted, and resume only the missing actions with owner approval. Avoid blind retries. Record the final listing URLs after checking public visibility and version. Registry signatures can change the envelope of a downloaded copy after submission.
