# Merchant Business Types & Shop Showcase Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an 8-category merchant taxonomy (`BusinessType` enum) to the database, contracts, API, and web UI so merchants choose their type at registration and students can browse/filter shops by category.

**Architecture:** New `BusinessType` Prisma enum → `type` field on `Business` model (default `shop`) → updated Zod contracts → API service persists and filters by type → web gets a shared `MERCHANT_TYPES` config driving registration radio cards, directory filter pills, home category tiles, and admin verification badges.

**Tech Stack:** Prisma + PostgreSQL, Zod (`@campusflow/contracts`), NestJS (`apps/api`), Next.js 14 / React 18 / Tailwind CSS / Radix UI / Lucide (`apps/web`)

**Spec:** `docs/superpowers/specs/2026-11-28-merchant-types-and-shop-showcase-design.md`

## Global Constraints

- Next.js 14.2.3 App Router, React 18, Tailwind CSS 3.4, Radix UI, Lucide icons only — no new heavy dependencies.
- All money stays integer minor units; `formatETB()` for display.
- Minimum `44x44px` touch targets on mobile interactive controls.
- Follow Haramaya Daylight Ledger design tokens from `globals.css` / `tailwind.config.ts`.
- System font stacks only (`.font-display`, `.font-mono`) — no external Google Font network calls.
- Existing businesses without `type` get `shop` as the safe default via Prisma `@default`.
- `apps/mobile` is out of scope; contracts maintain backwards compatibility via `.default('shop')`.

## Review Focus

1. **Existing businesses with no `type` after migration:** `@default(shop)` applies to new rows; existing rows need the ALTER TABLE default or manual backfill — verify `prisma db push` / migration handles this correctly by checking a row that existed before the migration.
2. **Mobile contract consumers sending no `type`:** The `CreateBusinessSchema.type` field uses `.default('shop')` so omitting it doesn't break mobile, but verify the Zod parse actually fills the default when the field is absent in a JSON POST body.
3. **Category filter + text search interaction on directory:** When a user selects a category pill AND types a search term, both filters must compose (server-side `?type=X` + client-side text search on the returned set). Verify they don't conflict.
4. **Seed idempotency:** Existing seed businesses use `findFirst` by name — adding `type` to the create block must not break re-runs where the row already exists (without `type` column if migration hasn't run yet, or with `type: shop` default).
5. **Admin verifications displaying type badge for businesses registered before the feature:** These will have `type: 'shop'` (the default). The badge should still render correctly for `shop` rather than showing `undefined`.

---

### Task 1: Prisma Schema + Migration + Contracts

**Files:**
- Modify: `prisma/schema.prisma:30-35` (add `BusinessType` enum after `BusinessStatus`), `:255-274` (add `type` field to `Business` model)
- Modify: `packages/contracts/src/businesses.ts` (add `BusinessTypeEnum`, update `CreateBusinessSchema`, `BusinessQuerySchema`)
- Modify: `prisma/seed.ts:116-228` (add `type` to business create blocks)

**Interfaces:**
- Produces: `BusinessType` Prisma enum with values `shop | lounge | supermarket | stationery | laundry | gym | barbershop_male | salon_female`
- Produces: `BusinessTypeEnum` Zod enum, exported from `@campusflow/contracts`
- Produces: `CreateBusinessDto.type` (optional, defaults `'shop'`), `BusinessQueryDto.type` (optional filter)

- [ ] **Step 1: Add `BusinessType` enum and `type` field to `prisma/schema.prisma`**

Insert after the `BusinessStatus` enum (line ~35):
```prisma
enum BusinessType {
  shop
  lounge
  supermarket
  stationery
  laundry
  gym
  barbershop_male
  salon_female
}
```

Add `type` field to `model Business` between `description` and `status`:
```prisma
  type        BusinessType   @default(shop)
```

- [ ] **Step 2: Run `npx prisma db push` to sync schema**

Run: `npx prisma db push`
Expected: Schema synced, `BusinessType` enum created, `type` column added with default `shop` on existing rows.

- [ ] **Step 3: Update `packages/contracts/src/businesses.ts`**

Add before `CreateBusinessSchema`:
```typescript
export const BusinessTypeEnum = z.enum([
  'shop', 'lounge', 'supermarket', 'stationery',
  'laundry', 'gym', 'barbershop_male', 'salon_female',
]);
export type BusinessType = z.infer<typeof BusinessTypeEnum>;
```

Add `type: BusinessTypeEnum.default('shop')` to `CreateBusinessSchema`.
Add `type: BusinessTypeEnum.optional()` to `BusinessQuerySchema`.

- [ ] **Step 4: Verify contracts build**

Run: `pnpm --filter @campusflow/contracts build`
Expected: Clean compilation with no errors.

- [ ] **Step 5: Update seed data with `type` values**

In `prisma/seed.ts`, add `type` to each business create block:
- `'Haramaya Campus Cafe & Snack'` → `type: 'lounge'` (using `BusinessType` import from `@prisma/client`)
- `'Afras Campus Stationery & Thesis Binding'` → `type: 'stationery'`
- `'Haramaya Campus Tech & Electronics'` → `type: 'shop'`

Import `BusinessType` alongside existing `CampusRole, BusinessStatus` from `@prisma/client`.

- [ ] **Step 6: Verify Prisma generate and seed compiles**

Run: `npx prisma generate`
Expected: Prisma Client regenerated with `BusinessType` enum.

- [ ] **Step 7: Commit**

```
git add prisma/schema.prisma packages/contracts/src/businesses.ts prisma/seed.ts
git commit -m "feat: add BusinessType enum to schema, contracts, and seed data"
```

---

### Task 2: API Service & Controller Updates

**Files:**
- Modify: `apps/api/src/businesses/businesses.service.ts:22-46` (`findAll` where clause), `:63-73` (`register` data block)
- Modify: `apps/api/src/businesses/businesses.controller.ts:29-34` (`registerBusiness` method)

**Interfaces:**
- Consumes: `BusinessType` from `@prisma/client`, `CreateBusinessDto.type`, `BusinessQueryDto.type` from `@campusflow/contracts`
- Produces: `findAll(query)` now filters by `query.type` when provided; `register(ownerId, dto)` now persists `dto.type`

- [ ] **Step 1: Update `BusinessesService.findAll` to filter by type**

In `businesses.service.ts`, inside the `findMany` where clause, add:
```typescript
...(query.type ? { type: query.type as any } : {}),
```
(Analogous to the existing `query.search` conditional spread pattern.)

- [ ] **Step 2: Update `BusinessesService.register` to persist type**

In the `register` method's `data` block, add `type: dto.type` after `description: dto.description`.

- [ ] **Step 3: Verify API compiles**

Run: `pnpm --filter @campusflow/api build`
Expected: Clean compilation.

- [ ] **Step 4: Commit**

```
git add apps/api/src/businesses/
git commit -m "feat: persist and filter by business type in API"
```

---

### Task 3: Shared Merchant Categories Config

**Files:**
- Create: `apps/web/lib/merchant-categories.ts`

**Interfaces:**
- Produces: `MERCHANT_TYPES: Array<{ id: string; label: string; description: string; icon: LucideIcon; color: string }>`, `getMerchantType(id: string)` helper

- [ ] **Step 1: Create `apps/web/lib/merchant-categories.ts`**

```typescript
import { Store, Coffee, ShoppingBag, Printer, Waves, Dumbbell, Scissors, Sparkles } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface MerchantTypeConfig {
  id: string;
  label: string;
  description: string;
  icon: LucideIcon;
  color: string; // Tailwind classes: "text-X bg-X border-X"
}

export const MERCHANT_TYPES: MerchantTypeConfig[] = [
  { id: 'shop', label: 'Shop & Retail', description: 'General retail, bookstore, clothing, campus merchandise', icon: Store, color: 'text-stone-700 bg-stone-100 border-stone-300' },
  { id: 'lounge', label: 'Lounge (Food & Drink)', description: 'Cafeterias, cafes, juice bars, restaurants, coffee houses', icon: Coffee, color: 'text-amber-800 bg-amber-50 border-amber-200' },
  { id: 'supermarket', label: 'Supermarket', description: 'Mini-markets, grocery kiosks, daily essentials', icon: ShoppingBag, color: 'text-emerald-800 bg-emerald-50 border-emerald-200' },
  { id: 'stationery', label: 'Stationery & Print', description: 'Printing, photocopying, binding, academic supplies', icon: Printer, color: 'text-blue-800 bg-blue-50 border-blue-200' },
  { id: 'laundry', label: 'Laundry', description: 'Washing, ironing, dry-cleaning services', icon: Waves, color: 'text-cyan-800 bg-cyan-50 border-cyan-200' },
  { id: 'gym', label: 'Gym & Fitness', description: 'Fitness centers, weights, workout spaces', icon: Dumbbell, color: 'text-orange-800 bg-orange-50 border-orange-200' },
  { id: 'barbershop_male', label: 'Barbershop (Male)', description: 'Haircuts, men\'s grooming', icon: Scissors, color: 'text-indigo-800 bg-indigo-50 border-indigo-200' },
  { id: 'salon_female', label: 'Salon (Female)', description: 'Hair styling, braiding, cosmetics', icon: Sparkles, color: 'text-rose-800 bg-rose-50 border-rose-200' },
];

export function getMerchantType(id: string): MerchantTypeConfig {
  return MERCHANT_TYPES.find((t) => t.id === id) || MERCHANT_TYPES[0];
}
```

- [ ] **Step 2: Commit**

```
git add apps/web/lib/merchant-categories.ts
git commit -m "feat: add shared MERCHANT_TYPES config for web UI"
```

---

### Task 4: Merchant Registration Type Selector

**Files:**
- Modify: `apps/web/app/merchant/register/page.tsx`

**Interfaces:**
- Consumes: `MERCHANT_TYPES` from `@/lib/merchant-categories`
- Produces: Sends `type` field in POST to `/businesses`

- [ ] **Step 1: Add type state and import MERCHANT_TYPES**

Add import: `import { MERCHANT_TYPES } from '@/lib/merchant-categories';`
Add state: `const [businessType, setBusinessType] = useState('');` (empty = forces selection)

- [ ] **Step 2: Add visual radio-card grid between campus selector and name input**

Insert a new `div.space-y-1.5` block with label "Business Type" and a `grid grid-cols-2 gap-2.5` rendering each `MERCHANT_TYPES` entry as a clickable card:
- Each card: `border rounded-xl p-3 cursor-pointer min-h-[44px]` with the type's icon, label, and description.
- Selected state: `border-primary bg-primary/5 ring-2 ring-primary` on `businessType === t.id`.
- `onClick` sets `setBusinessType(t.id)`.

- [ ] **Step 3: Add validation and send type in submit**

Disable the submit button unless `businessType` is set (add `|| !businessType` to the existing disabled check).
In `handleSubmit`, include `type: businessType` in the apiClient POST body alongside `name`, `description`, `campusId`.

- [ ] **Step 4: Verify the page compiles**

Run: `pnpm --filter @campusflow/web build`
Expected: Clean build with no type errors.

- [ ] **Step 5: Commit**

```
git add apps/web/app/merchant/register/page.tsx
git commit -m "feat: add business type selector to merchant registration"
```

---

### Task 5: Directory Category Filter & Type Badges

**Files:**
- Modify: `apps/web/app/directory/page.tsx`

**Interfaces:**
- Consumes: `MERCHANT_TYPES`, `getMerchantType` from `@/lib/merchant-categories`
- Consumes: `Business` now has `type: string` field from API

- [ ] **Step 1: Update `Business` interface to include `type`**

Add `type: string;` to the `Business` interface (after `status`).

- [ ] **Step 2: Replace hardcoded category pills with MERCHANT_TYPES**

Import `MERCHANT_TYPES, getMerchantType` from `@/lib/merchant-categories`.
Replace the existing 4-pill array (`all`, `food`, `stationery`, `tech`) with a dynamic array: `[{ id: 'all', label: 'All Merchants' }, ...MERCHANT_TYPES.map(t => ({ id: t.id, label: t.label, icon: t.icon }))]`.

- [ ] **Step 3: Switch category filtering from client-side keyword to server-side `?type=` param**

When a category pill (other than `all`) is selected, re-fetch from API with `?type=X`:
```typescript
const url = type === 'all'
  ? `/businesses?campusId=${campusId}`
  : `/businesses?campusId=${campusId}&type=${type}`;
```
Extract the fetch logic into a reusable `loadBusinesses(campusId, type?)` function called on campus change and category change.

Remove the old client-side `filteredBusinesses` keyword filtering (the `hay.includes('cafe')` / `hay.includes('print')` block). Keep the text search filter as a client-side layer on top of the server-filtered results.

- [ ] **Step 4: Add type badge to shop cards**

In each business card, after the shop name, render:
```tsx
const typeConfig = getMerchantType(b.type);
const TypeIcon = typeConfig.icon;
<Badge className={`${typeConfig.color} border`}>
  <TypeIcon className="w-3 h-3 mr-1" />
  {typeConfig.label}
</Badge>
```

- [ ] **Step 5: Verify build**

Run: `pnpm --filter @campusflow/web build`
Expected: Clean build.

- [ ] **Step 6: Commit**

```
git add apps/web/app/directory/page.tsx
git commit -m "feat: directory page category filter + type badges"
```

---

### Task 6: Home Page Category Tiles & Business Type Badges

**Files:**
- Modify: `apps/web/app/page.tsx`

**Interfaces:**
- Consumes: `MERCHANT_TYPES`, `getMerchantType` from `@/lib/merchant-categories`
- Consumes: `BusinessSummary` now has `type: string` field

- [ ] **Step 1: Update `BusinessSummary` interface to include `type`**

Add `type?: string;` to the `BusinessSummary` interface.

- [ ] **Step 2: Add "Campus Services & Shops" category grid section**

Between the shuttle card and the shops card (after the `</Card>` closing the shuttle section around line 356), insert a new section:

```tsx
<section className="rounded-xl border border-border bg-card p-5">
  <h2 className="font-display text-base font-bold text-foreground mb-3">
    Campus Services & Shops
  </h2>
  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
    {MERCHANT_TYPES.map((t) => {
      const Icon = t.icon;
      return (
        <Link key={t.id} href={`/directory?type=${t.id}`}
          className={`flex items-center gap-2.5 rounded-xl border p-3 min-h-[44px] hover:border-primary/40 transition-colors ${t.color}`}>
          <Icon className="h-4 w-4 shrink-0" />
          <span className="text-xs font-semibold text-foreground">{t.label}</span>
        </Link>
      );
    })}
  </div>
</section>
```

Import `MERCHANT_TYPES, getMerchantType` from `@/lib/merchant-categories`.

- [ ] **Step 3: Add type badge to business cards on home page**

In the "Verified Cafeterias & Campus Shops" card's business map, add a type badge between the shop name and the "Verified" badge:
```tsx
{biz.type && (() => {
  const tc = getMerchantType(biz.type);
  const TIcon = tc.icon;
  return <Badge className={`${tc.color} border shrink-0`}><TIcon className="w-3 h-3 mr-1" />{tc.label}</Badge>;
})()}
```

- [ ] **Step 4: Update section header to be more inclusive**

Change "Verified Cafeterias & Campus Shops" to "Verified Campus Merchants" and the description to "Browse verified shops, cafeterias, and service providers on campus."

- [ ] **Step 5: Verify build**

Run: `pnpm --filter @campusflow/web build`
Expected: Clean build.

- [ ] **Step 6: Commit**

```
git add apps/web/app/page.tsx
git commit -m "feat: home page category tiles and type badges on shop cards"
```

---

### Task 7: Admin Verifications Type Badge

**Files:**
- Modify: `apps/web/app/admin/verifications/page.tsx`

**Interfaces:**
- Consumes: `getMerchantType` from `@/lib/merchant-categories`
- Consumes: `PendingBusiness` now has `type?: string` field from API

- [ ] **Step 1: Update `PendingBusiness` interface to include `type`**

Add `type?: string;` to the `PendingBusiness` interface.

- [ ] **Step 2: Add type badge to verification cards**

Import `getMerchantType` from `@/lib/merchant-categories`.
In each business card, after the name `<h2>` and the "PENDING REVIEW" badge, add:
```tsx
{m.type && (() => {
  const tc = getMerchantType(m.type);
  const TIcon = tc.icon;
  return <Badge className={`${tc.color} border`}><TIcon className="w-3 h-3 mr-1" />{tc.label}</Badge>;
})()}
```

- [ ] **Step 3: Verify build**

Run: `pnpm --filter @campusflow/web build`
Expected: Clean build.

- [ ] **Step 4: Commit**

```
git add apps/web/app/admin/verifications/page.tsx
git commit -m "feat: show business type badge on admin verification cards"
```

---

### Task 8: Directory `?type=` URL Query Support

**Files:**
- Modify: `apps/web/app/directory/page.tsx` (extend the existing `useSearchParams` logic)

**Interfaces:**
- Consumes: `searchParams.get('type')` from URL — set by home page category tiles linking to `/directory?type=lounge`

- [ ] **Step 1: Read `type` from URL params and set initial category**

In `DirectoryContent`, after `const initialQuery = searchParams.get('q') || '';`, add:
```typescript
const initialType = searchParams.get('type') || 'all';
```
Initialize `selectedCategory` state with `initialType` instead of `'all'`.

- [ ] **Step 2: Ensure initial data load uses the type param**

In `loadInitialData` and `handleCampusChange`, pass the current `selectedCategory` to the `loadBusinesses` function created in Task 5. When `initialType` is set, the first fetch should include `&type=X`.

- [ ] **Step 3: Verify the full flow: home tile → directory filtered**

Run: `pnpm --filter @campusflow/web build`
Expected: Clean build. Clicking a home page category tile like "Lounge (Food & Drink)" navigates to `/directory?type=lounge` which loads with that category pre-selected and server-filtered.

- [ ] **Step 4: Commit**

```
git add apps/web/app/directory/page.tsx
git commit -m "feat: support ?type= URL param for deep-linking from home"
```

---

### Task 9: Final Verification

**Files:** None (verification only)

- [ ] **Step 1: Run full contracts + API + web build**

Run: `pnpm build`
Expected: All packages build cleanly.

- [ ] **Step 2: Run existing tests**

Run: `npx ts-node scripts/test-services-unit.ts`
Expected: All existing tests pass (business registration tests may need `type` field — if they fail, add `type: 'shop'` to test fixtures).

- [ ] **Step 3: Verify Prisma generation is clean**

Run: `npx prisma generate`
Expected: No warnings or errors.

- [ ] **Step 4: Final commit**

```
git add -A
git commit -m "chore: verify full build passes with merchant types feature"
```
