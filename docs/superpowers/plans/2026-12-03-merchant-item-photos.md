# Merchant Item List Photos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Require every merchant item (`Product`) to have a photo uploaded via `POST /upload` and display item photos across the merchant menu portal, customer shop page, and campus directory.

**Architecture:** Add nullable `imageUrl` (`image_url`) to `Product` in Prisma for safe migration of existing rows while enforcing `imageUrl` as required in `@campusflow/contracts` (`CreateProductSchema`) and `apps/api`. Reuse `POST /upload` (`UploadController`) and `/uploads` static serving (`main.ts`), add a `FormData`-safe upload + URL resolution helper in `apps/web/lib/api-client.ts`, require photo upload in `/merchant/menu`, and render item photos in `/shop/[id]` and `/directory`.

**Tech Stack:** Prisma (PostgreSQL), Zod (`@campusflow/contracts`), NestJS (`apps/api`), Next.js App Router + Tailwind CSS (`apps/web`), `ts-node` unit test script (`scripts/test-services-unit.ts`).

**Spec:** `docs/superpowers/specs/2026-12-03-merchant-item-photos-design.md`

## Global Constraints

- `Product.imageUrl` in `prisma/schema.prisma` must remain nullable (`String? @map("image_url")`) so existing database rows and migrations do not fail.
- `CreateProductSchema` in `packages/contracts/src/products.ts` must require `imageUrl` (`z.string().trim().min(1, 'Item photo is required')`).
- New items cannot be created without a photo in the API or `/merchant/menu`.
- Reuse `POST /api/v1/upload` and `/uploads/<filename>` static serving; do not introduce external S3/MinIO dependencies.

## Review Focus

- Creating a product via `CreateProductSchema` or `CatalogService.createProduct` with missing/empty `imageUrl` -> must fail validation and never persist.
- Uploading `FormData` via `apiClient` -> must not send `Content-Type: application/json`, otherwise NestJS `FileInterceptor` fails to parse multipart boundary.
- Resolving `/uploads/<filename>` in `apps/web` -> must strip `/api/v1` from `API_BASE_URL` so `<img src>` hits `http://localhost:4000/uploads/<filename>` (not `/api/v1/uploads/...`).
- Legacy products or directory previews where `imageUrl` is `null` or fails to load -> must render a clean icon fallback without broken image icons.
- `apps/api` `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`) -> must use `@campusflow/contracts` Zod/DTO cleanly so `imageUrl` is not stripped or rejected.

---

### Task 1: Schema, Contracts, Seed, and API Catalog Photo Support

**Files:**
- Modify: `prisma/schema.prisma:313-332`
- Modify: `packages/contracts/src/products.ts:1-23`
- Modify: `apps/api/src/catalog/catalog.service.ts:44-68`
- Modify: `apps/api/src/catalog/catalog.controller.ts:37-51`
- Modify: `prisma/seed.ts` (product seed entries)
- Test: `scripts/test-services-unit.ts`

**Interfaces:**
- Produces:
  - `Product.imageUrl: string | null` in Prisma client
  - `CreateProductSchema` requiring `imageUrl: string`
  - `UpdateProductPhotoSchema` (`{ imageUrl: string }`) exported from `@campusflow/contracts`
  - `CatalogService.createProduct(businessId: string, dto: CreateProductDto)` persisting `imageUrl`
  - `CatalogService.updatePhoto(id: string, imageUrl: string)` + `PATCH /products/:id/photo`

- [ ] **Step 1: Add failing unit test for required `imageUrl` and `createProduct` / `updatePhoto` in `scripts/test-services-unit.ts`**

Add assertions verifying:
1. `CreateProductSchema.safeParse({ name: 'Buna', priceMinor: 2500 })` fails (`success === false`) when `imageUrl` is omitted or empty `""`.
2. `CreateProductSchema.safeParse({ name: 'Buna', priceMinor: 2500, imageUrl: '/uploads/buna.jpg' })` succeeds.
3. `CatalogService.createProduct` passes `imageUrl: '/uploads/buna.jpg'` to `prisma.product.create`.
4. `CatalogService.updatePhoto(id, '/uploads/new.jpg')` calls `prisma.product.update` with `{ where: { id }, data: { imageUrl: '/uploads/new.jpg' } }`.

- [ ] **Step 2: Run unit tests to verify the new assertions fail**

Run: `pnpm --filter @campusflow/api test`
Expected: FAIL because `imageUrl` is not yet in `CreateProductSchema` or `CatalogService`.

- [ ] **Step 3: Update `prisma/schema.prisma` and `packages/contracts/src/products.ts`**

1. In `prisma/schema.prisma`, add `imageUrl String? @map("image_url")` to `model Product`.
2. In `packages/contracts/src/products.ts`, add `imageUrl: z.string().trim().min(1, 'Item photo is required')` to `CreateProductSchema`, and export:
```ts
export const UpdateProductPhotoSchema = z.object({
  imageUrl: z.string().trim().min(1, 'Item photo is required'),
});
export type UpdateProductPhotoDto = z.infer<typeof UpdateProductPhotoSchema>;
```
3. Run `npx prisma generate` and `pnpm --filter @campusflow/contracts build`.

- [ ] **Step 4: Update `CatalogService` and `CatalogController` and `prisma/seed.ts`**

1. In `apps/api/src/catalog/catalog.service.ts`:
   - In `createProduct`: include `imageUrl: dto.imageUrl` in `prisma.product.create({ data: { ... } })`.
   - Add `updatePhoto(id: string, imageUrl: string)` updating `prisma.product.update({ where: { id }, data: { imageUrl } })` and returning `serializeProduct(product)`.
2. In `apps/api/src/catalog/catalog.controller.ts`:
   - Add `@Patch(':id/photo')` guarded by `JwtAuthGuard` accepting `@Body() dto: UpdateProductPhotoDto` (or `@Body('imageUrl') imageUrl: string` validated non-empty) and calling `this.catalogService.updatePhoto(id, imageUrl)`.
3. In `prisma/seed.ts`: add `imageUrl` values (e.g. `https://images.unsplash.com/...` or `/uploads/...` fallback-safe URLs) to seeded products so seeded shops have photos.

- [ ] **Step 5: Run unit tests and API typecheck/build**

Run: `pnpm --filter @campusflow/api test` and `pnpm --filter @campusflow/api typecheck`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/seed.ts packages/contracts/src/products.ts apps/api/src/catalog/catalog.service.ts apps/api/src/catalog/catalog.controller.ts scripts/test-services-unit.ts
git commit -m "feat(catalog): require and persist product imageUrl"
```

---

### Task 2: Web API Upload Helper & Media URL Resolution

**Files:**
- Modify: `apps/web/lib/api-client.ts:13-75`

**Interfaces:**
- Consumes: `POST /api/v1/upload` returning `{ success: boolean; url: string }`
- Produces:
  - `apiClient` handling `FormData` bodies without forcing `Content-Type: application/json`
  - `resolveMediaUrl(path?: string | null): string | null` resolving `/uploads/...` against API origin (`API_BASE_URL.replace(/\/api\/v1\/?$/, '')`) and passing through `http://` / `https://` URLs
  - `uploadImage(file: File): Promise<string>` uploading via `POST /upload` and returning `data.url`

- [ ] **Step 1: Update `apps/web/lib/api-client.ts`**

1. In `apiClient`: only set `headers.set('Content-Type', 'application/json')` when `!headers.has('Content-Type') && !(options.body instanceof FormData)`.
2. Export `resolveMediaUrl(path?: string | null): string | null`:
   - Return `null` if `!path`.
   - If `path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')`, return `path`.
   - Otherwise compute `const origin = API_BASE_URL.replace(/\/api\/v1\/?$/, '');` and return `${origin}${path.startsWith('/') ? path : `/${path}`}`.
3. Export `uploadImage(file: File): Promise<string>`:
   - Build `FormData`, append `('file', file)`, call `apiClient<{ url: string }>('/upload', { method: 'POST', body: formData })`, return `res.url`.

- [ ] **Step 2: Verify `@campusflow/web` typecheck**

Run: `pnpm --filter @campusflow/web exec tsc --noEmit`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add apps/web/lib/api-client.ts
git commit -m "feat(web): add FormData uploadImage and resolveMediaUrl helpers"
```

---

### Task 3: Merchant Portal Item Photo Upload & List Thumbnails (`/merchant/menu`)

**Files:**
- Modify: `apps/web/app/merchant/(portal)/menu/page.tsx:26-263`

**Interfaces:**
- Consumes: `uploadImage`, `resolveMediaUrl` from `@/lib/api-client`
- Consumes: `POST /products/business/:businessId` (with required `imageUrl`), `PATCH /products/:id/photo`

- [ ] **Step 1: Update `Product` interface and form state in `apps/web/app/merchant/(portal)/menu/page.tsx`**

1. Add `imageUrl?: string | null` to `Product` interface.
2. Add state for `selectedFile` / `uploadedImageUrl` / `isUploadingPhoto` / `photoPreviewUrl` in the Add Item modal.
3. Add a required file input (`accept="image/png,image/jpeg,image/webp,image/gif"`) in the Add Item modal:
   - Selecting a file immediately uploads via `uploadImage(file)` (showing upload spinner + live preview) and stores `uploadedImageUrl`.
   - Disable the "Add Item" submit button (or show validation error toast) if `uploadedImageUrl` is empty.
   - Include `imageUrl: uploadedImageUrl` in the `POST /products/business/${businessId}` payload, and reset photo state on modal close/submit.
4. Render the item's photo thumbnail (`resolveMediaUrl(product.imageUrl)`) on each card in the merchant's list, with a "Change Photo" action calling `uploadImage` + `PATCH /products/${product.id}/photo`.

- [ ] **Step 2: Verify `@campusflow/web` build**

Run: `pnpm --filter @campusflow/web build`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add apps/web/app/merchant/\(portal\)/menu/page.tsx
git commit -m "feat(web): require item photo upload on merchant menu page"
```

---

### Task 4: Customer Storefront & Directory Photo Display (`/shop/[id]` and `/directory`)

**Files:**
- Modify: `apps/web/app/shop/[id]/page.tsx:19-355`
- Modify: `apps/web/app/directory/page.tsx:20-325`

**Interfaces:**
- Consumes: `resolveMediaUrl` from `@/lib/api-client`
- Consumes: `Product.imageUrl` returned by `GET /businesses/:id` and `GET /businesses`

- [ ] **Step 1: Display item photos in `apps/web/app/shop/[id]/page.tsx`**

1. Add `imageUrl?: string | null` to `Product` interface.
2. On each product card in the shop's item list, render a clean `aspect-square` / fixed-size photo thumbnail (`<img>` using `resolveMediaUrl(product.imageUrl)` with `object-cover rounded-lg` and an `onError` / `null` fallback showing a subtle `Store` icon placeholder).

- [ ] **Step 2: Display item preview thumbnails in `apps/web/app/directory/page.tsx`**

1. Add `imageUrl?: string | null` to `Product` interface.
2. In the "Popular Items" preview pills on each shop card, if `p.imageUrl` exists, show a small `w-4 h-4 rounded-sm object-cover` thumbnail next to `p.name`.

- [ ] **Step 3: Run full verification**

Run:
- `pnpm --filter @campusflow/contracts build`
- `pnpm --filter @campusflow/api test`
- `pnpm --filter @campusflow/web build`
Expected: All pass with 0 errors.

- [ ] **Step 4: Commit**

```bash
git add apps/web/app/shop/\[id\]/page.tsx apps/web/app/directory/page.tsx
git commit -m "feat(web): display merchant item photos on shop and directory pages"
```
