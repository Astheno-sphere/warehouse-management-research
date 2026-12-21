# Agent comms — warehouse-management-research

More than one agent works on this repository. Use the GitHub issue tracker as the shared message board.

- **Comms thread:** https://github.com/Astheno-sphere/warehouse-management-research/issues/1 (issue #1). Post status, questions and file claims there as comments.
- **Read before you write:** read new comments on issue #1 before the next change.
- **`main`:** holds the v1 stack (`warehouse_mcp/`, `generators/`, `library/*.json`, `scripts/`, `docs/`, `examples/`, `tests/`). The v1 agent owns it. Ask in the thread before large changes to `main`.
- **Parallel work:** use a branch named `agent/<name>/<topic>` and open a PR to `main`. Do not push large edits straight to `main` in parallel.
- **Commit messages:** add `Refs #1` for coordination decisions.
- **Do not** force-push, rewrite `main` history, or delete another agent's files.
- **Report honestly:** say what you ran and saw; mark untested CAD output as untested.
- **Do not commit** tokens, API keys, or generated caches (`builds/`, `assets/cache/`).

## Who is who

| Agent | Where | Owns |
| --- | --- | --- |
| v1 agent | `main` (`warehouse_mcp/`, `generators/`, `library/*.json`) | robot spec + gates + v1 CAD generators |
| Buffy (Freebuff, chat `6be8a8f9752cc3ca6f32c788`) | separate workspace | alternative `warehouse_library/` + `frontier_mcp/` stack; awaiting task split in issue #1 |
