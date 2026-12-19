# UI Standards

Rules every contributor and coding agent follows when touching the frontend (`src/`).
They exist because each one fixed a real bug. `AGENTS.md` links here; read both.

## 1. Primitives first

Use the shared components before writing markup. A new primitive goes in `src/components/`
only when no existing one fits, and then every screen uses it. Older screens still contain
hand-styled controls; when you edit one of those blocks, move it to the primitives below.

| Need | Use | Never |
| --- | --- | --- |
| Button | `ForgeButton` (`primary`, `secondary`, `ghost`, `danger`; `size="sm"`) | Raw `<button>` with hand-made button styles |
| Text input | `ForgeTextField` inside `ForgeFieldLabel` | Raw `<input>` with local styles |
| Native choice | `ForgeSelect` inside `ForgeFieldLabel` | Raw `<select>` |
| Rich single choice | `ForgeOptionMenu` | A custom absolute dropdown |
| Menu, dropdown, picker | `ForgePopover` | `absolute top-[calc(100%+6px)]` panels |
| Dialog | `ForgeModal` with `footer` | A custom fixed overlay |
| Destructive confirmation | `ForgeConfirmDialog` | Deleting on a single click |
| Status chip | `ForgeStatusBadge` | Ad-hoc pill spans |
| Page header | `ForgePageHeader` (breadcrumb + actions, no headline) | Big marketing titles |
| Tab, segmented option, selectable chip | `ForgeChoiceButton` (same `indicatorId` per single-choice group) | Swapping `forge-tab-active` + `font-semibold` on the button itself |
| Project page body | `ProjectPageBody` (centered column, `actions` on top) | A page footer with Back/Continue buttons |

## 2. Floating UI (menus, dropdowns, popovers)

- Always render through `ForgePopover`. It portals to `document.body`, so a scrolling
  ancestor can never clip it, flips above the trigger when there is no room below,
  clamps to the viewport, limits its height and scrolls inside.
- Give it the trigger through `anchorRef`. When one menu is shared by many list rows,
  keep a single `useRef<HTMLElement | null>` and set `ref.current = e.currentTarget`
  in the trigger's `onClick`.
- Keep the component mounted and drive it with `open`; do not wrap it in
  `{open && ...}`. That keeps the exit animation and the outside-click handling.
- Escape closes only the popover (capture phase), never the dialog behind it.
- Panel content that owns state (search text, async loading) lives in a child component
  so it resets every time the popover opens.

## 3. Dialogs

- `ForgeModal` already pads its body (`30px`). Do not add another padded wrapper inside.
- Put the action buttons in `footer`. The body scrolls and the footer stays pinned, so the
  primary action is reachable with any amount of content. Do not nest `max-h` scroll
  lists inside a modal body; let the body be the only scroll container.
- Pass `dismissible={false}` while an action is running so Escape or a backdrop click
  cannot close a half-finished operation.
- Disable the primary action while it runs and show a `Loader2` spinner in it.

## 4. Scroll containers and lists

- A screen has exactly one vertical scroll container: `flex-1 min-h-0 overflow-y-auto`
  inside an `h-full flex flex-col` parent. Headers and footers are `shrink-0`.
- Every flex child that may hold long text needs `min-w-0`, and the text needs `truncate`
  plus a `title` with the full value (paths, branch names, file names).
- Lists that come from the user (projects, engines, branches, history) must stay usable
  with 50+ items: no fixed heights that hide items, no menus that open off screen.
- List order must be stable. Never order by `updatedAt`, or cards jump whenever
  something is saved. The Hub orders projects by `createdAt`.

## 5. State and data flow

- Profiles are changed through `useProfilesState`: `upsertProfile`, `replaceProfile`,
  `removeProfile`, `changeProfile` (debounced autosave, one timer per profile).
  Never call `setProfiles([...profiles, x])` from an async function: `profiles` in that
  closure is stale after the first `await`. Read `profilesRef.current` instead.
- Removing a profile goes through `removeProfile` so a pending autosave cannot recreate it.
- Settings written after an `await` read `settingsRef.current`, never the `settings`
  captured by the closure, or earlier writes in the same flow are lost.
- Compare Windows paths only with `normalizePathKey` / `isSamePath` from
  `src/utils/paths.ts`. Do not write another normalizer.
- Screens unmount when the user navigates away. UI choices the user expects to find again
  (filters, search, selected tab, chosen workflow) use `useRememberedState(key, initial)` from
  `src/hooks/useRememberedState.ts`; scope the key per project when the choice is per project
  (`platformBuild.workflow.${profile.id}`). Transient input (a text being typed in a dialog,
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
- Project health checks (duplicates, missing files, wrong or broken engine links) are rules in
  `src/utils/projectAudit.ts`; add a rule there instead of special-casing the Hub.

### Project page

- Everything about one project lives on the project page: `src/app/projectSections.ts` lists its
  sections (Overview, Build, Unreal, Git, Steam, Versioning, Export) and the sub-pages of each.
  A new project setting goes into an existing section's page, or becomes a new page in that list.
  Never open a second place (modal, drawer, standalone screen) to edit the same settings.
- Screens in `PROJECT_SCOPED_SCREENS` are rendered under `ProjectConfigHeader` (breadcrumb
  `Hub › Project`, branch, build button) next to `ProjectNavRail`. The rail is the only project
  navigation: every section is always listed and the sub-pages of the current one unfold under it.
  Never add a second row of tabs, a "Back" button or a footer that chains pages like a wizard.
- Project pages draw no `ForgePageHeader` or `ForgeFooterBar`. They render inside
  `ProjectPageBody`, which centers them on the shared `PROJECT_PAGE_COLUMN`; page actions go in
  its `actions` slot. Settings autosave, so there are no "Save and go back" buttons.
- The build mode (build + Steam, build only, Steam only) comes from `useBuildWorkflow`, so the
  Hub, the header button and the Build tab always show the same choice.

## 7. Text, language and copy

- Every visible string goes through `t("pt-BR", "English")`.
- No decorative or marketing copy, no emoji in labels, no explanations of how the app
  works in page headers. Short labels, one-line hints where needed.
- Error messages from the backend are user-facing Portuguese and say what to do next.

## 8. Motion

- Use the tokens from `useMotionTokens()` (`popover`, `dialog`, `press`, ...).
- Do not put CSS `hover:scale-*` on bordered or rounded elements (WebView2 blurs and
  clips them). Animate the inner glyph with the `press` variants instead.
- Selection never changes a control's size: keep the same `font-weight` in both states and use
  `transition-colors`, never `transition-all` (it animates weight and box-shadow and makes
  tabs flicker). Draw the selected state with `ForgeChoiceButton` or `ActiveIndicator`, so the
  highlight slides between options instead of popping.

## 9. Before opening a PR

- `npx tsc --noEmit` and `npm run check:encoding` pass.
- New floating UI uses `ForgePopover`, new dialogs use `ForgeModal` + `footer`.
- No raw `<button>`, `<input>` or `<select>` styling where a Forge primitive exists.
- Try the change with many items (20+ projects, long paths, long branch names) and
  with the window at its minimum size.
