# AGENTS.md — Sunbee Studio

Sunbee Studio — AI video production app built on a React 19 admin template: Vite 8 · TypeScript ~6 · Tailwind CSS v4 · React Router 8 · Base UI · react-i18next, with an Express 5 + better-sqlite3 backend (`server/`, types shared via `shared/types.ts`) and an Electron shell. Cookie-session auth; no global client store.

## Server and AI (`server/`)

- Each Video Studio step is a module in `server/modules/<step>/` (`routes.ts`, `tasks/`, `sources/`, `repo.ts`), listed in `server/modules/index.ts` and mounted at `/api/<mountPath>`. The frontend twin is `src/pages/main/studio/steps/<step>/`, listed in `steps/registry.ts`.
- Every video has a **format** (`videoFormat`: `image` = built from stills, the pipeline that can be made today) and a **genre** (`videoGenre`: comedy, storytelling, documentary, ad, sales, vlog, drama), both in `shared/video-format.ts`, chosen in the New video dialog. The format decides the studio steps (`STUDIO_STEP_KEYS`, `stepsFor()`), the scene rules (`formatRules()` in `script/schema.ts`) and the edit builder: `edit-plan/build-plan.ts` dispatches to the format's builder (`buildImagePlan` in `build-timeline.ts`), which lays the picture track and hands the rest to the shared `finish-plan.ts` (voice level, SFX, music, ambience, mix check, text motion, assembly). Don't add format-specific code to `finish-plan.ts`. Name it `videoGenre`, never `genre` (that's the free-text style genre of skills/analyses).
- Every AI call is a task: `defineTask({ key, module, label, prompts, run })` in the module's `tasks/`, run with `runTask`. Prompts come from `promptOf(ctx, task, slot)` (user override → global override → default), so never hard-code a prompt elsewhere. Call vendors only through `providerFor(ctx, provider)` (`server/services/ai/providers/`), and add skill/example/document context with `buildContext()` (`server/services/ai/context.ts`).
- Features outside the step pipeline use the same module shape and are listed in `featureModules` (`server/modules/index.ts`): their API mounts at `/api/<mountPath>` and their AI tasks get their own tab in Settings → Prompts (`FEATURE_PROMPT_TABS` in `settings/categories/prompts-section.tsx`). The first one is **AI training** (`server/modules/training/`).
- Research sources implement `ResearchSource` (`server/services/research/`); modules add their own via `registerResearchSource`.
- Data hierarchy: Project → Category → Video (`server/services/db/{projects,categories,videos}-repo.ts`, routes in `server/routes/`). All three are soft-deleted (`deleted_at`); a video counts as gone when it, its category or its project is deleted.
- Never trust an id from the client: before reading or writing under a project/category/video, check it with `getProject` / `getCategory` / `canAccessVideo` (owner or admin, not soft-deleted) and answer 404 otherwise. Routes taking an optional `videoId` mount `requireVideoAccess` (`server/middleware/require-access.ts`) after `requireAuth` (and after multer for uploads).
- Schema changes: append a numbered migration to `server/services/db/migrations.ts`. Never edit a shipped one.
- Uploaded binaries go through `server/services/storage/files.ts` (served by `GET /api/files/:id`).
- Client calls go through `src/lib/api-client.ts`.
- Test against a scratch data dir (`SUNBEE_DATA_DIR`), never the real `data/`. All of Sunbee's data lives in `data/` (db, files, cache, `videos/` from CapCut, `models/`, `python/`, `voice-engine-venv/`); big scratch copies go in `data/scratch/` (leave it out when copying `data/`). Nothing on C:'s user profile — it fills up.

### Topic rules (read before touching the area)

The detailed rules of each area are in `docs/agents/`. They bind as much as this file: **read the whole file before changing anything in its area**, and write new notes there, not here.

| Touching | Read | Never forget |
| --- | --- | --- |
| AI tasks' inputs, skills and `rules.md`, settings documents, AI source / queue, training, prompt budgets, `maxTokens` | `docs/agents/ai-and-skills.md` | Long material is never silently truncated; change a rule in `rules.md`, not in code |
| Shot planning, frame layout AI, sprites, puppets, living backgrounds, picture check, image tools | `docs/agents/pictures-and-shots.md` | `placeLayers`' prompt is frozen; a face sheet is never a layer |
| `edit-plan/` (builder, layout rules, diagnostics, scores), film standard, subtitles timing, MP4 drawn by code | `docs/agents/edit-builder.md` | No new layout rule without `rules/registry.ts` + a regression run; interpolate keyframes only through `keyframeValue` |
| Anything that reads a voice | `docs/agents/voice.md` | Always through `speakerOf`; the engine reads unknown `[notes]` aloud |
| Code videos (step "Thế giới" / "Giấy pop-up", Dựng / Phim), drawing styles, skill `papercraft`, `code-video/`, `edit-plan/code-film/` | `docs/agents/code-video.md` | Papercraft is one drawing style, not the format; never change a saved style; its skill outranks house rules; sound is Sunbee's |
| "Đóng gói" (title, thumbnail), viewer-retention reports | `docs/agents/packaging-retention.md` | Hard title rules live in `shared/packaging.ts` |
| CapCut templates, covers, "Tạo template", publishing to CapCut | `docs/agents/capcut-templates.md` | Never decrypt CapCut files or call its signed private API |
| Background-music library, waveforms | `docs/agents/music-library.md` | A video is never stored when taking its sound |

## Commands

| Command            | Purpose                                |
| ------------------ | -------------------------------------- |
| `npm run dev`      | Vite dev server                        |
| `npm run prod:deploy` | Type-check, build and freeze the code into `data/prod/releases/<time>` |
| `npm run prod`     | Run the frozen release on :4400 (same `data/`); dev edits never reach it; dev leaves background jobs to it; switches to a newly deployed release when idle (`/api/health` `busy` = 0) |
| `npm run prod:app` | Windows app (`release/win`) that opens this checkout's prod (starts it if needed) and reloads on each deploy (`electron/main/project-mode.ts`) |
| `npm run build`    | `tsc -b` + Vite production build       |
| `npm run lint`     | Oxlint + ESLint (`lint:fast` = Oxlint) |
| `npm run lint:fix` | Oxlint fixes, then ESLint fixes        |
| `npm run format`   | Prettier across the repo               |

There is no test suite. **Run `npm run build` and `npm run lint` after every change.**

## Where Things Live

```text
src/
├── App.tsx              # THE route registry (static imports, no lazy loading)
├── main.tsx             # StrictMode → BrowserRouter → ThemeProvider → HelmetProvider
│                        #   → I18nProvider → TooltipProvider → App
├── index.css            # All Tailwind v4 config: @theme tokens, @utility classes,
│                        #   dark variant, third-party CSS overrides
├── components/
│   ├── layout/app-layout/   # Dashboard shell (sidebar, header, Outlet)
│   │   └── sidebar/data.tsx # Sidebar sections + items (separate from routes)
│   ├── layout/layout-*/     # Shells for the six /layout-* example pages
│   ├── shared/              # Cross-route widgets: page-meta, page-breadcrumb,
│   │                        #   confirm-dialog, name-dialog, header controls, …
│   └── ui/                  # Flat Base UI primitives (button.tsx, dialog.tsx, …); no barrel
├── lib/                 # api-client.ts (all API calls), paths.ts (all app URLs)
├── pages/{main,others,support}/<feature>/   # Route features (categories only, see below)
│   └── main/            # The product; folders mirror the sidebar sections:
│       ├── dashboard/overview/   # "Production" → Overview (/)
│       ├── projects/             # "Production" → Projects list + detail/
│       ├── studio/               # Video studio (/studio?video=): step pipeline in steps/
│       ├── library/{media,documents,skills}/   # "Library" section
│       ├── library/training/     # AI training: learn skills from videos + documents, versions
│       ├── settings/, database-admin/          # "System" section
│       └── …                     # Template demo pages (sidebar shows them in dev only)
├── contexts/            # ThemeProvider / useTheme only
├── hooks/<hook-name>.ts # Custom hooks
├── i18n/                # i18next setup, hooks, locales (routing.ts), language metadata
├── messages/{en,vi}.json
├── icons/               # Shared SVG components + barrel; flag-*.svg via `?react`
└── utils/               # cn(), get-initials
```

Path alias: `@/*` → `src/*`.

## Routing

- `src/App.tsx` is the **only** source of routes. Folder structure does not generate URLs, and `pages/main`, `pages/others`, `pages/support` are organizational categories, **not** layout boundaries. Read `App.tsx` to see which layout wraps a page.
- Layout groups in `App.tsx`:
  - **`AppLayout`** (pathless): nearly all pages, including charts, maps, UI elements, and support. Nested layouts under it: `/ai-chat/*`, `/ai-settings/*` (index routes redirect to `text` / `account`), and the email `inbox-layout.tsx` (`/inbox`, `/inbox-details`). `AppLayout` applies full-height handling for `/ai-chat` and `/ai-settings`.
  - **`AuthLayout`** (`pages/others/auth/layout.tsx`): `/signin`, `/signup`, `/reset-password`, `/two-step-verification`. Demo forms only; no guards or sessions.
  - **No layout**: error/status pages (`/error-404`, `/error-500`, `/error-503`, `/coming-soon`, `/maintenance`, `/success`), `/layout-one`…`/layout-six` (own `SidebarProvider`), and the `/*` 404 fallback.
- No dynamic params, locale-prefixed URLs, loaders, or actions. A page about one record reads its id from the query string (`/projects/detail?id=…`, `/studio?video=…`). Import `Link`/hooks from `react-router`, never `react-router-dom`.
- Spell app URLs only in `src/lib/paths.ts`: `App.tsx` registers routes with `paths.*`, and links use `paths.*` or the builders (`projectUrl(id)`, `studioUrl(videoId)`). Retired URLs (`/video-studio/*`) redirect in `App.tsx`; keep such redirects when moving a page.

### Adding a page

1. Create a kebab-case folder under the fitting `pages/` category. Entry is a default export from `index.tsx` (or `page.tsx` when wrapping reusable content with metadata). Some groups export through barrels (`pages/main/pages`, `pages/others/auth`, `pages/main/empty-state`, AI settings, email, support-tickets); follow the neighbor.
2. Colocate page-only components, `data.ts`, `types.ts`, `schema.ts` in that folder. Do not create `src/components/<feature>/`.
3. Add `PageMeta` (`@/components/shared/page-meta`); inner pages usually add `PageBreadcrumb` too.
4. Add the URL to `src/lib/paths.ts`, then register the route in `App.tsx` under the right layout.
5. For navigation, add an item to the right section of `navSections` in `components/layout/app-layout/sidebar/data.tsx` **and** its label key `sidebar.items.<key>` to both message files (`en`, `vi`); a new section also needs `sidebar.groups.<key>`. An item is active on an exact `path` match, or at/below any of its `activePaths` (e.g. Projects stays active on `/projects/detail` and `/studio`).

## Components and State

- Files/folders lower-kebab-case; components PascalCase. Pages default-export; primitives/utilities named-export.
- Import primitives directly: `import { Button } from "@/components/ui/button";`.
- Extend primitives with Base UI composition, `cva` variants, `data-slot` attributes, and `cn()`. Don't introduce another component library pattern.
- Dialogs: controlled `open`/`onOpenChange` with `@/components/ui/dialog`. There is no `Modal` or `useModal`. For "type a name" and "are you sure?" use `NameDialog` / `ConfirmDialog` from `components/shared` (they handle submitting and errors). To start a new video anywhere, open `NewVideoDialog` (`pages/main/projects/new-video-dialog.tsx`).
- A page that shows one record keys its inner component by the id (`<StudioForVideo key={videoId} />`) instead of resetting state in an effect.
- **One sound at a time** (`src/lib/sound-focus.ts`, installed in `main.tsx`): any <audio>/<video> or `new Audio()` that starts with sound pauses every other sound in the app. A player that plays several sounds together puts them in one group (`soundGroup(el, name)` or `data-sound-group` on/around the element); a clock-driven or Web Audio player calls `claimSound(group, stop)` while it plays, so another sound stops its clock (else it would play its sounds again). Players must follow the element's "pause" event for their ▶/⏸ (and ignore the pause of an element they already replaced). Groups today: `capcut-template` (template preview), `threads-phone` (Threads preview), `studio-editor` (step 3's player).
- Theme: `useTheme` from `@/contexts` (`light` | `dark` | `auto`). Sidebar: `useSidebar` from `@/components/ui/sidebar`.
- Forms: React Hook Form + Zod resolver + colocated schema + `Field`/`FieldLabel`/`FieldError` from `@/components/ui/field`.
- Tables: TanStack Table **v9**. Copy patterns from `pages/main/tables/{basic-tables,data-tables}`, not from older-version docs.
- UI demo sections use `ComponentCard`.
- Tasks: local React state + React DnD (`HTML5Backend`); shared task UI in `pages/main/task/`, list/kanban specifics in their subfolders.
- ApexCharts/FullCalendar are used directly; no SSR guards or lazy wrappers.

## i18n

- Never reinitialize i18next (`src/i18n/config.ts`; provider mounted once in `main.tsx`).
- Locales: `en` and `vi` (`src/messages/{en,vi}.json`); add every new key to **both**. ICU syntax for interpolation/plurals.
- Use wrappers from `@/i18n`:

  ```tsx
  const t = useTranslations("feature.namespace");
  ```

  `getTranslations` outside components, `useLocale` / `useChangeLocale` for locale. There is no `useLanguage`.

- Some legacy demo text is hardcoded. Don't copy that; translate new or touched UI.

## Styling

- Tailwind v4 config lives only in `src/index.css`. Never add `tailwind.config.*`, CSS Modules, or CSS-in-JS.
- Prefer `@theme` tokens (`brand-*`, `font-outfit`, `text-heading-*`, `text-title-*`, `shadow-theme-*`, custom breakpoints, z-index tokens) and existing `@utility` classes (`menu-item-*`, `menu-dropdown-*`, `nav-icon-item-*`, `custom-scrollbar`, `no-scrollbar`, …) before adding new ones. New utilities need matching groups in `src/utils/cn.ts`.
- Always add `dark:` styles for new surfaces, text, borders, and states.
- There is no `error-*` color token: use `text-red-500 dark:text-red-400` for error text.
- RTL: use logical utilities (`ms/me`, `ps/pe`, `inset-s/e`, `border-s/e`, `text-start/end`, logical radius) and `rtl:` variants to flip directional icons/transforms.
- Third-party CSS overrides go in the matching section of `index.css`.

## Icons and Assets

- Shared icons: kebab-case `.tsx` component taking `IconProps`, exported from `src/icons/index.tsx`; import from `@/icons`. Feature-only icons may live in a colocated `icons.tsx`. Don't inline SVG markup in pages or primitives.
- Flags are SVGR default imports: `import Flag from "./flag-x.svg?react"`.
- `public/` assets use root-relative URLs (`/images/...`).

## Boundaries

- Ask before installing packages.
- Don't add route-level code splitting, auth guards, new providers, or a second routing/navigation source of truth without an explicit requirement.
- Promote code to `components/shared` or `components/ui` only when it is genuinely reused across routes.
