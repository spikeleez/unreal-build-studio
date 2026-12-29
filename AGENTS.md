# AGENTS.md

Guide for any AI coding agent (Claude, Codex, Cursor, Gemini, Copilot, etc.) working on Unreal Build Studio.
Read it fully before changing code. When a rule here conflicts with a direct instruction from the maintainer, the maintainer wins.

## What this project is

Unreal Build Studio is a Windows desktop app that builds, packages and ships Unreal Engine games, including Steam uploads.

- Shell: Tauri 2, Windows-only (winreg, DPAPI, ConPTY, named pipes).
- Backend: Rust in `src-tauri/src`.
- Frontend: React 19 + TypeScript (strict) + Tailwind 4 + `motion`, in `src/`.
- Primary language of the maintainer and of user-facing docs: Portuguese (pt-BR). Code, identifiers and code comments: English.

## Repository map

| Path | Purpose |
| --- | --- |
| `src-tauri/src/lib.rs` | App setup, `AppState`, most Tauri commands, `invoke_handler` registration. |
| `src-tauri/src/services/` | Use-case layer shared by Tauri commands and future integrations (MCP): profiles, settings, history, previews, runs, environment cache. |
| `src-tauri/src/mcp/` | MCP server: per-user named pipe in the app, `--mcp` stdio bridge, tool registry (`tools/*`, one module per domain), resources and audit log. Tools call `services/`, never `storage` directly. |
| `src-tauri/src/models.rs` | Serde models shared with the frontend (`src/types/*.ts` must mirror them). |
| `src-tauri/src/steam.rs`, `steam_session/` | SteamPipe scripts and upload + sign-in to Steam. Every steamcmd run goes through `SteamSession`, which uses the login saved by steamcmd; the password only creates that login (`docs/SESSAO-STEAM.md`). |
| `src-tauri/src/run_launcher.rs` | Single entry point to start a run, of a project or of a plugin. Never spawn `pipeline::execute_pipeline` or `plugins::execute_plugin_package` elsewhere. |
| `src-tauri/src/pipeline.rs` | Pipeline orchestration (git, version, Unreal, zip, Steam, hooks, notifications). |
| `src-tauri/src/build_source/` | Which commit a run builds and in which folder. The project folder is never switched, stashed or reset, and the copy for other branches lives only during the builds (`docs/GIT-E-VERSOES.md`). |
| `src-tauri/src/versioning/`, `version_history/`, `run_version.rs` | Pure version sequence, the builds known here and on Google Drive, and the version each run reserves and gives back. |
| `src-tauri/src/build_sequences.rs` | Pure rules that turn the steps of one click (build, build + Steam, only Steam, sequences) into queued runs, and a history entry into a retry. `src/utils/buildSteps.ts` mirrors the defaults it applies. |
| `src-tauri/src/build_packages.rs` | Builds that are ready to upload (history, folder, ZIP, Drive) and the folder each upload reads. |
| `src-tauri/src/steam_live.rs` | Puts an upload live on the Steam default branch with the publisher key, which SteamPipe cannot do. |
| `src-tauri/src/plugins/` | Unreal plugins: `.uplugin` reading, detection without repeats, dependencies, the pure package plan and the packager that runs `BuildPlugin`. The Hub list is `services/plugins.rs`. |
| `src-tauri/src/build_queue.rs`, `queue_dispatcher.rs` | Pure queue model + Tauri-side dispatcher. |
| `src-tauri/src/schedule_triggers.rs`, `build_scheduler.rs` | Pure schedule evaluation + scheduler thread and commands. |
| `src-tauri/src/notifications/` | Webhooks. One `WebhookFormatter` per provider, selected by `formatter_for`. |
| `src-tauri/src/http_client.rs` | The only place that builds a `reqwest::Client`. |
| `src-tauri/src/storage.rs` | JSON persistence. Always write with `write_atomic`. |
| `src-tauri/src/vault.rs` | Secrets (PAT, Steam password, webhook URLs) encrypted with DPAPI. |
| `src-tauri/src/app_updater.rs`, `changelog.rs` | In-app updater and changelog parsing. |
| `src/api/` | Thin typed wrappers over `invoke`. Components never call `invoke` directly. |
| `src/types/` | TypeScript mirrors of the Rust models. |
| `src/hooks/` | Reusable hooks (`useTauriEvent`, `useLatestRef`, queue/schedule controllers). |
| `src/app/` | App shell: `useAppController` orchestration, `app/hooks/*` state slices, `app/services/*`. |
| `src/app/surfaces/` | The floating layers opened from the Hub: `surfaceTypes.ts` (ids and parameters), `surfaceRegistry.tsx` (component, title, size), `SurfaceHost.tsx`. |
| `src/components/` | Shared primitives at the root (`ForgeUI`, `ForgePopover`, `ForgeMenu`). One folder per domain: `hub`, `run`, `git`, `version`, `steam`, `destination`, `unreal`, `plugins`, `notifications`, `schedule`, `activity`, `console`, `settings`, `surface`, `shell`, `tray`. |
| `scripts/` | Node scripts: encoding check, hotfix, release info. |
| `docs/UI-HUB.md` | Where each thing lives in the app: the Hub, the card, the surfaces. Read it before adding any UI. |
| `docs/UI-STANDARDS.md` | Mandatory frontend patterns (popovers, dialogs, scroll, state). |
| `CHANGELOG.md`, `PATCH_NOTES.md` | Portuguese release notes, parsed by the app and by CI. |

## General principles

- Follow SOLID. Each module/hook/component has one reason to change. Depend on small abstractions (traits, interfaces, typed API objects) rather than concrete details.
- Design new features for extension: prefer a trait/strategy/registry over a growing `match`/`if` chain, and data-driven configuration over hard-coded cases. Ask "how would a second provider/variant/target plug in?" before writing the first one.
- Keep the existing style and naming of the file you are editing. Consistency beats personal preference.
- Do not duplicate logic. Search before adding a helper; extract a shared one when the same code appears a second time.
- Keep pure logic separate from side effects. Pure modules (`build_queue.rs`, `schedule_triggers.rs`, `changelog.rs`, `log_summary.rs`) are where tests live; Tauri/IO glue stays thin.
- Small, focused changes. Do not reformat whole files, rename unrelated symbols or touch code outside the task.
- No dead code, no commented-out code, no `TODO` placeholders left behind.

## Comments

- Write comments as the developer of the project, never as an assistant. Never mention AI, prompts, "as requested", "the user asked", or explain the change you just made.
- Comment only what the code cannot say: a non-obvious invariant, a platform quirk, a reason for an unusual choice. No comments that restate the code.
- Public items may get a single short doc comment when the contract is not obvious from the name and types.

## Rust (src-tauri)

- Tauri commands return `Result<T, String>`. Error messages are user-facing and written in Portuguese, e.g. `"Erro salvando o projeto: {e}"`.
- Tauri commands are thin adapters. Logic that another entry point could need (profiles, settings, history, previews, runs) lives in `services/` and is reached through `AppState` (`state.profiles()`, `state.settings()`, `state.history()`, `state.environment`).
- Any command that does file, process or network I/O is `async` and moves the work off the async runtime with `services::run_blocking`, which maps the join error to `"Erro interno: {e}"`.
- New commands must be registered in `invoke_handler` in `lib.rs` and get a typed wrapper in `src/api/`.
- Models exchanged with the frontend use `#[serde(rename_all = "camelCase")]` (enums follow the existing casing of their neighbors) and `#[serde(default)]` for fields added later, so old JSON files keep loading.
- Shared state lives in `tauri::State` structs behind a `Mutex`. Keep critical sections short, never hold a lock across I/O to the network or a child process, and persist snapshots taken under the same lock that produced them.
- No `unwrap()`/`expect()` outside tests and process startup. Handle poisoned mutexes with an error message or `into_inner()`.
- Never log or return secrets. Webhook URLs, PATs and passwords come from `vault.rs`; strip URLs from `reqwest` errors with `without_url()`.
- Build HTTP clients only through `http_client::build_http_client`.
- Persist with `storage::write_atomic`.
- Start pipelines only through `run_launcher::launch_pipeline`. Callers that track the run (queue, future integrations) pass a pre-generated `run_id`.
- Tests go in a `#[cfg(test)] mod tests` at the bottom of the module. New pure logic must come with tests.
- `cargo clippy --all-targets` must not gain new warnings. Do not run `cargo fmt` on whole files: the codebase is not rustfmt-clean and mass reformatting causes merge conflicts.

## TypeScript / React (src)

- Strict TypeScript. No `any`, no `as any`, no `console.log` left in code.
- Components are `export const Name: React.FC<Props> = (...) => { ... }`, named exports only, no default exports.
- Every user-visible string is bilingual through `t("texto em português", "English text")` from `useI18n()` (or `tx(lang, pt, en)` outside React). Never ship a string in only one language.
- Backend calls go through `src/api/*`. Backend events go through `useTauriEvent` (it handles subscription, cleanup and stale closures). Do not call `listen` directly in new code.
- Keep `App.tsx` a shell. New app-wide state goes in a hook under `src/app/hooks/`, orchestration in `useAppController.ts`, and components read it from `useWorkspace()`.
- The app has one page, the Hub, and one floating surface at a time. A new feature gets a slot on the card or a
  surface in `src/app/surfaces/surfaceRegistry.tsx`, never a new screen, sidebar or tab row (`docs/UI-HUB.md`).
- Types for backend data live in `src/types/` and must match the Rust models exactly (camelCase).
- Reuse `ForgeUI` components and existing Tailwind tokens before creating new primitives.
- Follow `docs/UI-STANDARDS.md`. In short: menus and dropdowns use `ForgePopover` (never an
  `absolute` panel inside a scroll container), dialogs use `ForgeModal` with `footer`,
  destructive actions go through `ForgeConfirmDialog`, lists keep a stable order, and
  async flows read `profilesRef.current` / `settingsRef.current` instead of closure state.
- Compare paths with `src/utils/paths.ts`; profile list changes go through `useProfilesState`
  (`upsertProfile`, `removeProfiles`), never `setProfiles([...profiles, x])` after an `await`.

## C++ (if Unreal plugins or engine-side code are added)

- Follow Epic's Unreal Engine coding standard and the patterns of the engine source (prefixes `U`/`A`/`F`/`I`/`E`/`T`, `b` for booleans, PascalCase).
- Never use `auto`; always spell out the type.
- Minimal comments in headers, and comments in `.cpp` files only when truly necessary to understand the code.

## Files, encoding and text

- All source files are UTF-8 without BOM, LF line endings preferred. `.bat` files are Latin-1 (see `.editorconfig`).
- Never edit sources with PowerShell 5 `Get-Content`/`Set-Content`: it re-encodes files and caused mojibake in v1.1.0. `npm run check:encoding` guards this.
- User-facing docs (`CHANGELOG.md`, `PATCH_NOTES.md`, README) are in Portuguese.

## Versioning and releases

- Do not bump versions unless the task is a release or hotfix.
- Hotfix: add notes under `## [Hotfix pendente]` in `CHANGELOG.md`, run `npm run hotfix -- --title "..." --note "..."`, open a PR. Merging to `master` publishes through `.github/workflows/hotfix.yml`.
- Minor/major release: tag `vX.Y.0`, which triggers `.github/workflows/release.yml`.
- `master` is protected: every change goes through a PR.

## Validating a change

Run what applies before opening a PR:

```bash
npm ci
npm run check:encoding
npx tsc --noEmit
npm run build
cd src-tauri
cargo clippy --all-targets
cargo test
```

The backend only builds for Windows. From Linux, a type check works with the GNU target:
`rustup target add x86_64-pc-windows-gnu` plus `gcc-mingw-w64-x86-64`, then `cargo clippy --tests --target x86_64-pc-windows-gnu` (tests cannot run there).

## Pull requests

- One topic per PR, kept small enough to review and merge without conflicts against parallel work.
- Branch from the latest `master`. Do not mix refactors with features.
- Describe in the PR what changed, why, and how it was validated. PR titles and descriptions can be in Portuguese.
