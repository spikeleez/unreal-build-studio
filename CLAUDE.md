# CLAUDE.md

The project rules live in `AGENTS.md`, shared by every coding agent. Follow them in full.

@AGENTS.md

## Notes for Claude Code

- Talk to the maintainer in Portuguese (pt-BR); keep code, identifiers and code comments in English.
- Before writing new code, read the neighboring files and match their structure, naming and formatting.
- Prefer editing an existing module over creating a parallel one. If a helper already exists (`http_client`, `write_atomic`, `useTauriEvent`, `ForgeUI`), use it.
- When a change touches both sides of the bridge, update together: the Rust model or command, `invoke_handler`, `src/types/*` and `src/api/*`.
- Validate with the commands in "Validating a change" and report honestly what could not be run (for example, Rust tests outside Windows).
