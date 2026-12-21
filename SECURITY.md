# Security policy

The current development and initial release line is 0.1.0. Treat any incorrect Verified state, trust bypass, unintended command execution or disclosure of project data as a security issue.

Use the repository's Security tab and **Report a vulnerability** for private disclosure. If private reporting is unavailable, request a private contact channel from the maintainer without sharing sensitive details in a public issue. Include a minimal synthetic example, the extension and upstream versions, workspace host and the expected behavior. Remove credentials, local paths, customer files and unrelated proof terms.

Restricted Mode permits editing. External tool actions require a trusted workspace and a review prompt. Starting AnTT allows continued processing of editor changes. Only select tools, build definitions, libraries and caches that you trust. The extension does not sandbox Bazel, programs or the upstream checker. Remote workers can outlive cancellation.

The release workflow uses short-lived identity tokens. Never place publishing credentials in a source file, issue, fixture, screenshot or log. Rotate any exposed credential and notify the maintainer privately.
