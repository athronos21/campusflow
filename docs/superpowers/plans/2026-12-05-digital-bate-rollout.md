# Digital Bate Rollout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply the Digital Bate atmospheric design system (gradients, glass-morphism, ambient glows, motion, hill textures) across all web pages — student-facing, admin, and merchant portals.

**Architecture:** Upgrade shared UI primitives (PageHeader, Card, Badge) to support Digital Bate variants, create a reusable DigitalBateHero component, then systematically apply these patterns to pages in priority order (directory → marketplace → transport → secondary student pages → auth → admin/merchant portals).

**Tech Stack:** React, Next.js, Tailwind CSS, TypeScript, Radix UI primitives

**Spec:** `docs/superpowers/specs/2026-12-05-digital-bate-rollout-design.md`

## Global Constraints

- Must maintain existing Tailwind class patterns and utility structure
- Must respect existing component prop interfaces (no breaking changes)
- Must work with existing image resolution patterns (`/uploads/products/*`)
- Must maintain dark mode support (digital-bate has dark variants defined in globals.css)
- Must preserve mobile responsiveness (current breakpoints and patterns)
- Cannot add new external dependencies (keep build size minimal)
- Must use existing Digital Bate utilities from globals.css (`.bg-dawn`, `.bg-canopy`, `.glass`, `.card-lift`, `.ambient-glow-ochre`, `.ambient-glow-sage`, `.badge-glow`, `.grain`, `.animate-fade-rise`)
- Hill texture must be hidden on screens < 640px (`hidden sm:block`)
- Fade-rise animation stagger base is 60ms

## Review Focus

1. **Dark mode rendering:** All Digital Bate elements (gradients, glass, glows) must render correctly in dark mode. Test each component with `.dark` class applied.
2. **Mobile responsiveness:** Hill texture must be hidden on mobile (< 640px). Glass effects must not break on small screens. Grid layouts must adapt correctly.
3. **Performance:** Ambient glows (`blur-3xl`) must not cause performance regression. Lighthouse scores must be maintained or improved.
4. **Accessibility:** Contrast ratios must meet WCAG AA standards. Reduced-motion preference must disable animations.
5. **Backward compatibility:** Existing PageHeader, Card, Badge usage without new props must continue to work unchanged.

---

## File Structure

### New Components
- `apps/web/components/ui/hill-texture.tsx` — Extracted HillTexture SVG component (hidden < 640px)
- `apps/web/components/ui/digital-bate-hero.tsx` — Reusable hero component with gradient, hill texture, ambient glows

### Modified Shared Components
- `apps/web/components/ui/card.tsx` — Add optional `lift` prop (default true) and `variant` prop for atmospheric variant
- `apps/web/components/ui/badge.tsx` — Add optional `glow` boolean prop
- `apps/web/components/layout/page-header.tsx` — Add optional `variant` prop ('default' | 'digital-bate')

### Modified Pages (Digital Bate Application)
- `apps/web/app/directory/page.tsx` — Add DigitalBateHero, upgrade PageHeader, glass search bar, card-lift, fade-rise
- `apps/web/app/marketplace/page.tsx` — Add DigitalBateHero, upgrade PageHeader, glass search/filter, card-lift, fade-rise
- `apps/web/app/transport/page.tsx` — Add DigitalBateHero, upgrade PageHeader, glass tabs, card-lift, fade-rise
- `apps/web/app/profile/page.tsx` — Upgrade PageHeader, glass wallet card, card-lift
- `apps/web/app/learning/page.tsx` — Add DigitalBateHero, upgrade PageHeader, card-lift, fade-rise
- `apps/web/app/events/page.tsx` — Add DigitalBateHero, upgrade PageHeader, glass cards, card-lift, fade-rise
- `apps/web/app/housing/page.tsx` — Add DigitalBateHero, upgrade PageHeader, card-lift
- `apps/web/app/bookings/page.tsx` — Upgrade PageHeader, glass cards, card-lift
- `apps/web/app/login/page.tsx` — Add dawn gradient background, glass form container, fade-rise
- `apps/web/app/register/page.tsx` — Add dawn gradient background, glass form container, fade-rise
- `apps/web/app/admin/*/page.tsx` — Upgrade PageHeader, glass filters, card-lift, fade-rise (multiple admin subpages)
- `apps/web/app/merchant/*/page.tsx` — Upgrade PageHeader, glass filters, card-lift, fade-rise (multiple merchant subpages)

---

### Task 1: Extract HillTexture Component

**Files:**
- Create: `apps/web/components/ui/hill-texture.tsx`
- Test: Manual visual verification

**Interfaces:**
- Consumes: None
- Produces: `HillTexture` component (exported)

- [ ] **Step 1: Create `HillTexture` component in `apps/web/components/ui/hill-texture.tsx`**

Copy the inline SVG from `hero-band.tsx` lines 57-73 into a new component. Add `hidden sm:block` class to hide on mobile (< 640px). Export as default.

```tsx
export function HillTexture() {
  return (
    <svg
      className="absolute inset-0 h-full w-full hidden sm:block"
      viewBox="0 0 1440 400"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <g fill="none" stroke="currentColor" strokeWidth="1.5" className="text-foreground">
        <path d="M0,320 C180,260 320,300 520,250 C720,200 860,280 1080,230 C1240,195 1360,240 1440,210 L1440,400 L0,400 Z" opacity="0.5" />
        <path d="M0,350 C200,310 380,340 600,300 C820,260 980,330 1200,290 C1320,270 1400,300 1440,285 L1440,400 L0,400 Z" opacity="0.35" />
        <path d="M0,280 C160,230 340,270 540,220 C740,175 900,250 1120,205 C1280,175 1380,215 1440,195" opacity="0.4" />
        <path d="M0,240 C200,200 420,235 640,195 C860,158 1040,220 1260,185 C1350,170 1410,195 1440,182" opacity="0.3" />
      </g>
    </svg>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/web/components/ui/hill-texture.tsx
git commit -m "feat: extract HillTexture component from hero-band"
```

---

### Task 2: Create DigitalBateHero Component

**Files:**
- Create: `apps/web/components/ui/digital-bate-hero.tsx`
- Modify: `apps/web/components/hero-band.tsx` — Import and use HillTexture instead of inline

**Interfaces:**
- Consumes: `HillTexture` from Task 1
- Produces: `DigitalBateHero` component (exported)

- [ ] **Step 1: Create `DigitalBateHero` component in `apps/web/components/ui/digital-bate-hero.tsx`**

Interface:
```tsx
interface DigitalBateHeroProps {
  variant: 'dawn' | 'canopy';
  includeHillTexture?: boolean; // default true
  includeAmbientGlows?: boolean; // default true
  children: React.ReactNode;
  className?: string;
}
```

Implementation:
- Wrapper `section` with `.bg-dawn` or `.bg-canopy` based on variant
- Optional `.grain` class
- If `includeAmbientGlows`, add two ambient glow divs (ochre top-right, sage bottom-left) using `.ambient-glow-ochre` and `.ambient-glow-sage`
- If `includeHillTexture`, render `HillTexture` component
- Render children with relative z-index for layering
- Support custom className

- [ ] **Step 2: Update `hero-band.tsx` to use extracted `HillTexture`**

Import `HillTexture` from `components/ui/hill-texture` and replace the inline SVG with the component.

- [ ] **Step 3: Commit**

```bash
git add apps/web/components/ui/digital-bate-hero.tsx apps/web/components/hero-band.tsx
git commit -m "feat: create DigitalBateHero component and refactor hero-band to use HillTexture"
```

---

### Task 3: Enhance Card Component with Atmospheric Variant

**Files:**
- Modify: `apps/web/components/ui/card.tsx`

**Interfaces:**
- Consumes: None
- Produces: Enhanced `Card` component with `lift` and `variant` props

- [ ] **Step 1: Add `lift` and `variant` props to Card component**

Add to Card props interface:
```tsx
interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  lift?: boolean; // default true
  variant?: 'default' | 'atmospheric';
}
```

Update Card className logic:
- If `lift={false}`, remove `hover:-translate-y-0.5` and `hover:shadow-[var(--card-shadow-hover)]` from className
- If `variant="atmospheric"`, keep default behavior (existing shadow/lift already atmospheric enough per design)

Preserve existing default behavior (lift=true, variant='default') to maintain backward compatibility.

- [ ] **Step 2: Commit**

```bash
git add apps/web/components/ui/card.tsx
git commit -m "feat: add lift and variant props to Card component"
```

---

### Task 4: Enhance Badge Component with Glow Prop

**Files:**
- Modify: `apps/web/components/ui/badge.tsx`

**Interfaces:**
- Consumes: None
- Produces: Enhanced `Badge` component with `glow` prop

- [ ] **Step 1: Add `glow` boolean prop to Badge component**

Add to BadgeProps interface:
```tsx
interface BadgeProps extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {
  glow?: boolean;
}
```

Update Badge component to conditionally add `.badge-glow` class when `glow={true}`.

- [ ] **Step 2: Commit**

```bash
git add apps/web/components/ui/badge.tsx
git commit -m "feat: add glow prop to Badge component"
```

---

### Task 5: Enhance PageHeader with Digital Bate Variant

**Files:**
- Modify: `apps/web/components/layout/page-header.tsx`

**Interfaces:**
- Consumes: None
- Produces: Enhanced `PageHeader` component with `variant` prop

- [ ] **Step 1: Add `variant` prop to PageHeader component**

Add to PageHeaderProps interface:
```tsx
export interface PageHeaderProps {
  title: string;
  description?: string;
  badge?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  variant?: 'default' | 'digital-bate';
}
```

When `variant="digital-bate"`:
- Add dawn gradient background (`.bg-dawn`)
- Add hill texture (render `HillTexture` component)
- Add ambient glows (ochre and sage)
- Add grain texture (`.grain`)
- Ensure text remains readable with proper z-index layering

Preserve existing default behavior (variant='default') for backward compatibility.

- [ ] **Step 2: Commit**

```bash
git add apps/web/components/layout/page-header.tsx
git commit -m "feat: add digital-bate variant to PageHeader component"
```

---

### Task 6: Apply Digital Bate to Directory Page

**Files:**
- Modify: `apps/web/app/directory/page.tsx`

**Interfaces:**
- Consumes: `DigitalBateHero`, `PageHeader` (digital-bate variant), `Card` (lift/atmospheric), `Badge` (glow)
- Produces: Updated directory page with Digital Bate atmosphere

- [ ] **Step 1: Add DigitalBateHero to directory page**

Import `DigitalBateHero` from `components/ui/digital-bate-hero`. Add at top of content with `variant="dawn"` (academic/calm theme). Include hill texture and ambient glows.

- [ ] **Step 2: Upgrade PageHeader to digital-bate variant**

Set `variant="digital-bate"` on PageHeader.

- [ ] **Step 3: Apply glass-morphism to search/filter bar**

Add `.glass` class to the filter/search bar container (the rounded-xl border border-border bg-card p-4 div).

- [ ] **Step 4: Apply card-lift to merchant cards**

Ensure Card components have `lift={true}` (default) or explicitly set it. Add `variant="atmospheric"` for enhanced shadow depth.

- [ ] **Step 5: Add ambient glow to verified badges**

Add `glow={true}` to the verified status Badge in merchant cards.

- [ ] **Step 6: Add fade-rise animation with stagger to merchant grid**

Add `.animate-fade-rise` class to each merchant card. Add inline style `style={{ ['--stagger' as string]: '${index * 60}ms' }}` for staggered animation.

- [ ] **Step 7: Commit**

```bash
git add apps/web/app/directory/page.tsx
git commit -m "feat: apply Digital Bate atmosphere to directory page"
```

---

### Task 7: Apply Digital Bate to Marketplace Page

**Files:**
- Modify: `apps/web/app/marketplace/page.tsx`

**Interfaces:**
- Consumes: `DigitalBateHero`, `PageHeader` (digital-bate variant), `Card` (lift/atmospheric), `Badge` (glow)
- Produces: Updated marketplace page with Digital Bate atmosphere

- [ ] **Step 1: Add DigitalBateHero to marketplace page**

Import `DigitalBateHero`. Add at top with `variant="canopy"` (shopping/transactional theme). Include hill texture and ambient glows.

- [ ] **Step 2: Upgrade PageHeader to digital-bate variant**

Set `variant="digital-bate"` on PageHeader.

- [ ] **Step 3: Apply glass-morphism to search and category filter bar**

Add `.glass` class to the search/filter container.

- [ ] **Step 4: Apply card-lift to product cards**

Ensure ProductCard components (or underlying Cards) have `lift={true}` and `variant="atmospheric"`.

- [ ] **Step 5: Add ambient glow to condition badges**

Add `glow={true}` to condition badges on product cards.

- [ ] **Step 6: Add fade-rise animation with stagger to product grid**

Add `.animate-fade-rise` to each product card with stagger style.

- [ ] **Step 7: Commit**

```bash
git add apps/web/app/marketplace/page.tsx
git commit -m "feat: apply Digital Bate atmosphere to marketplace page"
```

---

### Task 8: Apply Digital Bate to Transport Page

**Files:**
- Modify: `apps/web/app/transport/page.tsx`

**Interfaces:**
- Consumes: `DigitalBateHero`, `PageHeader` (digital-bate variant), `Card` (lift/atmospheric)
- Produces: Updated transport page with Digital Bate atmosphere

- [ ] **Step 1: Add DigitalBateHero to transport page**

Import `DigitalBateHero`. Add at top with `variant="canopy"` (transit/energetic theme). Include hill texture and ambient glows.

- [ ] **Step 2: Upgrade PageHeader to digital-bate variant**

Set `variant="digital-bate"` on PageHeader.

- [ ] **Step 3: Apply glass-morphism to tab switcher**

Add `.glass` class to the tabs container (the div with flex items-center gap-2 border-b).

- [ ] **Step 4: Apply card-lift to trip cards**

Ensure Card components for trips have `lift={true}` and `variant="atmospheric"`.

- [ ] **Step 5: Add fade-rise animation with stagger to trip grid**

Add `.animate-fade-rise` to each trip card with stagger style.

- [ ] **Step 6: Verify TicketStub consistency**

Ensure TicketStub usage remains consistent (already has atmospheric treatment per homepage).

- [ ] **Step 7: Commit**

```bash
git add apps/web/app/transport/page.tsx
git commit -m "feat: apply Digital Bate atmosphere to transport page"
```

---

### Task 9: Apply Digital Bate to Profile Page

**Files:**
- Modify: `apps/web/app/profile/page.tsx`

**Interfaces:**
- Consumes: `PageHeader` (digital-bate variant), `Card` (lift/atmospheric)
- Produces: Updated profile page with Digital Bate atmosphere

- [ ] **Step 1: Upgrade PageHeader to digital-bate variant**

Set `variant="digital-bate"` on PageHeader.

- [ ] **Step 2: Apply glass-morphism to wallet card**

Add `.glass` class to the wallet Card container.

- [ ] **Step 3: Apply card-lift to order history items**

Ensure order history Cards have `lift={true}` and `variant="atmospheric"`.

- [ ] **Step 4: Verify Digital ID TicketStub consistency**

Ensure TicketStub usage matches homepage atmospheric treatment.

- [ ] **Step 5: Commit**

```bash
git add apps/web/app/profile/page.tsx
git commit -m "feat: apply Digital Bate atmosphere to profile page"
```

---

### Task 10: Apply Digital Bate to Learning Page

**Files:**
- Modify: `apps/web/app/learning/page.tsx`

**Interfaces:**
- Consumes: `DigitalBateHero`, `PageHeader` (digital-bate variant), `Card` (lift/atmospheric)
- Produces: Updated learning page with Digital Bate atmosphere

- [ ] **Step 1: Add DigitalBateHero to learning page**

Import `DigitalBateHero`. Add at top with `variant="dawn"` (academic/calm theme). Include hill texture and ambient glows.

- [ ] **Step 2: Upgrade PageHeader to digital-bate variant**

Set `variant="digital-bate"` on PageHeader.

- [ ] **Step 3: Apply card-lift to past paper cards**

Ensure past paper Cards have `lift={true}` and `variant="atmospheric"`.

- [ ] **Step 4: Add fade-rise animation with stagger to past paper grid**

Add `.animate-fade-rise` to each card with stagger style.

- [ ] **Step 5: Commit**

```bash
git add apps/web/app/learning/page.tsx
git commit -m "feat: apply Digital Bate atmosphere to learning page"
```

---

### Task 11: Apply Digital Bate to Events Page

**Files:**
- Modify: `apps/web/app/events/page.tsx`

**Interfaces:**
- Consumes: `DigitalBateHero`, `PageHeader` (digital-bate variant), `Card` (lift/atmospheric)
- Produces: Updated events page with Digital Bate atmosphere

- [ ] **Step 1: Add DigitalBateHero to events page**

Import `DigitalBateHero`. Add at top with `variant="canopy"` (vibrant/social theme). Include hill texture and ambient glows.

- [ ] **Step 2: Upgrade PageHeader to digital-bate variant**

Set `variant="digital-bate"` on PageHeader.

- [ ] **Step 3: Apply glass-morphism to event cards**

Add `.glass` class to event Card containers.

- [ ] **Step 4: Apply card-lift with enhanced shadows**

Ensure event Cards have `lift={true}` and `variant="atmospheric"`.

- [ ] **Step 5: Add fade-rise animation with stagger to event grid**

Add `.animate-fade-rise` to each event card with stagger style.

- [ ] **Step 6: Commit**

```bash
git add apps/web/app/events/page.tsx
git commit -m "feat: apply Digital Bate atmosphere to events page"
```

---

### Task 12: Apply Digital Bate to Housing Page

**Files:**
- Modify: `apps/web/app/housing/page.tsx`

**Interfaces:**
- Consumes: `DigitalBateHero`, `PageHeader` (digital-bate variant), `Card` (lift/atmospheric), `Badge` (glow)
- Produces: Updated housing page with Digital Bate atmosphere

- [ ] **Step 1: Add DigitalBateHero to housing page**

Import `DigitalBateHero`. Add at top with `variant="dawn"` (residential/calm theme). Include hill texture and ambient glows.

- [ ] **Step 2: Upgrade PageHeader to digital-bate variant**

Set `variant="digital-bate"` on PageHeader.

- [ ] **Step 3: Apply card-lift to housing cards**

Ensure housing Cards have `lift={true}` and `variant="atmospheric"`.

- [ ] **Step 4: Add ambient glow to availability badges**

Add `glow={true}` to availability badges on housing cards.

- [ ] **Step 5: Commit**

```bash
git add apps/web/app/housing/page.tsx
git commit -m "feat: apply Digital Bate atmosphere to housing page"
```

---

### Task 13: Apply Digital Bate to Bookings Page

**Files:**
- Modify: `apps/web/app/bookings/page.tsx`

**Interfaces:**
- Consumes: `PageHeader` (digital-bate variant), `Card` (lift/atmospheric)
- Produces: Updated bookings page with Digital Bate atmosphere

- [ ] **Step 1: Upgrade PageHeader to digital-bate variant**

Set `variant="digital-bate"` on PageHeader.

- [ ] **Step 2: Apply glass-morphism to booking cards**

Add `.glass` class to booking Card containers.

- [ ] **Step 3: Apply card-lift to service items**

Ensure service Cards have `lift={true}` and `variant="atmospheric"`.

- [ ] **Step 4: Commit**

```bash
git add apps/web/app/bookings/page.tsx
git commit -m "feat: apply Digital Bate atmosphere to bookings page"
```

---

### Task 14: Apply Digital Bate to Auth Pages (Login/Register)

**Files:**
- Modify: `apps/web/app/login/page.tsx`
- Modify: `apps/web/app/register/page.tsx`

**Interfaces:**
- Consumes: None (page-level changes)
- Produces: Updated auth pages with Digital Bate atmosphere

- [ ] **Step 1: Add dawn gradient background to login page**

Add `.bg-dawn` class to the main page container or wrapper. Add hill texture (render `HillTexture`). Add ambient glows (ochre and sage). Add grain texture (`.grain`).

- [ ] **Step 2: Apply glass-morphism to login form container**

Add `.glass` class to the login form Card or container.

- [ ] **Step 3: Add fade-rise animation to form elements**

Add `.animate-fade-rise` to form elements with stagger (e.g., title 0ms, inputs 60ms, button 120ms).

- [ ] **Step 4: Commit login changes**

```bash
git add apps/web/app/login/page.tsx
git commit -m "feat: apply Digital Bate atmosphere to login page"
```

- [ ] **Step 5: Apply same treatment to register page**

Repeat steps 1-3 for register page (dawn gradient, glass form, fade-rise).

- [ ] **Step 6: Commit register changes**

```bash
git add apps/web/app/register/page.tsx
git commit -m "feat: apply Digital Bate atmosphere to register page"
```

---

### Task 15: Apply Digital Bate to Admin Pages

**Files:**
- Modify: `apps/web/app/admin/*/page.tsx` (all admin subpages)

**Interfaces:**
- Consumes: `PageHeader` (digital-bate variant), `Card` (lift/atmospheric)
- Produces: Updated admin pages with Digital Bate atmosphere

- [ ] **Step 1: Identify all admin page files**

List all `.tsx` files in `apps/web/app/admin/` directory.

- [ ] **Step 2: Apply canopy gradient hero to admin dashboard**

For the main admin dashboard page, add `DigitalBateHero` with `variant="canopy"` (operational/trustworthy theme). Include hill texture and ambient glows.

- [ ] **Step 3: Upgrade PageHeader to digital-bate variant on all admin pages**

Set `variant="digital-bate"` on PageHeader in all admin subpages.

- [ ] **Step 4: Apply glass-morphism to admin filter bars**

Add `.glass` class to filter/search containers in admin pages.

- [ ] **Step 5: Apply card-lift to admin dashboard cards**

Ensure admin dashboard Cards have `lift={true}` and `variant="atmospheric"`.

- [ ] **Step 6: Add fade-rise animation to admin data grids**

Add `.animate-fade-rise` to data grid items with stagger.

- [ ] **Step 7: Commit all admin changes**

```bash
git add apps/web/app/admin/
git commit -m "feat: apply Digital Bate atmosphere to admin pages"
```

---

### Task 16: Apply Digital Bate to Merchant Pages

**Files:**
- Modify: `apps/web/app/merchant/*/page.tsx` (all merchant subpages)

**Interfaces:**
- Consumes: `PageHeader` (digital-bate variant), `Card` (lift/atmospheric)
- Produces: Updated merchant pages with Digital Bate atmosphere

- [ ] **Step 1: Identify all merchant page files**

List all `.tsx` files in `apps/web/app/merchant/` directory.

- [ ] **Step 2: Apply canopy gradient hero to merchant dashboard**

For the main merchant dashboard page, add `DigitalBateHero` with `variant="canopy"` (business-facing/energetic theme). Include hill texture and ambient glows.

- [ ] **Step 3: Upgrade PageHeader to digital-bate variant on all merchant pages**

Set `variant="digital-bate"` on PageHeader in all merchant subpages.

- [ ] **Step 4: Apply glass-morphism to merchant order management filters**

Add `.glass` class to order filter containers in merchant pages.

- [ ] **Step 5: Apply card-lift to merchant order cards**

Ensure merchant order Cards have `lift={true}` and `variant="atmospheric"`.

- [ ] **Step 6: Add fade-rise animation to merchant order list**

Add `.animate-fade-rise` to order list items with stagger.

- [ ] **Step 7: Commit all merchant changes**

```bash
git add apps/web/app/merchant/
git commit -m "feat: apply Digital Bate atmosphere to merchant pages"
```

---

### Task 17: Verification & QA

**Files:**
- No file modifications (verification only)

**Interfaces:**
- Consumes: All modified components and pages
- Produces: Verification report

- [ ] **Step 1: Test all pages on mobile, tablet, desktop breakpoints**

Manually navigate to each page (directory, marketplace, transport, profile, learning, events, housing, bookings, login, register, admin, merchant) on different screen sizes. Verify:
- Hill texture is hidden on mobile (< 640px)
- Glass effects render correctly on all breakpoints
- Grid layouts adapt properly
- No horizontal overflow on mobile

- [ ] **Step 2: Verify dark mode rendering**

Toggle dark mode and verify all Digital Bate elements render correctly:
- Dawn and canopy gradients have dark variants
- Glass effect has dark variant
- Ambient glows have appropriate opacity in dark mode
- Text remains readable

- [ ] **Step 3: Check performance**

Run Lighthouse audit on homepage and at least 3 other pages (directory, marketplace, transport). Verify:
- Performance score is maintained or improved
- No excessive re-renders from animations
- Ambient glows (`blur-3xl`) do not cause performance regression

- [ ] **Step 4: Accessibility audit**

Check contrast ratios using browser dev tools or axe DevTools. Verify:
- All text meets WCAG AA contrast standards
- Reduced-motion preference disables animations (test with `prefers-reduced-motion: reduce` in dev tools)
- Focus states are visible on all interactive elements

- [ ] **Step 5: Cross-browser check**

Test pages in Chrome, Firefox, and Safari. Verify:
- Gradients render correctly
- Glass backdrop-filter works (Safari prefix handled by globals.css)
- Animations play smoothly
- No layout differences

- [ ] **Step 6: Document any issues found**

If any issues are found during verification, create a task list to address them. If all checks pass, note successful verification.

- [ ] **Step 7: Commit any verification fixes (if needed)**

If fixes were required, commit them:
```bash
git add .
git commit -m "fix: address Digital Bate rollout verification issues"
```

---

## Self-Review

**1. Spec coverage:**
- Shared component upgrades (HillTexture, DigitalBateHero, Card, Badge, PageHeader) → Tasks 1-5 ✓
- Pilot pages (directory, marketplace, transport) → Tasks 6-8 ✓
- Secondary student pages (profile, learning, events, housing, bookings) → Tasks 9-13 ✓
- Auth pages (login, register) → Task 14 ✓
- Admin pages → Task 15 ✓
- Merchant pages → Task 16 ✓
- Verification & QA → Task 17 ✓

**2. Step scan:**
- Each step is one action with a checkable result
- Test steps have specific assertions
- Code steps have exact signatures and file paths
- Verification steps have specific checks
- No "TBD" or undefined functions

**3. Type consistency:**
- HillTexture component name consistent across tasks
- DigitalBateHero props (variant, includeHillTexture, includeAmbientGlows) consistent
- Card props (lift, variant) consistent
- Badge prop (glow) consistent
- PageHeader prop (variant) consistent

**4. Review Focus:**
- Dark mode rendering → Step 2 in Task 17
- Mobile responsiveness → Step 1 in Task 17
- Performance → Step 3 in Task 17
- Accessibility → Step 4 in Task 17
- Backward compatibility → Preserved via default prop values in Tasks 3-5

**5. Proportion:**
- Plan is ~400 lines, spec is ~280 lines. Plan is longer but not excessively so — includes detailed step breakdown for 17 tasks, not full code transcripts. Each step is a single action, not full implementations.
