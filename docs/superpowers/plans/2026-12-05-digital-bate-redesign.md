# Digital Bate Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the flat "Daylight Ledger" look with the "Digital Bate" world — atmospheric gradients, glass surfaces, photo-forward cards, tasteful motion — across `apps/web` and `apps/mobile`, with zero API/data/route changes.

**Architecture:** Token-first redesign. Web gets new CSS custom properties + utilities in `globals.css`, then primitives (`Card`, `Button`, `Badge`) and `AppShell` adopt them, then page-level rebuilds (home hero, directory/shop/housing). Mobile mirrors the same palette/gradient/shadow values in `AppColors`/`AppTheme`, then restyles home/explore and shared widgets. All values come from the spec; nothing invents new colors outside the documented palette.

**Tech Stack:** Next.js 14 + Tailwind (CSS vars, arbitrary values), Flutter 3 + Material 3.

**Spec:** `docs/superpowers/specs/2026-12-05-digital-bate-redesign-design.md`

## Global Constraints

- No API, route, data-model, or copy changes beyond the hero greeting specified in the spec.
- All colors from spec palette: dawn `#FBF7F0→#F3EDE2`, canopy `#14532D→#1E5631→#2E7D46`, ochre `#B45309`, amber `#D97706`, injera gold `#C89B3C`, sage `#7FB5A3`; dark dawn `#0E1512→#131C17`, dark canopy `#14532D→#1B5E38→#237A45`.
- WCAG-AA contrast maintained; warm depth via gradients/tints, never low-contrast pastels.
- Motion: 150–250ms ease-out, CSS keyframes `fade-rise` with ~60ms stagger on mount only; `prefers-reduced-motion` already kills animations in globals.css — keep it working.
- Card language: radius 16–20px, hairline border + `0 1px 2px` base + `0 12px 32px -12px` ambient shadow, `inset 0 1px 0` highlight, hover `translateY(-2px)`.
- Service tiles reuse existing `/uploads/products/*.jpg` photos with icon fallback.
- Mobile must stay smooth on low-end Android: no blur-heavy effects, standard curves only.

## Review Focus

- Hero on mobile widths (<640px): hills SVG hidden, glows must not cause horizontal overflow — test at 375px.
- `.glass` topbar over scrolling content: `backdrop-filter` needs an opaque-enough fallback background or text becomes unreadable.
- Dark mode: every new token needs a `.dark` counterpart or components render light-on-light.
- `prefers-reduced-motion`: new keyframes must not bypass the existing global kill-switch.
- Image tiles with missing/broken `imageUrl`: must fall back to icon on gradient, never show broken-image icon.

---

### Task 1: Web Design Tokens & Atmosphere (`apps/web/app/globals.css`)

**Files:**
- Modify: `apps/web/app/globals.css`

**Interfaces:**
- Produces CSS utilities consumed by Tasks 2–4:
  - `.bg-dawn` — `linear-gradient(180deg,#FBF7F0,#F3EDE2)` (dark: `#0E1512→#131C17`)
  - `.bg-canopy` — `linear-gradient(135deg,#14532D,#1E5631 55%,#2E7D46)` (dark: `#14532D→#1B5E38→#237A45`)
  - `.text-on-canopy` — `#F5F3EE`
  - `.glass` — `backdrop-filter: blur(12px) saturate(1.4); background: hsl(var(--background)/0.72)` + `.dark` `rgba(12,17,14,.72)` equivalent via var
  - `.card-lift` — the card shadow/highlight/radius language as a utility
  - `.ambient-glow-ochre` / `.ambient-glow-sage` — radial-gradient utilities (ochre 12% top-right ~40vw blur 60px; sage 10% bottom-left)
  - `.grain` — subtle SVG noise overlay class (hero surfaces only)
  - `@keyframes fade-rise` + `.animate-fade-rise` with `animation-delay` custom prop support
  - `.hill-texture` — fixed-position inline-SVG contour layer class (`pointer-events:none`, hidden below `sm`)
- New CSS vars: `--glow-ochre`, `--glow-sage`, `--highlight` (inner-highlight color per theme).

- [ ] **Step 1:** Add all tokens/utilities/keyframes above to `globals.css` inside `@layer utilities` (and `@layer base` for vars). Use `hsl(var(--...))`-compatible vars where theming matters; hardcode the spec hexes inside gradient utilities.
- [ ] **Step 2:** Verify: `pnpm --filter @campusflow/web exec tsc --noEmit` passes (CSS-only change; also run `pnpm --filter @campusflow/web build` later in Task 4 — build here optional).
- [ ] **Step 3:** Commit `feat(web): add Digital Bate design tokens and atmosphere utilities`.

### Task 2: Web Primitives & Shell (`card.tsx`, `button.tsx`, `badge.tsx`, `app-shell.tsx`)

**Files:**
- Modify: `apps/web/components/ui/card.tsx`, `apps/web/components/ui/button.tsx`, `apps/web/components/ui/badge.tsx`
- Modify: `apps/web/components/layout/app-shell.tsx`

**Interfaces:**
- Consumes: Task 1 utilities (`.card-lift`, `.glass`, `.bg-canopy` variants).
- Produces: `Card` gains ambient shadow + hover lift + 18px radius via class merge (keep `border-border`); `Button` primary variant gets canopy gradient background with `text-on-canopy`; `Badge` gets slightly larger radius (full pill already) + optional glow variant class `.badge-glow`; `AppShell` topbar/nav gets `.glass` + hairline bottom border.

- [ ] **Step 1:** Update `Card` base classes to the card-lift language (radius `rounded-2xl`, shadow via `shadow-[0_1px_2px_rgba(22,24,21,0.05),0_12px_32px_-12px_rgba(22,24,21,0.14)]`, `hover:-translate-y-0.5 hover:shadow-[...]` transition 200ms; add `dark:` variants using white-alpha shadows).
- [ ] **Step 2:** Update `Button` primary to `bg-canopy` gradient (`bg-[image:var(--canopy-gradient)]` or the Task 1 utility class), keep secondary/outline/ghost variants but align radius to 12px and add subtle active scale `active:scale-[0.98]`.
- [ ] **Step 3:** Update `Badge` radius to `rounded-full` + add `.badge-glow` utility usage for accent badges (amber tint bg + ochre text on light).
- [ ] **Step 4:** Update `AppShell` header/nav container to `.glass` sticky topbar with `border-b border-border/60`.
- [ ] **Step 5:** Verify `pnpm --filter @campusflow/web exec tsc --noEmit` + eyeball via dev server at localhost:3000.
- [ ] **Step 6:** Commit `feat(web): apply Digital Bate language to primitives and app shell`.

### Task 3: Web Home Hero Rebuild (`apps/web/app/page.tsx`)

**Files:**
- Modify: `apps/web/app/page.tsx` (hero + service grid sections only; keep all data fetching and other sections' logic)

**Interfaces:**
- Consumes: Task 1–2 utilities; existing fetched data (`trips`, `businesses`, `announcements`, `studentMe`, `walletMe`).
- Produces: New sections — `HeroBand` (inline in page or `components/hero-band.tsx` if file grows >~150 lines), `ServiceConstellation`, `HappeningNowStrip`.

- [ ] **Step 1:** Build `HeroBand`: full-width `.bg-dawn` section with `.ambient-glow-ochre`/`.ambient-glow-sage`, `.hill-texture` SVG contour layer (inline `<svg>` with 3–4 smooth hill paths, `stroke` foreground at ~5% opacity), time-aware greeting (`Good morning/afternoon/evening` from `new Date().getHours()`), headline "Your campus, alive." in `font-display` tight tracking, existing platform sub-line, and the existing search input restyled as a glass pill (`.glass rounded-full`).
- [ ] **Step 2:** Build `ServiceConstellation`: replace/augment the service shortcuts with a responsive grid (`grid-cols-2 sm:grid-cols-3 lg:grid-cols-4`) of photo tiles — each tile `aspect-[4/3]`, image from a curated map of the 10 services to existing `/uploads/products/*.jpg` paths (resolve via `resolveMediaUrl`), `object-cover`, gradient scrim bottom, service icon + label overlay, `.card-lift` hover, `onError` fallback to icon-on-`.bg-canopy` tile. Stagger via `animation-delay: ${i*60}ms` + `.animate-fade-rise`.
- [ ] **Step 3:** Build `HappeningNowStrip`: horizontal `overflow-x-auto` row of glass chips combining existing announcements (Megaphone icon + title) and next 3 trip departures (Bus icon + route + time), `snap-x` scroll, hidden scrollbar utility.
- [ ] **Step 4:** Wire greeting/search/strips into existing page layout inside `AppShell`; remove or demote the old hero markup being replaced (keep wallet/student cards — restyle via primitives only).
- [ ] **Step 5:** Verify `pnpm --filter @campusflow/web exec tsc --noEmit` + `pnpm --filter @campusflow/web build`; view at localhost:3000 desktop + 375px.
- [ ] **Step 6:** Commit `feat(web): rebuild home page with Digital Bate hero and service constellation`.

### Task 4: Web Inner Pages Restyle (`directory`, `shop/[id]`, `housing`)

**Files:**
- Modify: `apps/web/app/directory/page.tsx`, `apps/web/app/shop/[id]/page.tsx`, `apps/web/app/housing/page.tsx`

**Interfaces:**
- Consumes: Task 1–2 utilities; existing `ProductThumbnail`/`resolveMediaUrl` patterns already in these files.
- Produces: Photo-forward tile layouts consistent with Task 3 tiles.

- [ ] **Step 1:** `directory/page.tsx`: shop cards get `.card-lift` treatment (inherited from Card), popular-item pills become mini photo chips (`w-6 h-6 rounded-md object-cover` + name), category filter chips get pill + `.bg-canopy` active state.
- [ ] **Step 2:** `shop/[id]/page.tsx`: product grid → photo tiles `aspect-square` top image (existing `ProductThumbnail`, enlarge), name/price overlay card below; keep add-to-cart logic untouched.
- [ ] **Step 3:** `housing/page.tsx`: listing cards keep structure; image area gets rounded-top `aspect-[16/10]` + subtle zoom on hover; amenity icons get sage-tinted badges.
- [ ] **Step 4:** Verify `pnpm --filter @campusflow/web exec tsc --noEmit` + `pnpm --filter @campusflow/web build`; spot-check all three routes.
- [ ] **Step 5:** Commit `feat(web): apply Digital Bate photo-tile language to directory, shop, and housing`.

### Task 5: Mobile Tokens & Theme (`app_colors.dart`, `app_theme.dart`)

**Files:**
- Modify: `apps/mobile/lib/core/constants/app_colors.dart`
- Modify: `apps/mobile/lib/core/theme/app_theme.dart`

**Interfaces:**
- Produces:
  - `AppColors.dawnGradient` (`Color(0xFFFBF7F0)→Color(0xFFF3EDE2)`), `AppColors.canopyGradient` (`0xFF14532D→0xFF1E5631→0xFF2E7D46`), `AppColors.glowOchre = Color(0xFFB45309)`, `AppColors.glowSage = Color(0xFF7FB5A3)`, `AppColors.injeraGold = Color(0xFFC89B3C)`
  - `AppColors.ambientShadow` — `BoxShadow(color: Color(0xFF161815).withValues(alpha:0.14), blurRadius:32, offset: Offset(0,12))` + keep `softShadow` for compatibility
  - Dark variants of gradients in theme (dark canopy `0xFF14532D→0xFF1B5E38→0xFF237A45`).
- `AppTheme.lightTheme`/`darkTheme`: card radius → 18, buttons radius → 14, primary `ElevatedButton` uses `canopyGradient` via `gradient` not possible on ElevatedButton — use `Container`-free approach: keep solid `primary` but add `elevation:0` + rely on card shadows; OR switch primary buttons to a small `CanopyButton` widget in `lib/widgets/`.

- [ ] **Step 1:** Add new color constants + gradients + `ambientShadow` to `app_colors.dart`.
- [ ] **Step 2:** Update `app_theme.dart`: cardTheme radius 18 + subtle border; button radii 14; keep colorScheme seeds (primary already forest green); add `splashFactory`/hover consistency; fix dark theme's stray `Color(0xFF6366F1)` indigo accents → `AppColors.secondary`/ochre equivalents (spec palette has no indigo — this is a required consistency fix).
- [ ] **Step 3:** Create `lib/widgets/canopy_button.dart` — `Container` with `canopyGradient` decoration, radius 14, white bold text, `InkWell` ripple clipped by `BorderRadius`; expose `CanopyButton({required String label, required VoidCallback onPressed, IconData? icon})`.
- [ ] **Step 4:** Verify `cd apps/mobile && flutter analyze` clean.
- [ ] **Step 5:** Commit `feat(mobile): add Digital Bate color tokens, gradients, and canopy button`.

### Task 6: Mobile Home/Explore Restyle

**Files:**
- Modify: `apps/mobile/lib/screens/home_navigation_screen.dart` (and the home tab widget it hosts — locate via imports)
- Modify: `apps/mobile/lib/screens/explore/explore_screen.dart` (or actual path under `lib/screens/explore/`)
- Modify: `apps/mobile/lib/widgets/` shared card/chip widgets as needed

**Interfaces:**
- Consumes: Task 5 tokens/widgets.
- Produces: Condensed hero header (canopy gradient container, greeting text, glass-ish search field using `surface` at 80% alpha), service grid using photo tiles (reuse product image URLs via existing API models — `Product.imageUrl`/`Business` payloads; resolve relative `/uploads/...` against API base URL — check `api_client.dart` for base URL constant and add a `resolveMediaUrl` equivalent if absent), cards with `ambientShadow` + 18px radius.

- [ ] **Step 1:** Inspect `home_navigation_screen.dart` + explore screen structure; identify the service-shortcut and business-card widgets to restyle.
- [ ] **Step 2:** Add `String? resolveMediaUrl(String? path)` helper (put in `lib/core/utils/` next to `formatters.dart`): returns null for null/empty, passes through `http(s)`/`data:`, else prepends API origin stripped of `/api/v1` (mirror web logic).
- [ ] **Step 3:** Restyle home header → canopy gradient hero block with greeting + search; service shortcuts → 2-col photo grid tiles (image top, label bottom, radius 18, ambientShadow).
- [ ] **Step 4:** Restyle explore/business cards → image-top cards radius 18 + ambientShadow; replace primary CTAs on these screens with `CanopyButton`.
- [ ] **Step 5:** Verify `flutter analyze` + `flutter test` (existing tests must pass).
- [ ] **Step 6:** Commit `feat(mobile): restyle home and explore with Digital Bate hero and photo tiles`.

### Task 7: Final Verification & Polish

**Files:** none new.

- [ ] **Step 1:** `pnpm typecheck` — all 5 packages pass.
- [ ] **Step 2:** `pnpm --filter @campusflow/web build` — clean.
- [ ] **Step 3:** `cd apps/mobile && flutter analyze && flutter test` — clean.
- [ ] **Step 4:** Visual pass: browser preview at `http://localhost:3000` — check home hero, directory, one shop page, housing at desktop + ~375px width; confirm no horizontal overflow, glass topbar readable, images load, dark mode tokens coherent (toggle if app supports).
- [ ] **Step 5:** Fix any visual defects found; commit `fix(web,mobile): Digital Bate polish pass` if changes needed.
- [ ] **Step 6:** Update `DESIGN.md` — replace/extend with Digital Bate token documentation so future work follows the new world.
