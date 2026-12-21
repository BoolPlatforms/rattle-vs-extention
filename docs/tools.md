# Connect your tools

**Editing** works on desktop without installing anything else.

**Tool commands** run on the workspace host. Use a trusted Linux x64 folder. On Windows, reopen in WSL. On macOS, connect to a compatible Linux machine. Rattle also needs AVX2.

1. Choose **Configure Toolchain…** and select a missing tool.
2. Enter the absolute path of a trusted executable in User or Remote settings. Use the path on the workspace host.
3. Run **Diagnose Toolchain** again. A detected path only means the file was found.

Choose **AnTT** for standalone proofs. Choose **Bazel or Bazelisk** for Rattle targets. Bazel selects the compiler through the project configuration. The separate Rattle path provides compiler help.
