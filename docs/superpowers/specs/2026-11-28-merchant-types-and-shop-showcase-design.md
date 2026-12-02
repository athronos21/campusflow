# CampusFlow Merchant Business Types & Shop Showcase Design

**Date:** 2026-11-28  
**Scope:** Full-stack (`prisma`, `packages/contracts`, `apps/api`, `apps/web`)  
**Status:** Approved

---

## 1. Intent & Why

CampusFlow serves students and campus merchants across Ethiopian university campuses (starting with Haramaya University). Currently, when a merchant registers their shop at `/merchant/register`, there is no way to specify their business type or service category. The `Business` entity in PostgreSQL only stores `name`, `description`, `status`, and `campusId`.

Consequently, students browsing the campus website cannot effectively discover or filter shops by category. The home page and directory rely on loose keyword searches, and there is no structured taxonomy for campus service providers (cafes, grocery kiosks, barbershops, laundries, gyms, etc.).

This feature introduces a structured, 8-category merchant taxonomy enforced during signup and showcased across the website in high-contrast, sunlight-readable cards following the **Haramaya Daylight Ledger** design language.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
1. **Defined Merchant Taxonomy**: Introduce 8 distinct campus merchant types:
   - `shop`: General retail, bookstore, clothing, or campus merchandise.
   - `lounge`: All food & drinks (cafeterias, cafes, juice bars, restaurants, coffee houses).
   - `supermarket`: Mini-markets, grocery kiosks, and daily essentials.
   - `stationery`: Printing, photocopying, binding, and academic supplies.
   - `laundry`: Laundromat, washing, ironing, and dry-cleaning services.
   - `gym`: Fitness centers, weights, workout spaces, and sports facilities.
   - `barbershop_male`: Male barbershops, haircuts, and men's grooming.
   - `salon_female`: Female beauty salons, braiding, hair styling, and cosmetics.
2. **Type Enforcement at Signup**: Require merchants to pick their exact category during registration at `/merchant/register` using an intuitive, visual selection interface.
3. **Database & API Contracts**:
   - Add `BusinessType` enum to `prisma/schema.prisma` with safe default (`shop`) for existing records.
   - Update `@campusflow/contracts` (`CreateBusinessSchema`, `BusinessQuerySchema`, DTOs) to validate and expose `type`.
   - Update `apps/api/src/businesses` to persist `type` and support filtering by `?type=...`.
4. **Website Showcase & Cards**:
   - **Campus Directory (`/directory`)**: Full category filter toolbar (with icons for all 8 types) and revamped shop cards prominently featuring shop name, category badge with distinct colorway, campus location, description, and available products/services.
   - **Home Hub (`/`)**: A dedicated "Campus Services & Shops" category browser card grid directing students to filtered directory views, plus live verified shop cards showcasing shop name and type.
   - **Admin Verifications (`/admin/verifications`)**: Surface the merchant's submitted type badge in verification requests.

### Non-Goals
- Altering order/booking workflows for specific verticals in this phase (e.g. appointment slot booking for barbershop remains standard booking or order).
- Modifying `apps/mobile` (can be updated in a subsequent pass; contracts will maintain backwards compatibility).

### Anti-Goals
- Generic low-contrast cards or confusing emoji-only category indicators.
- Breaking existing businesses or tests in CI/CD.

---

## 3. Approaches Considered

1. **Approach A (Selected): Strict Prisma Enum & Type-Safe Contracts**
   - Define a native PostgreSQL enum `BusinessType` in Prisma.
   - Update contracts Zod schema and API controllers.
   - *Why:* Guarantees data integrity at the database, backend, and frontend levels. Prevents typos, supports fast indexed queries, and enables type-safe React UI components.

2. **Approach B: Free-form String or JSON Metadata**
   - Store category as a loose string in `Business.type` or inside a metadata JSON column.
   - *Trade-off:* Prone to data inconsistency, casing issues, and breaks type inference in TypeScript.

3. **Approach C: Dynamic Database Category Table**
   - Create a dynamic `BusinessCategory` relational table.
   - *Trade-off:* Overkill for a fixed campus taxonomy of 8 core services, adds unnecessary JOINs and administrative overhead for MVP pilot.

---

## 4. Technical Architecture & Implementation Details

### 4.1 Schema & Contracts

#### `prisma/schema.prisma`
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

model Business {
  id          String         @id @default(uuid()) @db.Uuid
  campusId    String         @map("campus_id") @db.Uuid
  ownerId     String         @map("owner_id") @db.Uuid
  name        String
  description String?
  type        BusinessType   @default(shop)
  status      BusinessStatus @default(pending)
  createdAt   DateTime       @default(now()) @map("created_at")
  ...
}
```

#### `packages/contracts/src/businesses.ts`
```typescript
export const BusinessTypeEnum = z.enum([
  'shop',
  'lounge',
  'supermarket',
  'stationery',
  'laundry',
  'gym',
  'barbershop_male',
  'salon_female',
]);

export type BusinessType = z.infer<typeof BusinessTypeEnum>;

export const CreateBusinessSchema = z.object({
  campusId: z.string().uuid(),
  name: z.string().min(2).max(100),
  description: z.string().max(500).optional(),
  type: BusinessTypeEnum.default('shop'),
});

export const BusinessQuerySchema = z.object({
  campusId: z.string().uuid(),
  type: BusinessTypeEnum.optional(),
  status: z.enum(['pending', 'verified', 'rejected', 'suspended']).optional().default('verified'),
  search: z.string().optional(),
  limit: z.coerce.number().min(1).max(100).default(20),
  cursor: z.string().uuid().optional(),
});
```

### 4.2 Backend Service (`apps/api`)
- `BusinessesService.register`: Persist `type: dto.type`.
- `BusinessesService.findAll`: Include `where.type = query.type` when provided.
- Seed data (`prisma/seed.ts`): Update existing mock businesses with appropriate `type` values (e.g. "Main Campus Central Cafeteria" -> `lounge`, "Student Union Stationery & Print" -> `stationery`, "Campus Mini Mart" -> `supermarket`).

### 4.3 Frontend Web (`apps/web`)

#### Merchant Registration (`app/merchant/register/page.tsx`)
- Visual radio-card grid with 8 choices. Each card features:
  - Associated category icon (e.g. `UtensilsCrossed` for Lounge, `Scissors` for Barbershop/Salon, `Dumbbell` for Gym, `Sparkles` / `Shirt` for Laundry, `Printer` for Stationery, `ShoppingCart` for Supermarket, `Store` for Shop).
  - Clear label + brief helper text explaining what belongs in that type.
  - Active selection highlighting with Haramaya Forest Green border and daylight background.

#### Category Config & Helpers (`lib/merchant-categories.ts`)
A single shared configuration dictionary for icons, labels, colors, and badge variants:
```typescript
export const MERCHANT_TYPES = [
  { id: 'shop', label: 'Shop & Retail', icon: Store, color: 'text-stone-700 bg-stone-100 border-stone-300' },
  { id: 'lounge', label: 'Lounge (Food & Drink)', icon: Coffee, color: 'text-amber-800 bg-amber-50 border-amber-200' },
  { id: 'supermarket', label: 'Supermarket', icon: ShoppingBag, color: 'text-emerald-800 bg-emerald-50 border-emerald-200' },
  { id: 'stationery', label: 'Stationery & Print', icon: Printer, color: 'text-blue-800 bg-blue-50 border-blue-200' },
  { id: 'laundry', label: 'Laundry', icon: Waves, color: 'text-cyan-800 bg-cyan-50 border-cyan-200' },
  { id: 'gym', label: 'Gym & Fitness', icon: Dumbbell, color: 'text-orange-800 bg-orange-50 border-orange-200' },
  { id: 'barbershop_male', label: 'Barbershop (Male)', icon: Scissors, color: 'text-indigo-800 bg-indigo-50 border-indigo-200' },
  { id: 'salon_female', label: 'Salon (Female)', icon: Sparkles, color: 'text-rose-800 bg-rose-50 border-rose-200' },
];
```

#### Campus Directory (`app/directory/page.tsx`)
- Top category filter bar rendering pills for all 8 categories + "All".
- Rich shop card layout:
  - Header: Shop name + Type Badge with custom icon and colorway.
  - Body: Description, Campus badge, preview products/services.
  - Footer: "Visit Store / Order" or "Book Appointment" button linking to shop details.

#### Home Hub (`app/page.tsx`)
- Add a "Campus Marketplace & Services" grid with 8 clickable category tiles linking directly to `/directory?type=[id]`.
- Featured shops list showing shop name, type badge, and status.

#### Admin Verifications (`app/admin/verifications/page.tsx`)
- Display the merchant's business type badge alongside their application name so admins know what kind of service is being verified.

---

## 5. Verification Plan

1. **Prisma & Database**: Run `prisma db push` or migration and test generation.
2. **Contracts Build**: Verify `@campusflow/contracts` compiles cleanly with `pnpm build`.
3. **API Tests**: Verify existing unit tests (`test-services-unit.ts`) and ensure business registration with `type` succeeds.
4. **Web Build & UI Verification**: Run `pnpm --filter @campusflow/web build` to verify typecheck and bundling. Test signup flow and directory filtering in browser.
