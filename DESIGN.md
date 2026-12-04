# CampusFlow — Design System & Craft Guidelines

> **Current world: "Digital Bate"** (2026-12-05). The flat "Daylight Ledger" look was replaced by an atmospheric, photo-forward system. Spec: `docs/superpowers/specs/2026-12-05-digital-bate-redesign-design.md`.

## Digital Bate Additions (Web `globals.css` utilities)

- **Canvas gradients:** `.bg-dawn` (`#FBF7F0→#F3EDE2`; dark `#0E1512→#131C17`) and `.bg-canopy` (`#14532D→#1E5631→#2E7D46`; dark `#14532D→#1B5E38→#237A45`).
- **Surfaces:** `.glass` (blur 12px + saturate 1.4, 72% bg alpha) for sticky chrome; `.card-lift` (radius 1rem, `var(--card-shadow)` ambient shadow, hover `translateY(-2px)` + deeper shadow) applied to the shared `Card` primitive.
- **Accents:** `--glow-ochre` `#B45309`, `--glow-sage` `#7FB5A3`, `--injera-gold` `#C89B3C`; `.ambient-glow-ochre` / `.ambient-glow-sage` radial utilities; `.badge-glow`.
- **Atmosphere:** `.grain` (SVG noise overlay, hero surfaces only), `.hill-texture` (inline SVG contour layer, hidden <640px), `.no-scrollbar` for horizontal strips.
- **Motion:** `@keyframes fade-rise` + `.animate-fade-rise` (240ms ease-out, `--stagger` delay var, mount-only). `prefers-reduced-motion` kill-switch unchanged.
- **Primitives:** `Button` default/primary = `.bg-canopy` + `.text-on-canopy`, radius xl, `active:scale-[0.98]`; `Badge` = full pill; `Navbar` topbar = `.glass`.
- **Signature components:** `components/hero-band.tsx` — `HeroBand` (dawn hero, time-aware greeting, glass search pill, hill SVG), `ServiceConstellation` (photo tiles over `/uploads/products/*` with icon fallback), `HappeningNowStrip` (glass chips: announcements + departures).

## Mobile (`apps/mobile`) Digital Bate tokens

- `AppColors.canopyGradient` / `darkCanopyGradient`, `dawnGradient`, `glowOchre`, `glowSage`, `injeraGold`.
- `AppColors.ambientShadow` / `darkAmbientShadow` — soft 1px + deep 32px ambient pair for cards.
- `AppTheme`: card radius 18, control radius 14, dark theme accents moved off indigo onto palette colors.
- `widgets/canopy_button.dart` — gradient primary CTA (`CanopyButton`).
- `core/utils/media_url.dart` — `resolveMediaUrl()` mirrors web `/uploads` resolution; `Product.imageUrl` parsed in `models/product.dart`.

---

## Design Language & Anti-AI Slop Rules (original charter, still binding)
CampusFlow rejects generic "AI slop" (random gradient cards, illegible low-contrast text, oversized floating rounded blobs, nested containers without clear hierarchy). Every visual element must serve student speed and sunlight clarity.

---

## Web Application (`apps/web`): Haramaya Daylight Ledger

### 1. Typography Hierarchy
- **Display / Headings (`.font-display`):** `Archivo, 'Segoe UI', system-ui, sans-serif` with tight tracking (`-0.025em`) and bold/black weights for crisp hierarchy without external network font dependencies.
- **Body & Controls:** System geometric/humanist sans (`'Segoe UI', system-ui, -apple-system, BlinkMacSystemFont, Roboto, sans-serif`) at `14px–16px` with `1.5` line-height.
- **Monospace (`.font-mono` + `.tabular-nums`):** Used exclusively for ETB pricing, USSD strings (`*127#`), order references, student IDs, and ticket verification codes.

### 2. Color Palette & Semantics (`apps/web/app/globals.css`)
- **Canvas & Surfaces (Daylight Light Default):**
  - `--background`: `#FAF8F5` (`40 29% 97%` Warm Limestone canvas for outdoor sunlight readability)
  - `--card` / `--popover`: `#FFFFFF` (Paper surface)
  - `--muted`: `#F2EFE9` (`39 21% 93%` Warm Stone well)
  - `--border` / `--input`: `#E2DDD5` (`37 18% 86%` Hairline Travertine border)
  - `--foreground`: `#161815` (`100 7% 9%` Deep Charcoal ink)
  - `--muted-foreground`: `#57534E` (`28 6% 32%` High-contrast Stone)
- **Brand & Operational Accents:**
  - `--primary`: `#14532D` (`144 61% 20%` Haramaya Highland Forest Green)
  - `--secondary`: `#B45309` (`28 90% 37%` Harar Ochre / Terracotta for transit and urgent calls to action)
  - `--destructive`: `#BE123C` (`347 77% 41%` Deep Rose-Crimson)
- **Dark Mode (`.dark`):** Obsidian-Pine (`#0C110E` canvas, `#141C17` card surface, `#F5F3EE` ink).

### 3. Layout, Primitives & Signature Stubs
- **Responsive Shell (`AppShell` & `PortalShell`):**
  - Student web routes (including `/merchant/register`) share `AppShell` (institutional top bar with live EAT clock, sticky desktop navbar + `More Campus` menu, mobile slide-over drawer, and sticky mobile bottom bar).
  - Merchant (`/merchant/(portal)/*`) and Admin (`/admin/*`) portals enforce role-gated access (`merchant`, `campus_admin`, `campus_moderator`, `admin`) via `PortalShell` with responsive mobile drawers.
- **Perforated Ticket Stub (`TicketStub`):** Shared two-zone QR stub with dashed divider and side notches used across Student Digital ID, Shuttle Boarding Passes, Pickup Order Passes, Appointment Passes, and Event Tickets.
- **Touch & Feedback:** Minimum `44x44px` interactive targets on mobile, Radix `Dialog` + `ConfirmDialog` + `ToastProvider` (zero native `alert()` or `confirm()` dialogs), crisp `1px` borders without heavy shadows.

---

## Mobile Application (`apps/mobile`): Haramaya Daylight Ledger Alignment

### 1. Unified Mobile Token Hierarchy (`lib/core/constants/app_colors.dart`)
- **Canvas & Surface:**
  - `AppColors.background`: `0xFFFAF8F5` (Warm Limestone Canvas for sunlight readability on mobile screens).
  - `AppColors.surface`: `0xFFFFFFFF` (Crisp Paper Card Surface).
  - `AppColors.border`: `0xFFE2DDD5` (Hairline Travertine Border, `1px` crisp outlines).
  - `AppColors.muted`: `0xFFF2EFE9` (Warm Stone Well for input fills and unselected filter chips).
- **Brand Palette:**
  - `AppColors.primary`: `0xFF14532D` (Haramaya Highland Forest Green).
  - `AppColors.primaryLight`: `0xFFF0FDF4` (Daylight Green tint for active state pills and badges).
  - `AppColors.primaryDark`: `0xFF052E16` (Deep Pine for high-contrast headers).
  - `AppColors.secondary`: `0xFFB45309` (Harar Ochre / Terracotta for urgent actions, transit, and badges).
  - `AppColors.secondaryLight`: `0xFFFEF3C7` (Amber-gold tint).
- **Semantics:**
  - `AppColors.success` / `successBg`: `0xFF15803D` / `0xFFDCFCE7` (Emerald).
  - `AppColors.warning` / `warningBg`: `0xFFB45309` / `0xFFFEF3C7` (Ochre Amber).
  - `AppColors.danger` / `dangerBg`: `0xFFBE123C` / `0xFFFFE4E6` (Deep Crimson Rose).
- **Ink & Typography:**
  - `AppColors.textPrimary`: `0xFF161815` (Deep Charcoal Ink).
  - `AppColors.textSecondary`: `0xFF57534E` (High-contrast Stone).
  - `AppColors.textMuted`: `0xFF78716C` (Medium Stone).

### 2. Signature Mobile Widgets
- **Perforated Ticket Stub (`PerforatedTicketStub`):** Custom-painted ticket component with circular side cutouts, dashed ticket divider line, high-contrast QR pass container, and tabular metadata grid. Used across check-in passes, cafeteria meal tickets, and appointment bookings.
- **Physical Touch Target Standards:** Minimum `44x44px` (recommended `48px`) touch targets on all interactive cards, icon buttons, and action buttons.
- **Elevation & Shadowcraft:** Zero blur-heavy elevation cards; strictly single-elevation hairline borders (`Border.all(color: AppColors.border)`) with subtle daylight diffusion (`AppColors.softShadow`).
