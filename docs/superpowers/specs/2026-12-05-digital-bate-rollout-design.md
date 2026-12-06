# Digital Bate Rollout — Systematic Application Across All Pages

**Date:** 2026-12-05
**Status:** Draft
**Scope:** All web pages — student-facing (directory, marketplace, transport, profile, learning, events, housing, bookings, auth), admin (`/admin/*`), and merchant (`/merchant/*`)

---

## Intent & Why

The homepage (`page.tsx`) has been successfully upgraded to the Digital Bate design system — an atmospheric, photo-forward evolution of the Daylight Ledger foundation. This new system brings:
- Dawn and canopy gradients that evoke Ethiopian landscape warmth
- Glass-morphism surfaces for sticky chrome elements
- Ambient glow effects (ochre, sage) for atmosphere
- Motion patterns (fade-rise with stagger)
- Hill texture overlays for depth
- Enhanced card lift and shadow craft

The remaining pages (directory, marketplace, transport, profile, learning, events, housing, bookings, auth) still use the basic Daylight Ledger system without these atmospheric elements. This creates visual inconsistency and missed opportunities for campus atmosphere across the app.

**Why now:** The homepage set the pattern; the utilities and components are defined. Rolling this out systematically will create a cohesive Digital Bate experience across the entire student-facing web application.

---

## Goals

1. **Consistent atmosphere:** Apply Digital Bate gradients, glass effects, and motion patterns to all major student-facing pages
2. **Shared component upgrade:** Enhance PageHeader and primitives to support Digital Bate variants
3. **Top-priority pages first:** Pilot on directory, marketplace, transport (highest student traffic)
4. **Secondary pages extension:** Extend to profile, learning, events, housing, bookings
5. **Auth pages polish:** Apply consistent treatment to login/register for onboarding atmosphere
6. **Admin & merchant portals:** Extend Digital Bate to operational interfaces for consistency
7. **Maintain performance:** Ensure no regression in page load times or interaction responsiveness

---

## Non-Goals

- Changing the underlying Daylight Ledger color palette or typography (this stays)
- Replacing the existing Card/Button/Badge variants (extending, not replacing)
- Adding new page routes or content (this is visual polish, not feature work)
- Modifying mobile app (that's a separate `apps/mobile` codebase)
- Breaking existing functionality or data flows

---

## Anti-Goals

- Creating visual inconsistency between pages (some Digital Bate, some not)
- Overusing gradients or effects to the point of visual noise
- Sacrificing accessibility or contrast for atmosphere
- Introducing jarring animation or motion that distracts from tasks
- Making the codebase harder to maintain with scattered inline styles

---

## Constraints

- Must maintain existing Tailwind class patterns and utility structure
- Must respect existing component prop interfaces (no breaking changes)
- Must work with existing image resolution patterns (`/uploads/products/*`)
- Must maintain dark mode support (digital-bate has dark variants defined)
- Must preserve mobile responsiveness (current breakpoints and patterns)
- Cannot add new external dependencies (keep build size minimal)

---

## Approaches Considered

### Approach 1: Systematic Section-by-Section Rollout
- Tackle pages in priority order based on student usage
- For each page: apply Digital Bate gradients to headers, add glass/sticky chrome, use canopy/dawn gradients for CTAs, apply card-lift and motion
- Create reusable Digital Bate page components
- **Trade-off:** Slower, but allows focused QA per section, less risk of breaking everything at once

### Approach 2: Global Component Layer Upgrade
- Upgrade shared primitives (Card, Button, Badge, PageHeader) to have Digital Bate variants and make them the default
- Update layout shells (AppShell, PortalShell) to include Digital Bate atmosphere
- Then do a pass through pages to replace basic cards with enhanced variants
- **Trade-off:** Faster global impact, but risk of unintended side effects across many pages at once

### Approach 3: Hybrid — Core Routes First + Shared Components (SELECTED)
- Upgrade shared primitives (Button, Badge, Card) to support Digital Bate variants
- Create new Digital Bate hero/page-header components
- Apply to top 3 student-facing pages first (directory, marketplace, transport) as a pilot
- Then extend to remaining student pages (profile, learning, events, housing, bookings, auth)
- Finally extend to operational portals (admin, merchant)
- **Trade-off:** Balances speed with control, lets you refine the pattern before full rollout

**Why Approach 3:** It establishes the Digital Bate pattern in shared components first, validates it on the most important student-facing pages (where students spend the most time), then extends to secondary student pages, and finally to operational portals (admin, merchant). This prevents a "big bang" change that could introduce regressions across the entire app.

---

## Implementation Plan

### Phase 1: Shared Component Upgrades

#### 1.1 Enhance PageHeader with Digital Bate variants
- Add optional `variant` prop: `'default' | 'digital-bate'`
- Digital Bate variant adds:
  - Dawn gradient background with hill texture
  - Ambient glow effects (ochre/sage)
  - Glass-morphism treatment for badges
  - Enhanced typography hierarchy
- Keep existing default behavior unchanged (backward compatible)

#### 1.2 Enhance Card with atmospheric variants
- Add optional `variant` prop: `'default' | 'atmospheric'`
- Atmospheric variant adds:
  - Slightly deeper border with glow on hover
  - Enhanced shadow with ambient light
  - Optional gradient overlay support (for hero cards)
- Existing Card already has `card-lift` utility — make this opt-in via prop

#### 1.3 Enhance Badge with glow variants
- Add `glow` variant that uses `badge-glow` utility
- Ensure consistency with Digital Bate accent colors

#### 1.4 Create reusable Digital Bate page hero component
- `DigitalBateHero` component for top-of-page atmosphere
- Configurable: gradient (dawn/canopy), include hill texture, include ambient glows
- Used in directory, marketplace, transport as opening sections

### Phase 2: Pilot Pages (Top 3 Student-Facing)

#### 2.1 Directory (`/directory`)
- Add `DigitalBateHero` with dawn gradient and hill texture
- Convert PageHeader to Digital Bate variant
- Add glass-morphism to filter/search bar
- Apply card-lift to merchant cards
- Add ambient glow to verified badges
- Add fade-rise animation with stagger to merchant grid

#### 2.2 Marketplace (`/marketplace`)
- Add `Digital BateHero` with canopy gradient (shopping/consumption theme)
- Convert PageHeader to Digital Bate variant
- Glass-morphism search and category filter bar
- Card-lift on product cards
- Ambient glow on condition badges
- Fade-rise animation for product grid

#### 2.3 Transport (`/transport`)
- Add `DigitalBateHero` with canopy gradient (transit/energy theme)
- Convert PageHeader to Digital Bate variant
- Glass-morphism tab switcher (trips vs tickets)
- Card-lift on trip cards
- Enhanced TicketStub with atmospheric treatment (already good, just verify consistency)
- Fade-rise animation for trip grid

### Phase 3: Secondary Pages Extension

#### 3.1 Profile (`/profile`)
- Digital Bate PageHeader variant
- Glass-morphism wallet card
- Card-lift on order history items
- Enhanced Digital ID ticket stub (ensure consistency)

#### 3.2 Learning (`/learning`)
- Digital Bate PageHeader variant
- Dawn gradient hero (academic, calm)
- Card-lift on past paper cards
- Fade-rise animation

#### 3.3 Events (`/events`)
- Digital Bate PageHeader variant
- Canopy gradient hero (vibrant, social)
- Glass-morphism event cards
- Card-lift with enhanced shadows
- Fade-rise animation

#### 3.4 Housing (`/housing`)
- Digital Bate PageHeader variant
- Dawn gradient hero (residential, calm)
- Card-lift on housing cards
- Ambient glow on availability badges

#### 3.5 Bookings (`/bookings`)
- Digital Bate PageHeader variant
- Glass-morphism booking cards
- Card-lift on service items

### Phase 4: Auth Pages Polish

#### 4.1 Login (`/login`)
- Add dawn gradient background with hill texture
- Glass-morphism login form container
- Ambient glow effects
- Fade-rise animation for form elements

#### 4.2 Register (`/register`)
- Consistent with login treatment
- Glass-morphism form container
- Dawn gradient background

### Phase 5: Admin & Merchant Pages (Operational Portals)

#### 5.1 Admin (`/admin/*`)
- Digital Bate PageHeader variant on all admin subpages
- Canopy gradient hero on admin dashboard (operational, trustworthy)
- Glass-morphism on admin filter bars and data tables
- Card-lift on admin dashboard cards
- Fade-rise animation for data grid items

#### 5.2 Merchant (`/merchant/*`)
- Digital Bate PageHeader variant on merchant dashboard
- Canopy gradient hero on merchant portal (business-facing, energetic)
- Glass-morphism on merchant order management filters
- Card-lift on merchant order cards
- Fade-rise animation for order list

### Phase 6: Verification & QA

- Test all pages on mobile, tablet, desktop breakpoints
- Verify dark mode renders correctly across all Digital Bate elements
- Check performance (no excessive re-renders from animations)
- Accessibility audit (contrast ratios, reduced-motion support)
- Cross-browser check (Chrome, Firefox, Safari)

---

## What's Left to the Builder

The builder (implementer) decides:

1. **Exact gradient choices per page:** Which pages get dawn vs canopy gradients (suggested in plan, but builder can adjust based on page purpose)
2. **Animation timing:** Adjust fade-rise stagger values if 60ms base doesn't feel right
3. **Glow intensity:** Tune ambient glow opacity if too subtle or too strong
4. **Hill texture usage:** Whether to include hill texture on all Digital Bate heroes or only on select pages
5. **Card-lift application:** Which specific cards get the lift effect (some may not need it)
6. **Glass-morphism borders:** Opacity and blur values may need tweaking per use case

---

## Builder Decisions (Settled During Design)

The following decisions are settled as part of this design document:

### Hill Texture Component Strategy
- Extract `HillTexture` from `hero-band.tsx` into a shared component at `components/ui/hill-texture.tsx`
- Use it consistently across all `DigitalBateHero` instances
- Hidden on screens < 640px (`hidden sm:block`) to protect bandwidth

### Card Lift Mechanism
- Current Card already has hover lift/shadow built in — keep this as default behavior
- Add optional `lift={true | false}` prop to Card (default `true` to preserve existing behavior)
- Atmospheric variant adds enhanced shadow depth, not a different lift mechanism

### DigitalBateHero Component Props
```typescript
interface DigitalBateHeroProps {
  variant: 'dawn' | 'canopy';
  includeHillTexture?: boolean; // default true
  includeAmbientGlows?: boolean; // default true
  children: React.ReactNode;
  className?: string;
}
```

### Badge Glow API
- Add as a separate `glow` boolean prop to Badge (not a variant)
- When `glow={true}`, applies `badge-glow` utility class
- Variant prop continues to control color (default, success, warning, etc.)

### Glass Application Scope
- Apply to: sticky filter/search bars, tab switchers, form containers (login/register)
- Do NOT apply to: individual cards (would create visual noise), navbar (already has glass)
- Glass utility already defined in globals.css — reuse `.glass` class

### Stagger Animation Pattern
- Keep inline `style={{ ['--stagger' as string]: '${index * 60}ms' }}` pattern
- Create a helper component `StaggeredGrid` if the pattern appears >3 times
- For now, duplicate the pattern (simpler, less abstraction overhead)

### Gradient Choices Per Page
- **Dawn** (calm, academic, residential): directory, learning, housing, auth (login/register), profile
- **Canopy** (vibrant, transactional, energetic): marketplace, transport, events, bookings
- **Canopy** (operational, trustworthy): admin, merchant portals

### Performance Budget
- Ambient glows use `blur-3xl` — keep this, it's already in production on homepage
- Hill texture hidden on mobile — preserves bandwidth
- No new CSS animations beyond existing `fade-rise`
- Performance check via Lighthouse during Phase 5 verification

---

## Success Criteria

- All pages have consistent Digital Bate atmosphere (student-facing, admin, merchant)
- Shared components (PageHeader, Card, Badge) support Digital Bate variants without breaking existing usage
- Pilot pages (directory, marketplace, transport) are visually cohesive with homepage
- Operational portals (admin, merchant) maintain the same atmosphere as student pages
- Dark mode renders correctly across all Digital Bate elements
- No performance regression (Lighthouse scores maintained or improved)
- Accessibility standards met (WCAG AA contrast, reduced-motion support)
- Code remains maintainable (no scattered inline styles, consistent utility usage)
