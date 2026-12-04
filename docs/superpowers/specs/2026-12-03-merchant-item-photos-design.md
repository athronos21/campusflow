# Merchant Item List Photos Design

**Date:** 2026-12-03
**Scope:** Full-stack (`prisma`, `packages/contracts`, `apps/api`, `apps/web`)
**Status:** Proposed

---

## 1. Intent & Why

Every merchant on CampusFlow has a catalog/menu/service list (`Product`), but items currently have only text (`name`, `description`, `priceMinor`). Requiring a photo for every merchant item lets students visually see what each shop, lounge, salon, or service offers before ordering or booking.

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
1. **Required Item Photo on Creation:** Every new item added by a merchant must include a photo (`imageUrl`), enforced in `@campusflow/contracts`, `apps/api`, and the merchant portal UI (`/merchant/menu`).
2. **Photo Upload Reuse:** Use the existing `POST /upload` endpoint (`apps/api/src/upload/upload.controller.ts`) and static `/uploads` serving (`apps/api/src/main.ts`) so merchants upload an image file and preview it before saving.
3. **Customer Visibility:** Display item photos on the merchant storefront (`/shop/[id]`), merchant menu management (`/merchant/menu`), and directory previews (`/directory`), with a clean fallback only if a legacy item has no `imageUrl`.
4. **Seed Data:** Populate realistic photo URLs or placeholders for seeded products in `prisma/seed.ts`.

### Non-Goals
- External S3/MinIO/R2 object storage migration in this pass.
- Modifying `apps/mobile` in this pass (API remains backwards-compatible; `imageUrl` is exposed on product payloads for future mobile use).

### Anti-Goals
- Breaking existing database rows or migrations by making `image_url` non-nullable at the SQL column level without backfill.
- Allowing merchants to submit new items without uploading a photo.

## 3. Approaches Considered

1. **Approach A (Selected): Reuse `POST /upload` + `imageUrl` on `Product`**
   - Add `imageUrl String? @map("image_url")` to `Product` in `prisma/schema.prisma`, require `imageUrl` in `CreateProductSchema`, upload via `POST /upload` in `/merchant/menu`, and render photos in `/shop/[id]` and `/directory`.
   - *Why:* Zero new infra, reuses existing upload + static file serving, fast to ship and test.
   - *Trade-off:* Files are stored on local disk under `apps/api/uploads` (needs a persistent volume in multi-container deployments).

2. **Approach B: External Object Storage (S3 / MinIO / R2)**
   - Replace local disk uploads with presigned object storage URLs.
   - *Trade-off:* Better for multi-instance scaling, but requires external bucket setup and credentials not yet configured.

## 4. Technical Design (Builder Calls)

- **Database (`prisma/schema.prisma`):** Add `imageUrl String? @map("image_url")` to `Product`. Nullable in SQL for safe migration on existing rows, while enforced as required on creation in Zod/API/UI.
- **Contracts (`packages/contracts/src/products.ts`):** Add `imageUrl: z.string().trim().min(1, 'Item photo is required')` to `CreateProductSchema`. Add `UpdateProductPhotoSchema` (or `UpdateProductSchema`) if needed for updating photos.
- **API (`apps/api/src/catalog`):** Persist `dto.imageUrl` in `CatalogService.createProduct`. Expose `PATCH /products/:id/photo` (or `PATCH /products/:id`) if merchants need to replace a photo on existing items. Ensure `GET /products` and `GET /businesses/:id` return `imageUrl` (already included by Prisma spread).
- **Web (`apps/web`):**
  - **URL Helper:** Resolve `/uploads/...` against the API base URL (`NEXT_PUBLIC_API_URL` / `apiClient` origin) so images load cleanly from `apps/web`.
  - **Merchant Menu (`/merchant/menu`):** Add required image file picker + upload via `POST /upload` with live thumbnail preview and validation before submit; show item thumbnails in the merchant's list.
  - **Customer Storefront (`/shop/[id]`):** Show item photo thumbnails on every product/service card (and cart/order summary if helpful), with a clean icon fallback only for legacy items lacking `imageUrl`.
  - **Directory (`/directory`):** Show a small preview thumbnail next to featured items on shop cards when available.

## 5. Verification Plan

1. `prisma generate` / `prisma db push` (or migration) succeeds cleanly.
2. `pnpm --filter @campusflow/contracts build` passes.
3. API tests verify `createProduct` rejects missing `imageUrl` and persists valid `imageUrl`.
4. `pnpm --filter @campusflow/web build` passes with no TypeScript/lint errors.
