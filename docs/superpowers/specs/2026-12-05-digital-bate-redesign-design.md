# Digital Bate Redesign — Design Spec

**Date:** 2026-12-05
**Scope:** `apps/web` (Next.js) + `apps/mobile` (Flutter) visual layer only — no API/data/behavior changes.
**Status:** Proposed

---

## 1. Intent & Why

CampusFlow should feel like a *place*, not a dashboard — "a real life digital place". The current "Haramaya Daylight Ledger" system is clean but flat: hairline cards, no atmosphere, text-first lists. This redesign keeps the Ethiopian identity (forest green, ochre, warm limestone) but adds depth, warmth, and life: ambient gradients, glassy surfaces, photography-forward layouts, and tasteful motion.

## 2. Goals / Non-Goals / Anti-Goals

### Goals
1. **Atmosphere over flatness:** layered ambient gradients, soft shadows, glass/translucent surfaces, subtle grain — the UI feels like golden-hour campus, not a spreadsheet.
2. **Photography is the hero:** product/listing photos get large rounded tiles with soft depth; text becomes supporting.
3. **Consistent across platforms:** web (CSS tokens + Tailwind) and mobile (Flutter theme) share one visual language — same palette logic, same radii, same motion feel.
4. **Preserve product truth:** all existing copy, routes, data, and interactions stay; this is a visual-world replacement, not a feature change.
5. **Keep sunlight readability:** contrast ratios stay WCAG-AA; warmth comes from gradients/tints, not low-contrast pastels.

### Non-Goals
- No new pages, routes, or features.
- No backend/API changes.
- No changes to business logic, auth, payments.

### Anti-Goals
- No generic "AI slop": no random purple-blue gradients, no glassmorphism everywhere, no nested-card soup. Depth must be intentional and sparse.
- No legibility regressions for outdoor use.
- No heavy animation that janks low-end Android devices.

## 3. The New World: "Digital Bate"

### Palette evolution (keeps identity, adds range)
- **Canvas:** warm limestone `#FAF8F5` → richer "dawn" gradient base (`#FBF7F0 → #F3EDE2`) with faint topographic/hill-line SVG texture at low opacity.
- **Primary:** Haramaya Highland Forest `#14532D` deepened for headers; new "canopy" gradient `#14532D → #1E5631 → #2E7D46` for hero surfaces.
- **Secondary:** Harar Ochre `#B45309` kept; add "market glow" amber `#D97706` for highlights/badges.
- **New accents:** "Injera gold" `#C89B3C` (subtle warm highlight), "sky" `#7FB5A3` (teal-sage for info/links on dark surfaces).
- **Dark mode:** Obsidian-Pine stays, gains matching gradient depth.

### Signature elements
- **Hero band:** on the web home page — layered hills silhouette (SVG, forest→ochre dusk gradient), greeting headline in display type, floating glass search pill, ambient radial glows. Mobile home gets a condensed version.
- **Service constellation:** the 10 services rendered as a staggered grid of photo-rich tiles with soft lift shadows and icon badges, replacing text-card lists on home/directory.
- **Cards:** radius 16–20px, `0 1px 2px` hairline + soft `0 12px 32px -12px` ambient shadow, 1px inner highlight. Cards lift `translateY(-2px)` + shadow deepen on hover (web) / ripple (mobile).
- **Motion:** 150–250ms ease-out entrances (fade+rise), image scale 1.03 on hover, count-up on stats. `prefers-reduced-motion` respected; Flutter uses standard curves only.
- **Texture:** extremely subtle SVG noise/grain overlay on hero surfaces only.

### Typography
- Keep Archivo display + system body (no new font downloads — offline-first constraint). Increase display weight usage and tighten hero tracking; add `font-feature-settings` for tabular numbers where prices show.

## 4. Surface Plan

### Web (`apps/web`)
1. `app/globals.css` — new tokens: gradient utilities (`.bg-dawn`, `.bg-canopy`, `.glass`), ambient shadow vars, grain overlay class, reduced-motion guards.
2. `app/page.tsx` (home) — full hero rebuild: greeting, search, service constellation tiles, "happening now" strip.
3. Shared primitives — `Card`, `Badge`, `Button` get the new radius/shadow/hover language via tokens (not per-page hacks).
4. `app/directory/page.tsx`, `app/shop/[id]/page.tsx`, `app/housing/page.tsx` — adopt photo-tile layouts + card language (they already have images; restyle containers).
5. `components/layout/app-shell.tsx` — glass topbar treatment.

### Mobile (`apps/mobile`)
1. `lib/core/constants/app_colors.dart` + `app_theme.dart` — mirror new tokens: dawn gradient, canopy gradient, ambient shadows, radii.
2. `lib/widgets/` — card/button/chip primitives get new decoration language.
3. Home/explore screens — condensed hero header + service grid restyle.

## 5. Verification
- `pnpm typecheck`, `pnpm --filter @campusflow/web build`, `flutter analyze` must pass.
- Visual check via browser preview at desktop + mobile widths; `impeccable shot` screenshots where tooling allows.
- Contrast spot-check on new accent pairings.

## 6. Builder Calls (decided)

- **Service tile imagery:** reuse the seeded `/uploads/products/*.jpg` photos as category representatives (no new data model fields, no API changes). Each service maps to a fitting existing photo; fall back to the service icon on a gradient tile if a photo fails.
- **Dark-mode gradients:** dawn → `#0E1512 → #131C17`; canopy → `#14532D → #1B5E38 → #237A45` at same stops/direction as light mode.
- **"Happening now" strip:** horizontal scroll row consolidating the existing announcements + next shuttle departures already fetched on the home page — same data, new presentation (glass chips with thumbnail + time).
- **Hero greeting:** time-aware ("Good morning/afternoon/evening"), headline "Your campus, alive." Sub-line keeps existing platform description. No user-name personalization (not in current data fetch).
- **Staggered grid:** CSS grid with mixed tile sizes (some tiles span 2 rows) + slight vertical offset on alternating columns — no masonry library.
- **Inner highlight:** `box-shadow: inset 0 1px 0 rgba(255,255,255,.6)` on light cards; darker equivalent on dark.
- **Motion:** CSS-only entrances (`@keyframes fade-rise`, IntersectionObserver-free: animate on mount with `animation-delay` stagger ~60ms). Service tiles + cards only; no scroll-triggered libs. `prefers-reduced-motion` disables.
- **Glass topbar:** `backdrop-filter: blur(12px) saturate(1.4)`, background `rgba(250,248,245,.72)` light / `rgba(12,17,14,.72)` dark, hairline bottom border, always-on (not scroll-triggered).
- **Ambient glows:** two radial gradients behind hero content — ochre `#B45309` at 12% top-right, sage `#7FB5A3` at 10% bottom-left, `blur(60px)` sized ~40vw.
- **Hill texture:** hand-authored inline SVG contour paths, `stroke` at 4–6% opacity of foreground color, `position: fixed` on body, `pointer-events: none`, hidden on small screens to protect bandwidth.
- **Scope guard:** if a page resists the new card language without structural risk, keep its layout and apply tokens only — polish pass, not rewrite.
