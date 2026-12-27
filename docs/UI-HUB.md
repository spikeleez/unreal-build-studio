# Hub UI contract

The app is one window with one page: the Hub. There is no sidebar, no tabs, no sub-tabs and no
other screen. Everything else is a **surface**: a single floating layer opened from the Hub.
`docs/UI-STANDARDS.md` still applies to components; this file says where things live.

## 1. Layout

```
┌ Title bar ──────────────────────────────────────────────────────────────┐
│ logo  Unreal Build Studio        [+ Adicionar ▾] [Atividade] [Ajustes] –□×│
├──────────────────────────── Hub (one centered column) ──────────────────┤
│  UE 5.9                                                              ⋯  │
│ ┌ Project card ───────────────────────────────────────────────────────┐ │
│ │ cover  Egg Smash                              tools (folder, UE…) ⋯ │ │
│ │        [⎇ develop] [v0.1.0.22] [Steam ●] [Drive ●]     ← chips      │ │
│ │        [Build] [Build + Steam] [Só Steam] [sequences…]  ← run bar   │ │
│ │        ✓ v0.1.0.21 · Development · há 3 h                ← status   │ │
│ └─────────────────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────────────┘
```

A card has exactly these rows. While its build runs, the run bar and the status line are replaced
in place by the live panel (stages, progress, console, cancel, Steam Guard prompt). When it ends,
the status line shows the result and the next useful action. Starting a build never navigates.

- **Chips say what the next build uses and are the door to change it.** Branch, version, Steam and
  destination each open their own thing. A chip shows its problem when it is not configured.
- **The run bar holds verbs only.** One click starts the run with what the chips show. The arrow
  next to a verb holds per-run choices (platform, configuration, Steam branch, depots, which build
  to upload). Nothing the user needs only once goes there.
- Every other option goes in the `Avançado` block of its surface, closed by default.

## 2. Where each thing lives

| Thing | Door | Presentation | Owner |
| --- | --- | --- | --- |
| Build, build + Steam, only Steam, sequences | Run bar | Buttons + popover | Build runs |
| Edit a sequence (Shipping to default, Development to a dev branch) | Run bar | Surface `sequence` | Build runs |
| Which finished build goes to Steam (history, Drive, folder, ZIP) | Arrow of Só Steam | Popover | Build runs |
| Publisher key of the default branch | Branch field of any Steam choice, surface `steam` | Inline (`SteamDefaultPublishField`) | Build runs |
| Branch of the build, pull yes/no | Branch chip | Popover | Git and versions |
| Repository, worktree, submodules, token | Footer link of the branch popover, `⋯` | Surface `git` | Git and versions |
| Version of the next build, rebuild of the same version | Version chip | Popover | Git and versions |
| Version rules (format, channel, INI sync) | Footer link of the version popover | Surface `version` | Git and versions |
| App ID, account, depots, default Steam branch | Steam chip, `⋯` | Surface `steam` | Steam |
| Steam Guard prompt | Live panel of the running card | Inline | Steam |
| Local folder or Google Drive, zip, naming | Destination chip, `⋯` | Surface `destination` | Shell |
| Engine, target, maps, cook and package flags, hooks | `⋯` › Configurar projeto | Surface `unreal` | Shell |
| Webhooks of the project | `⋯` › Notificações | Surface `notifications` | Shell |
| Schedules, queue and history | Title bar › Atividade, status line | Surface `activity` (one timeline) | Shell |
| Create or edit a schedule | Activity, `⋯` › Agendar build | Surface `schedule` | Shell |
| Live log | Live panel, activity entry | Surface `console` | Shell |
| Theme, language, updates, accounts, SDK, MCP | Title bar › Ajustes | Surface `settings` | Shell |

## 3. Surfaces

- One surface at a time. `openSurface` **replaces** the open one, it never stacks. A surface that
  sends the user to another one passes `returnTo`, and closing goes back there.
- Allowed on top of a surface: `ForgePopover` for a choice, `ForgeConfirmDialog` for a destructive
  action, native file pickers. Nothing else.
- No tabs inside a surface. One scroll, essential fields first, then `SurfaceAdvanced`.
- Everything autosaves through `changeProfile`. No Save, Back or Continue buttons.
- Presentations: `window` (centered, for configuring) and `panel` (right side, for consulting while
  the Hub stays visible).

```ts
// src/app/surfaces/surfaceTypes.ts
openSurface("steam");                                   // active project
openSurface("steam", { profileId: project.profile.id }); // activates that project first
openSurface("settings", { params: { section: "accounts" }, returnTo: "destination" });
closeSurface();
```

`openSurface` and `closeSurface` come from `useWorkspace()`. A surface is a component registered in
`src/app/surfaces/surfaceRegistry.tsx`; it reads the active project from `useWorkspace()` and draws
its content with the primitives of `src/components/surface/ForgeSurface.tsx`:
`SurfaceBody`, `SurfaceSection` (title + optional hint and action), `SurfaceAdvanced` (closed
disclosure, remembers its state per surface), `SurfaceRow` (label left, control right).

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

| Slot | File | Owner |
| --- | --- | --- |
| Run bar | `src/components/run/ProjectRunBar.tsx` | Build runs |
| Sequence editor | `src/components/run/SequenceSurface.tsx` | Build runs |
| Branch chip | `src/components/git/ProjectBranchChip.tsx` | Git and versions |
| Git surface | `src/components/git/GitSurface.tsx` | Git and versions |
| Version chip | `src/components/version/ProjectVersionChip.tsx` | Git and versions |
| Version surface | `src/components/version/VersionSurface.tsx` | Git and versions |
| Steam chip | `src/components/steam/ProjectSteamChip.tsx` | Steam |
| Steam surface | `src/components/steam/SteamSurface.tsx` | Steam |
| Steam Guard prompt | `src/components/steam/SteamGuardInline.tsx` | Steam |

Actions behind the slots live in one hook per domain, composed by `useAppController`:

| Hook | Holds | Owner |
| --- | --- | --- |
| `src/app/hooks/useProjectRuns.ts` | start, queue, upload, sequences | Build runs |
| `src/app/hooks/useGitActions.ts` | open a branch in the project folder, submodules | Git and versions |
| `src/app/hooks/usePipelineRun.ts` | progress, logs, outcome, Steam Guard state | Shell, Steam for the prompt |

Rules for a slot:

- It works for **any** card, not only the active project. Read from `project`, save with
  `saveSpecificProfile`, and call `refreshHubProject(profile.id)` after changing the repository.
- Chips use `ForgeChip` (icon, text, `tone`, optional caret). A chip is one line and at most 220px.
- One popover per chip or arrow. A popover never opens a second popover.
- A slot file and its folder belong to its owner. Need something from the shell? Message its thread.

## 5. Look and motion

- Each card takes its accent from the project cover, so a project is recognized by color. Inside a
  card use the `--profile-*` variables as usual; the card scopes them.
- One primary button per card. Other verbs are quiet buttons.
- Text: sentence case, no headlines, no explanations of how the app works, no numbered steps.
- State changes morph in place (`motion` layout animations with `useMotionTokens`). Size never
  changes on hover or selection.
- Must hold at 900x600 and at 125% UI scale: rows wrap, nothing is cut off, one vertical scroll.
- Every control is reachable by keyboard. Escape closes the popover first, then the surface.
