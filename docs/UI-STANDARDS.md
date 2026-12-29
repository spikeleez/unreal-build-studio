# UI Standards

Rules every contributor and coding agent follows when touching the frontend (`src/`).
They exist because each one fixed a real bug. `AGENTS.md` links here; read both.
`docs/UI-HUB.md` says where each thing lives; this file says how to build it.

## 1. Primitives first

Use the shared components before writing markup. A new primitive goes in `src/components/`
only when no existing one fits, and then every surface uses it.

| Need | Use | Never |
| --- | --- | --- |
| Button | `ForgeButton` (`primary`, `secondary`, `ghost`, `danger`; `size="sm"`) | Raw `<button>` with hand-made button styles |
| Text input | `ForgeTextField` inside `ForgeFieldLabel` | Raw `<input>` with local styles |
| Native choice | `ForgeSelect` inside `ForgeFieldLabel` | Raw `<select>` |
| Two to four exclusive options | `ForgeSegmentedControl` | A row of tabs |
| Text saved when the field loses focus | `DraftTextField` | Saving on every key |
| Menu of actions | `ForgeMenu` | A list of buttons inside a popover |
| Dropdown, picker | `ForgePopover` | `absolute top-[calc(100%+6px)]` panels |
| Anything that configures or lists | A surface (`openSurface`) | A modal |
| Row, section or closed block of a surface | `SurfaceRow`, `SurfaceToggleRow`, `SurfaceSection`, `SurfaceDisclosure` | Local cards and headings |
| Short question from the Hub | `ForgeModal` with `label` and `footer` | A custom fixed overlay |
| Destructive confirmation | `ForgeConfirmDialog` | Deleting on a single click |
| Chip of a project card | `ForgeChip` | Ad-hoc pill spans |
| Icon-only button | `ForgeIconButton` (`label` is its accessible name) | A button without a name |
| List row that is a checkbox | `ForgeCheckRow` | A checkbox beside a clickable card |
| Selectable chip | `ForgeChoiceButton` (same `indicatorId` per single-choice group) | Swapping `forge-tab-active` + `font-semibold` on the button itself |

## 2. Floating UI (menus, dropdowns, popovers)

- Always render through `ForgePopover`. It portals to `document.body`, so a scrolling
  ancestor can never clip it, flips above the trigger when there is no room below,
  clamps to the viewport, limits its height and scrolls inside.
- Give it the trigger through `anchorRef`. When one menu is shared by many list rows,
  keep a single `useRef<HTMLElement | null>` and set `ref.current = e.currentTarget`
  in the trigger's `onClick`.
- Keep the component mounted and drive it with `open`; do not wrap it in
  `{open && ...}`. That keeps the exit animation and the outside-click handling.
- Everything that Escape closes registers with `useEscapeLayer`, which reaches only the layer
  opened last. Never add a `keydown` listener for Escape.
- When it closes with the focus inside, the focus goes back to the trigger, so a surface opened
  from a menu gives it back to the button the user clicked.
- Panel content that owns state (search text, async loading) lives in a child component
  so it resets every time the popover opens.

## 3. Dialogs

- A dialog asks one short question. It never opens over a surface, except `ForgeConfirmDialog`.
- `ForgeModal` already pads its body (`30px`). Do not add another padded wrapper inside.
- Put the action buttons in `footer`. The body scrolls and the footer stays pinned, so the
  primary action is reachable with any amount of content. Do not nest `max-h` scroll
  lists inside a modal body; let the body be the only scroll container.
- Pass `dismissible={false}` while an action is running so Escape or a backdrop click
  cannot close a half-finished operation.
- Disable the primary action while it runs and show a `Loader2` spinner in it.

## 4. Scroll containers and lists

- The Hub and each surface have exactly one vertical scroll container, which `SurfaceHost` already
  provides. Do not add another inside a surface, except for a long list with its own height.
- Every flex child that may hold long text needs `min-w-0`, and the text needs `truncate`
  plus a `title` with the full value (paths, branch names, file names).
- Lists that come from the user (projects, engines, branches, history) must stay usable
  with 50+ items: no fixed heights that hide items, no menus that open off screen.
- List order must be stable. Never order by `updatedAt`, or cards jump whenever
  something is saved. The Hub orders projects by `createdAt`.

## 5. State and data flow

- Profiles are changed through `useProfilesState`: `upsertProfile`, `replaceProfile`,
  `removeProfiles`, `changeProfile` (debounced autosave, one timer per profile).
  Never call `setProfiles([...profiles, x])` from an async function: `profiles` in that
  closure is stale after the first `await`. Read `profilesRef.current` instead.
- Removing profiles goes through `removeProfiles`, one call for the whole list, so a pending
  autosave cannot recreate them and the Hub is drawn once.
- Settings written after an `await` read `settingsRef.current`, never the `settings`
  captured by the closure, or earlier writes in the same flow are lost.
- Compare Windows paths only with `normalizePathKey` / `isSamePath` from
  `src/utils/paths.ts`. Do not write another normalizer.
- Surfaces unmount when they close. UI choices the user expects to find again
  (filters, search) use `useRememberedState(key, initial)` from
  `src/hooks/useRememberedState.ts`; scope the key per project when the choice is per project.
  Transient input (a text being typed in a dialog,
  a password) stays in `useState`.

## 6. Engines and projects

- A project whose `EngineAssociation` is a version ("5.4") is a launcher project.
  Anything else (empty, `{GUID}`) is a source-engine project
  (`classifyEngineAssociation` / `discovery::classify_engine_association`).
- Source-engine projects never fall back to another engine, in the UI or in the backend
  (`resolveEngineForProfile`, `unreal::resolve_engine_for_project`). They show up in the
  Hub under "Sem engine específica" until the user links one.
- Auto-detection pre-selects only launcher projects.
- No project ever falls back to another install: `resolveEngineForProfile` /
  `unreal::resolve_engine_for_project` return nothing when neither the engine link nor the
  `.uproject` association matches, and the Hub shows the project under "Sem engine específica".
  Association matching lives in one place per side (`engineMatchesAssociation` /
  `unreal::engine_matches_association`, major.minor only).
- One profile per `.uproject`: `ProfileService::save` rejects a second profile for the same file.
- Removing projects goes through `deleteProfiles` (bulk, keeps the active profile valid).
  Removing an engine removes the projects listed under it, after a `ForgeConfirmDialog`.
- A project without an engine says why on its card (`src/utils/missingEngine.ts`): the engine is
  on this PC but not in the Hub, is not installed, or was built from source.
- A project with an empty association inside an engine folder is linked to that engine when added.
- Project health checks (duplicates, missing files, wrong or broken engine links) are rules in
  `src/utils/projectAudit.ts`; add a rule there instead of special-casing the Hub.

## 7. Text, language and copy

- Every visible string goes through `t("pt-BR", "English")`.
- No decorative or marketing copy, no emoji in labels, no explanations of how the app
  works. Short labels, one-line hints where needed.
- Counts are written with `countOf(3, "build", "builds")`, never `build(s)`.
- Versions of a project are shown without the `v` (`displayVersion`).
- Error messages from the backend are user-facing Portuguese and say what to do next.

## 8. Motion

- Use the tokens from `useMotionTokens()` (`popover`, `dialog`, `disclosure`, `swap`, ...).
- Motion is quiet: windows fade in with a few pixels of travel, everything else only fades. No springs,
  no `scale`, no hover or press movement, no looping decoration besides the optional background particles.
- Blocks that open in place use `ForgeCollapse` (`SurfaceDisclosure` and `SurfaceReveal` already do). It takes
  longer for taller blocks and never draws React again per frame. Never drive a height from state on every frame.
- A window made of many sections that open in place, like Ajustes, sets `height` in the surface registry, so
  it stays still while they open.
- Selection never changes a control's size: keep the same `font-weight` in both states and use
  `transition-colors`, never `transition-all` (it animates weight and box-shadow and makes
  tabs flicker). Draw the selected state with `ForgeChoiceButton`, whose highlight fades in.

## 9. Before opening a PR

- `npx tsc --noEmit` and `npm run check:encoding` pass.
- New floating UI uses `ForgePopover`, new places to configure are surfaces.
- No raw `<button>`, `<input>` or `<select>` styling where a Forge primitive exists.
- Try the change with many items (20+ projects, long paths, long branch names) and
  with the window at its minimum size (900x600).
