# Hub UI contract

The app is one window with one page: the Hub. There is no sidebar, no tabs, no sub-tabs and no
other screen. Everything else is a **surface**: a single floating layer opened from the Hub.
`docs/UI-STANDARDS.md` still applies to components; this file says where things live.

## 1. Layout

```
┌ Title bar ──────────────────────────────────────────────────────────────┐
│ logo  Unreal…  [+ Adicionar] [⋯ Organizar] [Atividade] [Ajustes]   – □ × │
├────────────────────────────── Hub (one fluid column) ────────────────────┤
│  ⌄ UE 5.9                                                6 projetos  ⋯  │
│ ┌ Project card ───────────────────────────────────────────────────────┐ │
│ │ cover  Egg Smash [⎇ develop] [0.1.0.22] [Steam] [Drive]   tools ⋯   │ │
│ │        [Build Development ⌄]    ✓ 0.1.0.21 · Development · há 3 h   │ │
│ └─────────────────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────────────┘
```

The column fills the window with the same margin on both sides, whatever the window size.

A card has exactly these two rows, with room around them, and in a wide window none of them wraps: a
new option goes inside the run menu or a chip, not on a new row. The chips drop below the name only
when they do not fit beside it. While its build runs, the run bar and the status line are replaced
in place by the live panel (stages, progress, console, cancel, Steam Guard prompt). When it ends,
the status line shows the result and the next useful action. Starting a build never navigates.

- **Chips say what the next build uses and are the door to change it.** Branch, version, Steam and
  destination each open their own thing. A chip shows its problem when it is not configured.
- **One run button.** It shows and repeats the last action used on the project. Its arrow opens the menu
  with every verb and sequence, where one click runs. A new kind of action is a new `RunAction` in
  `useRunActions.tsx`, not a new button.
- **The icon beside a menu item holds its choices** (platform, configuration, Steam branch, depots, which
  build to upload), shown in the place of the menu. For a sequence it opens the editor. Opening the
  choices never changes the button; only running does.
- **Plugins are cards too**, in a group of their own after the engines, because one plugin is packaged for
  several engines. They share the frame of the project card (`HubCard`), the split button and the live panel.
  The first click of the button asks for the engine and the next ones repeat it. Only engines installed by
  the Epic Games Launcher are offered.
- Every other option goes in the `Avançado` block of its surface, closed by default.

## 2. Where each thing lives

| Thing | Door | Presentation |
| --- | --- | --- |
| Build, build + Steam, only Steam, sequences | Run button and its arrow | Button + popover |
| Platform, configuration, Steam branch and depots of an action | Icon beside it in the run menu | Same popover |
| Edit a sequence (Shipping to default, Development to a dev branch) | Run menu | Surface `sequence` |
| Which finished build goes to Steam (history, Drive, folder, ZIP) | Icon beside Só Steam in the run menu | Same popover |
| Publisher key of the default branch | Branch field of any Steam choice, surface `steam` | Inline (`SteamDefaultPublishField`) |
| Branch of the build, pull before it | Branch chip (arrow beside the chosen branch), surface `git` | Popover |
| Repository, copy for builds, submodules, token | Footer link of the branch popover, `⋯` | Surface `git` |
| Version of the next build, rebuild of the same version | Version chip | Popover |
| Version rules (format, channel, INI sync) | Footer link of the version popover | Surface `version` |
| App ID, account, depots, default Steam branch | Steam chip, `⋯` | Surface `steam` |
| Steam Guard prompt | Live panel of the running card | Inline |
| Local folder or Google Drive, zip, naming | Destination chip, `⋯` | Surface `destination` |
| Engine, target, maps, cook and package flags, hooks | `⋯` › Configurar projeto | Surface `unreal` |
| Webhooks of the project | `⋯` › Notificações | Surface `notifications` |
| Schedules, queue and history | Title bar › Atividade, status line | Surface `activity` (one timeline) |
| Create or edit a schedule | Activity, `⋯` › Agendar build | Surface `schedule` |
| Live log | Live panel, activity entry | Surface `console` |
| Add a plugin, found in the projects of the PC or picked by hand | Title bar › Adicionar › Plugin | `ForgeModal` |
| Engines and platforms of the next plugin package | Run button of the plugin and its arrow | Button + popover |
| Whether the package is ready to use or only source code | Chip of the plugin card, and the window that adds plugins | Popover |
| Contents, destination, ZIP and flags of a plugin package | Footer link of that popover, `⋯`, destination chip | Surface `plugin` |
| Remove several projects, plugins and engines, check projects, collapse all, reload | Title bar › Organizar | Menu; the removal replaces the cards with a compact list |
| Collapse one engine | Its header | Inline, remembered between launches |
| Erase everything the app saved | Ajustes › Dados do app | `ForgeConfirmDialog`, then the app restarts |
| Theme, language, updates, accounts, engines, MCP | Title bar › Ajustes | Surface `settings` |
| What changed in this version | Ajustes › Atualizações, once after an update | Surface `release_notes` |

## 3. Surfaces

- One surface at a time. `openSurface` **replaces** the open one, it never stacks. A surface that
  sends the user to another one passes `returnTo`, and closing goes back there.
- Allowed on top of a surface: `ForgePopover` for a choice, `ForgeConfirmDialog` for a destructive
  action, native file pickers. Nothing else.
- No tabs inside a surface. One scroll, essential fields first, then `SurfaceAdvanced`.
- Everything autosaves through `changeProfile`. No Save, Back or Continue buttons. The exception is
  `schedule`: a half-written schedule must never fire, so it is created by its button.
- Presentations: `window` (centered, for configuring) and `panel` (right side, for consulting while
  the Hub stays visible).

```ts
// src/app/surfaces/surfaceTypes.ts
openSurface("steam");                                   // active project
openSurface("steam", { profileId: project.profile.id }); // activates that project first
openSurface("plugin", { params: { pluginId } });          // surfaces of a plugin say which one
openSurface("settings", { params: { section: "accounts" }, returnTo: "destination" });
closeSurface();
```

`openSurface` and `closeSurface` come from `useWorkspace()`. A surface is a component registered in
`src/app/surfaces/surfaceRegistry.tsx`; it reads the active project from `useWorkspace()` and draws
its content with the primitives of `src/components/surface/ForgeSurface.tsx`:
`SurfaceBody`, `SurfaceSection` (title + optional hint and action), `SurfaceAdvanced` (closed
disclosure, remembers its state per surface), `SurfaceRow` (label left, control right).

Short questions that do not configure anything are dialogs (`ForgeModal`) over the Hub: import a
profile, detect projects on this PC, check projects, add an engine, close the app, install an update
and approve an MCP request. On the first launch the detection only suggests what it found, in one
quiet line; nothing is added without a click.

## 4. Card slots

Each slot is one component with the same props, mounted by `ProjectCard`:

```ts
// src/components/hub/hubProject.ts
export interface HubProject {
  profile: BuildProfile;
  displayName: string;
  projectDir: string;
  /** Null when the project is not inside a Git repository. */
  gitRoot: string | null;
  checkedOutBranch: string | null;
  gitDirty: boolean;
  engine: EngineInstallation | null;
  lastBuild: BuildHistoryEntry | null;
  isRunning: boolean;
}
export interface ProjectSlotProps { project: HubProject }
```

`PluginCard` mounts the slots of a plugin, which receive a `HubPlugin` (`src/components/plugins/hubPlugin.ts`).

| Slot | File |
| --- | --- |
| Run bar | `src/components/run/ProjectRunBar.tsx` |
| Sequence editor | `src/components/run/SequenceSurface.tsx` |
| Branch chip | `src/components/git/ProjectBranchChip.tsx` |
| Git surface | `src/components/git/GitSurface.tsx` |
| Version chip | `src/components/version/ProjectVersionChip.tsx` |
| Version surface | `src/components/version/VersionSurface.tsx` |
| Steam chip | `src/components/steam/ProjectSteamChip.tsx` |
| Steam surface | `src/components/steam/SteamSurface.tsx` |
| Steam Guard prompt | `src/components/steam/SteamGuardInline.tsx` |
| Plugin contents chip | `src/components/plugins/PluginContentsChip.tsx` |
| Plugin run button | `src/components/plugins/PluginPackageButton.tsx` |
| Plugin surface | `src/components/plugins/PluginSurface.tsx` |

Actions behind the slots live in one hook per domain, composed by `useAppController`:

| Hook | Holds |
| --- | --- |
| `src/app/hooks/useProjectRuns.ts` | start, queue, upload, sequences |
| `src/app/hooks/usePlugins.ts` | plugins of the Hub and their options |
| `src/app/hooks/useGitActions.ts` | open a branch in the project folder, submodules |
| `src/app/hooks/usePipelineRun.ts` | progress, logs, outcome, Steam Guard state |

Rules for a slot:

- It works for **any** card, not only the active project. Read from `project`, save with
  `saveSpecificProfile`, and call `refreshHubProject(profile.id)` after changing the repository.
- Chips use `ForgeChip` (icon, text, `tone`, optional caret). A chip is one line and at most 220px.
- One popover per chip or arrow. A popover never opens a second popover.
- A slot owns its folder. What two slots need goes to `src/components/` or `src/utils/`.

## 5. Look and motion

- Two themes, **Escuro** and **Claro**, defined only by the variables in `src/index.css`. Components never
  use a literal color, a gradient, a glow or a blur. The one exception is the mask that dissolves the
  project cover into its card.
- The window is `--window-background`, cards are `--surface-card`, and everything that floats (menus,
  popovers, dialogs, surfaces) is `--surface-popover`.
- Hover is always `--fill-hover` and a selected item is always `--fill-selected`. The accent is kept for the
  main action, progress, switches and links. Green, yellow and red only tell a state.
- Buttons, chips, selects and fields have no border: the fill alone draws them, and a field shows the accent
  border only while focused. Borders are for containers (cards, windows, lists).
- One neutral button per card. Solid color is for the action that ends a popover or a surface.
- `src/components/particles/` draws the optional dashes behind the Hub: a pure simulation (a new behavior is a
  new `Influence`), its renderer and the canvas. They show only around a moving pointer, step aside, ripple
  outwards and settle back, and nothing is drawn while the pointer rests. No lines between them, and never gathered
  under the pointer. Text that sits directly on the window background carries `data-particle-shield`, which
  keeps them off it (`"box"` for an element with a translucent fill).
  They are off by default. **Ajustes › Aparência** turns them on and changes color (one color or RGB),
  look and motion, with a live preview. A new motion style is an entry in `STYLE_INFLUENCES`, a new slider is an
  entry in `ParticleRows`.
- A running build only shows in its card and progress bar. The window never changes color with a run.
- Text: sentence case, no headlines, no explanations of how the app works, no numbered steps.
- State changes fade in place with `useMotionTokens`. Size never
  changes on hover or selection.
- Must hold at 900x600 and at 125% UI scale: rows wrap, nothing is cut off, one vertical scroll.
- Every control is reachable by keyboard. Escape closes the popover first, then the surface.
