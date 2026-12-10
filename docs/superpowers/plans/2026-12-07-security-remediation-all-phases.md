# CampusFlow Security & Production Readiness Remediation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix all critical security, authorization, financial integrity, and production readiness issues identified in the technical audit across 4 phases.

**Reference Audit:** Comprehensive 10-part technical audit covering architecture, frontend, backend, database, auth/security, API design, code quality, performance, deployment, and UI/UX.

**Critical Severity Issues Blocking Production:**
- Default user authentication fallback
- Legacy token parsing allowing privilege escalation
- Payment verification without provider confirmation
- Wallet top-up without external payment verification
- Missing ownership checks on orders, bookings, payments
- Unauthenticated SSE subscriptions
- Production fallback secrets and public database exposure

## Global Constraints

- Never introduce breaking changes to existing mobile app contracts without explicit versioning
- All monetary values must remain in integer minor units (BigInt) and serialized as strings
- JWT must use environment-configured secret with proper expiration
- All protected endpoints must enforce both authentication AND authorization
- Database constraints must not block legitimate business operations (e.g., seat reuse after cancellation)
- Webhook endpoints must verify signatures before processing
- SSE subscriptions must be authenticated and authorized
- Production environment must fail startup if required secrets are missing
- Database must not be publicly exposed (remove port mapping in production)
- Use versioned Prisma migrations for production, not `db push`
- No demo credentials in production environments

## Review Focus

1. **Authentication integrity:** Every request without valid credentials must return 401, never default to a seeded user
2. **Authorization enforcement:** Every protected operation must verify user owns the resource or has the required role
3. **Financial safety:** No wallet credit or payment success without verified external confirmation
4. **Payment security:** Webhooks must verify signatures; verifyPayment must check provider confirmation
5. **Database safety:** Cancelled seats must be reusable; constraints must support business logic
6. **Production security:** No fallback secrets, no public database ports, no demo credentials
7. **Test coverage:** Authorization and security flows must have integration tests
8. **Code quality:** ESLint configured, consistent error handling, typed DTOs

---

## Phase 1: Security and Financial Integrity

### Task 1.1: Remove Default User Authentication Fallback

**Files:**
- Modify: `apps/api/src/common/guards/jwt-auth.guard.ts`

**Issues:**
- Missing bearer token authenticates as seeded student
- Legacy token parsing selects admin/merchant based on token content
- User status (active/suspended/deleted) not enforced
- Membership status not checked

**Required Changes:**
- Remove default user fallback completely
- Remove legacy token parsing logic
- Check `user.status === 'active'` before authenticating
- Check membership status is 'active' before assigning roles
- Verify membership belongs to requested campus if applicable
- Return HTTP 401 for all invalid, missing, or expired credentials

**Interfaces:**
- Produces: Strict JWT authentication guard that rejects all invalid credentials

- [ ] **Step 1: Remove default user fallback and legacy token parsing**
- [ ] **Step 2: Add user status validation (must be active)**
- [ ] **Step 3: Add membership status validation (must be active)**
- [ ] **Step 4: Ensure 401 response for all auth failures**
- [ ] **Step 5: Write integration test: missing token returns 401**
- [ ] **Step 6: Write integration test: suspended user returns 403**
- [ ] **Step 7: Commit**

---

### Task 1.2: Fix Payment Verification Security

**Files:**
- Modify: `apps/api/src/payments/payments.service.ts`
- Modify: `apps/api/src/payments/payments.controller.ts`

**Issues:**
- `verifyPayment()` endpoint can be called by any authenticated user
- No verification that payment provider actually received money
- Webhook signature verification is optional (missing signatures not rejected)

**Required Changes:**
- Add ownership check: only payment owner or admin can verify
- Webhook MUST reject requests without valid signature
- Webhook MUST verify provider transaction status before marking paid
- Add idempotency: duplicate webhook calls should not double-credit
- Move verification logic to webhook; client endpoint should only query status

**Interfaces:**
- Produces: Secure payment verification with provider confirmation

- [ ] **Step 1: Add ownership check to verifyPayment endpoint**
- [ ] **Step 2: Make webhook signature verification mandatory (reject missing)**
- [ ] **Step 3: Add provider transaction status verification in webhook**
- [ ] **Step 4: Add idempotency key handling for duplicate webhooks**
- [ ] **Step 5: Write integration test: non-owner cannot verify payment**
- [ ] **Step 6: Write integration test: invalid webhook signature rejected**
- [ ] **Step 7: Write integration test: duplicate webhook no double-credit**
- [ ] **Step 8: Commit**

---

### Task 1.3: Secure Wallet Top-Up

**Files:**
- Modify: `apps/api/src/wallet/wallet.service.ts`
- Modify: `apps/api/src/wallet/wallet.controller.ts`

**Issues:**
- Top-up directly credits balance without external payment confirmation
- Can create wallet value without proving money received

**Required Changes:**
- Remove direct top-up endpoint or require admin role
- Top-up must only happen via verified payment webhook
- Or: add payment provider verification before credit
- Enforce treasury balance constraints
- Make idempotency retry-safe (return existing transaction on repeat)

**Interfaces:**
- Produces: Wallet top-up only after verified payment

- [ ] **Step 1: Remove or restrict direct top-up endpoint (admin only)**
- [ ] **Step 2: Ensure wallet credit only via verified payment webhook**
- [ ] **Step 3: Add treasury balance constraint checks**
- [ ] **Step 4: Improve idempotency: return existing transaction on duplicate key**
- [ ] **Step 5: Write integration test: top-up without payment rejected**
- [ ] **Step 6: Write integration test: duplicate transfer returns same transaction**
- [ ] **Step 7: Commit**

---

### Task 1.4: Add Ownership Checks to Orders

**Files:**
- Modify: `apps/api/src/orders/orders.service.ts`
- Modify: `apps/api/src/orders/orders.controller.ts`

**Issues:**
- Order status updates lack merchant ownership verification
- Merchant can request another business's orders
- SSE stream is unauthenticated
- SSE allows subscribers to choose filters (data leak risk)

**Required Changes:**
- Add merchant ownership check before order status updates
- Add business membership check before reading orders
- Authenticate SSE connections
- Authorize SSE subscriptions (only own orders or own business orders)
- Remove client-side filter selection; enforce server-side authorization

**Interfaces:**
- Produces: Order operations with proper ownership authorization

- [ ] **Step 1: Add merchant ownership check to updateOrderStatus**
- [ ] **Step 2: Add business membership check to getOrders**
- [ ] **Step 3: Add authentication to SSE endpoint**
- [ ] **Step 4: Add authorization to SSE (subscribe only to own orders)**
- [ ] **Step 5: Remove client-side filter selection from SSE**
- [ ] **Step 6: Write integration test: student cannot update order status**
- [ ] **Step 7: Write integration test: merchant cannot read other business orders**
- [ ] **Step 8: Write integration test: unauthorized SSE subscription rejected**
- [ ] **Step 9: Commit**

---

### Task 1.5: Add Ownership Checks to Bookings

**Files:**
- Modify: `apps/api/src/bookings/bookings.service.ts`
- Modify: `apps/api/src/bookings/bookings.controller.ts`

**Issues:**
- Booking status updates lack provider authorization
- Only customer ownership checked on cancellation

**Required Changes:**
- Add business ownership/staff check before updating booking status
- Verify user is business owner or authorized staff member
- Add authorization test for status updates

**Interfaces:**
- Produces: Booking operations with provider authorization

- [ ] **Step 1: Add business ownership check to updateBookingStatus**
- [ ] **Step 2: Add staff membership verification**
- [ ] **Step 3: Write integration test: customer cannot update booking status**
- [ ] **Step 4: Write integration test: non-staff cannot update business bookings**
- [ ] **Step 5: Commit**

---

### Task 1.6: Secure Payment and Notification Ownership

**Files:**
- Modify: `apps/api/src/payments/payments.service.ts`
- Modify: `apps/api/src/notifications/notifications.service.ts`

**Issues:**
- Payment reading lacks ownership verification
- Notification read status updates need ownership validation

**Required Changes:**
- Add payment ownership check before allowing read
- Add notification ownership check before marking read
- Ensure only user can read their own payments
- Ensure only user can mark their own notifications as read

**Interfaces:**
- Produces: Payment and notification operations with ownership

- [ ] **Step 1: Add ownership check to getPayment**
- [ ] **Step 2: Add ownership check to markNotificationRead**
- [ ] **Step 3: Write integration test: user cannot read another's payment**
- [ ] **Step 4: Write integration test: user cannot mark another's notification read**
- [ ] **Step 5: Commit**

---

### Task 1.7: Fix Production Security Configuration

**Files:**
- Modify: `docker-compose.prod.yml`
- Modify: `.env.example`
- Modify: `apps/api/src/main.ts` (add startup validation)

**Issues:**
- Production credentials have default fallback values
- PostgreSQL port 5432 publicly mapped
- JWT secret has fallback
- CORS configured with wildcard origin and credentials

**Required Changes:**
- Remove all production fallback secrets (fail startup if missing)
- Remove public PostgreSQL port mapping from production
- Configure explicit CORS origins (no wildcard with credentials)
- Add startup validation: fail if JWT_SECRET is default or missing
- Add startup validation: fail if database URL has default password

**Interfaces:**
- Produces: Production configuration that fails fast on missing secrets

- [ ] **Step 1: Remove fallback values from docker-compose.prod.yml**
- [ ] **Step 2: Remove public PostgreSQL port mapping**
- [ ] **Step 3: Configure explicit CORS origins in main.ts**
- [ ] **Step 4: Add JWT_SECRET validation on startup**
- [ ] **Step 5: Add DATABASE_URL validation on startup**
- [ ] **Step 6: Update .env.example with no fallbacks**
- [ ] **Step 7: Commit**

---

### Task 1.8: Fix JWT Expiration and Refresh Token

**Files:**
- Modify: `apps/api/src/auth/auth.service.ts`
- Modify: `apps/api/src/auth/auth.controller.ts`

**Issues:**
- JWT_EXPIRATION env var not used (hardcoded 7 days)
- Refresh token is same as access token
- No real refresh token rotation or revocation

**Required Changes:**
- Use JWT_EXPIRATION from environment (default 15m)
- Implement proper refresh token with:
  - Separate token from access token
  - Rotation on refresh
  - Revocation capability
  - Or remove refresh token feature until properly implemented

**Interfaces:**
- Produces: JWT with proper expiration and refresh token flow

- [ ] **Step 1: Use JWT_EXPIRATION env var for access token**
- [ ] **Step 2: Implement proper refresh token (separate from access)**
- [ ] **Step 3: Add refresh token rotation**
- [ ] **Step 4: Add refresh token revocation**
- [ ] **Step 5: Write integration test: expired token rejected**
- [ ] **Step 6: Write integration test: refresh token rotation works**
- [ ] **Step 7: Commit**

---

## Phase 2: Business Correctness

### Task 2.1: Fix Cancelled Transport Seat Reuse

**Files:**
- Modify: `prisma/schema.prisma`
- Modify: `apps/api/src/transport/transport.service.ts`

**Issues:**
- Unique constraint on (tripId, seatNumber) blocks reuse after cancellation
- Cancellation changes status but doesn't delete reservation

**Required Changes:**
- Remove unique constraint on (tripId, seatNumber)
- Add unique constraint on (tripId, seatNumber, status) where status in ('reserved', 'confirmed')
- Or: add separate active seat occupancy table with unique constraint
- Update cancellation to release seat from occupancy table
- Add test verifying cancelled seat can be rebooked

**Interfaces:**
- Produces: Database schema allowing seat reuse after cancellation

- [ ] **Step 1: Add status to unique constraint or create occupancy table**
- [ ] **Step 2: Update migration script**
- [ ] **Step 3: Update cancellation service to release seat**
- [ ] **Step 4: Write integration test: cancelled seat can be rebooked**
- [ ] **Step 5: Commit**

---

### Task 2.2: Implement Stock Reservation and Deduction

**Files:**
- Modify: `apps/api/src/orders/orders.service.ts`
- Modify: `prisma/schema.prisma` (add stock fields if needed)

**Issues:**
- No stock quantity decremented when order created
- No sufficient stock validation
- No stock release on order cancellation

**Required Changes:**
- Add stockQuantity field to Product model (if not present)
- Validate sufficient stock before order creation
- Decrement stock in transaction with order creation
- Restore stock on order cancellation
- Handle race conditions with optimistic locking or database constraints

**Interfaces:**
- Produces: Order creation with stock management

- [ ] **Step 1: Verify Product model has stockQuantity field**
- [ ] **Step 2: Add stock validation to order creation**
- [ ] **Step 3: Add stock decrement in order transaction**
- [ ] **Step 4: Add stock restoration on cancellation**
- [ ] **Step 5: Write integration test: insufficient stock rejected**
- [ ] **Step 6: Write integration test: stock decremented on order**
- [ ] **Step 7: Write integration test: stock restored on cancellation**
- [ ] **Step 8: Commit**

---

### Task 2.3: Add Idempotent Payment Processing

**Files:**
- Modify: `apps/api/src/payments/payments.service.ts`

**Issues:**
- Payment idempotency key exists but not used correctly
- Duplicate requests can cause database errors instead of returning original

**Required Changes:**
- Check idempotency key before creating payment
- If key exists and payment succeeded, return existing payment
- If key exists and payment failed, allow retry with error
- Add idempotency key to Payment model unique constraint
- Return 409 Conflict for duplicate attempts with different parameters

**Interfaces:**
- Produces: Idempotent payment creation and verification

- [ ] **Step 1: Add idempotency key check before payment creation**
- [ ] **Step 2: Return existing payment if idempotency key matches and succeeded**
- [ ] **Step 3: Add unique constraint on idempotency key**
- [ ] **Step 4: Write integration test: duplicate payment request returns same**
- [ ] **Step 5: Write integration test: conflicting idempotency returns 409**
- [ ] **Step 6: Commit**

---

### Task 2.4: Add Payment Reconciliation

**Files:**
- Create: `apps/api/src/payments/reconciliation.service.ts`
- Modify: `apps/api/src/payments/payments.module.ts`

**Issues:**
- No reconciliation workflow for mismatched payments
- No way to detect payments marked paid but not actually received

**Required Changes:**
- Create reconciliation service to compare:
  - Payment records vs provider transaction records
  - Wallet balances vs transaction history
- Add admin endpoint to trigger reconciliation
- Add alert/flag for discrepancies
- Document reconciliation process

**Interfaces:**
- Produces: Payment reconciliation service and admin endpoint

- [ ] **Step 1: Create reconciliation service skeleton**
- [ ] **Step 2: Add provider record comparison logic**
- [ ] **Step 3: Add wallet balance vs ledger comparison**
- [ ] **Step 4: Add admin reconciliation endpoint**
- [ ] **Step 5: Write integration test: reconciliation detects discrepancy**
- [ ] **Step 6: Commit**

---

### Task 2.5: Standardize BigInt Serialization

**Files:**
- Modify: All service files that serialize BigInt
- Focus: `orders.service.ts`, `wallet.service.ts`, `transport.service.ts`, `payments.service.ts`

**Issues:**
- Some services convert BigInt to Number (loses precision)
- Some convert to string (correct)
- Inconsistent across codebase

**Required Changes:**
- Replace all `Number(bigIntValue)` with `bigIntValue.toString()`
- Add shared helper function `serializeBigInt(obj)` that recursively converts
- Apply to all API responses containing monetary values
- Ensure Zod contracts expect string for monetary fields

**Interfaces:**
- Produces: Consistent string-based BigInt serialization

- [ ] **Step 1: Create shared BigInt serialization helper**
- [ ] **Step 2: Apply to orders service**
- [ ] **Step 3: Apply to wallet service**
- [ ] **Step 4: Apply to transport service**
- [ ] **Step 5: Apply to payments service**
- [ ] **Step 6: Write integration test: large monetary values preserve precision**
- [ ] **Step 7: Commit**

---

### Task 2.6: Implement Booking and Order Lifecycle Rules

**Files:**
- Modify: `apps/api/src/bookings/bookings.service.ts`
- Modify: `apps/api/src/orders/orders.service.ts`

**Issues:**
- No automatic expiry for unpaid orders/bookings
- No payment expiry enforcement
- No clear state transition rules

**Required Changes:**
- Add payment expiry (e.g., 15 minutes)
- Add automatic cancellation of unpaid orders after expiry
- Add booking expiry for unconfirmed appointments
- Document allowed state transitions
- Add validation for invalid transitions

**Interfaces:**
- Produces: Order and booking lifecycle with expiry

- [ ] **Step 1: Add payment expiry timestamp to orders**
- [ ] **Step 2: Add scheduled job to cancel expired unpaid orders**
- [ ] **Step 3: Add booking expiry for unconfirmed**
- [ ] **Step 4: Add state transition validation**
- [ ] **Step 5: Document lifecycle rules in code comments**
- [ ] **Step 6: Write integration test: expired order auto-cancelled**
- [ ] **Step 7: Commit**

---

## Phase 3: Engineering Quality

### Task 3.1: Add API ESLint Configuration

**Files:**
- Create: `apps/api/.eslintrc.json`
- Create: `apps/api/.eslintignore`
- Modify: `apps/api/package.json` (add lint script)

**Issues:**
- API lint command only prints "no ESLint configured"
- No linting rules for backend

**Required Changes:**
- Create ESLint configuration for NestJS/TypeScript
- Add rules for:
  - No `any` types without explicit comment
  - Consistent error handling
  - Import ordering
  - Unused variables
- Add lint script to package.json
- Run lint and fix initial issues

**Interfaces:**
- Produces: Working ESLint configuration for API

- [ ] **Step 1: Create .eslintrc.json with NestJS rules**
- [ ] **Step 2: Create .eslintignore**
- [ ] **Step 3: Add lint script to package.json**
- [ ] **Step 4: Run lint and fix issues**
- [ ] **Step 5: Add lint to CI workflow**
- [ ] **Step 6: Commit**

---

### Task 3.2: Add API Integration and Security Tests

**Files:**
- Create: `apps/api/test/integration/auth.integration.spec.ts`
- Create: `apps/api/test/integration/payments.integration.spec.ts`
- Create: `apps/api/test/integration/orders.integration.spec.ts`
- Create: `apps/api/test/integration/bookings.integration.spec.ts`

**Issues:**
- Limited test coverage for authorization
- No integration tests for security boundaries

**Required Changes:**
- Create integration test suite for auth (401/403 scenarios)
- Create integration test suite for payments (ownership, signatures)
- Create integration test suite for orders (merchant authorization)
- Create integration test suite for bookings (provider authorization)
- Add test database setup/teardown
- Add to CI workflow

**Interfaces:**
- Produces: Security integration test suite

- [ ] **Step 1: Create auth integration tests**
- [ ] **Step 2: Create payments integration tests**
- [ ] **Step 3: Create orders integration tests**
- [ ] **Step 4: Create bookings integration tests**
- [ ] **Step 5: Add to CI workflow**
- [ ] **Step 6: Commit**

---

### Task 3.3: Add Pagination to List Endpoints

**Files:**
- Modify: `apps/api/src/orders/orders.controller.ts`
- Modify: `apps/api/src/orders/orders.service.ts`
- Modify: `apps/api/src/transport/transport.controller.ts`
- Modify: `apps/api/src/transport/transport.service.ts`
- Modify: `apps/api/src/businesses/businesses.controller.ts`
- Modify: `apps/api/src/businesses/businesses.service.ts`

**Issues:**
- Unrestricted findMany() queries
- No pagination on list endpoints
- Performance risk with large datasets

**Required Changes:**
- Add pagination DTO (page, limit, cursor)
- Implement cursor-based pagination for large datasets
- Implement offset-based pagination for smaller datasets
- Add total count metadata
- Update controllers to accept pagination params
- Update services to apply pagination

**Interfaces:**
- Produces: Paginated list endpoints

- [ ] **Step 1: Create pagination DTO**
- [ ] **Step 2: Add pagination to orders endpoint**
- [ ] **Step 3: Add pagination to transport trips endpoint**
- [ ] **Step 4: Add pagination to businesses endpoint**
- [ ] **Step 5: Write integration test: pagination works correctly**
- [ ] **Step 6: Commit**

---

### Task 3.4: Refactor Oversized Web Pages

**Files:**
- Modify: `apps/web/app/transport/page.tsx` (31 KB)
- Modify: `apps/web/app/explore/page.tsx` (28 KB)
- Modify: `apps/web/app/marketplace/page.tsx` (17 KB)

**Issues:**
- Large components hard to maintain and test
- Mixed concerns in single file

**Required Changes:**
- Extract components into subdirectories
- Extract custom hooks
- Extract service/API calls
- Structure: page.tsx, components/, hooks/, services/

**Interfaces:**
- Produces: Modularized page components

- [ ] **Step 1: Refactor transport page**
- [ ] **Step 2: Refactor explore page**
- [ ] **Step 3: Refactor marketplace page**
- [ ] **Step 4: Verify pages still work**
- [ ] **Step 5: Commit**

---

### Task 3.5: Standardize API Error Responses

**Files:**
- Create: `apps/api/src/common/exceptions/business.exception.ts`
- Modify: All services to use consistent error types

**Issues:**
- Inconsistent error types (throw vs return)
- No standardized error response format

**Required Changes:**
- Create business exception classes
- Define standard error response format
- Update services to throw business exceptions
- Add global exception filter to format responses
- Document error response structure

**Interfaces:**
- Produces: Consistent API error responses

- [ ] **Step 1: Create business exception classes**
- [ ] **Step 2: Create global exception filter**
- [ ] **Step 3: Update services to use business exceptions**
- [ ] **Step 4: Write integration test: error responses follow format**
- [ ] **Step 5: Commit**

---

### Task 3.6: Implement Structured Logging

**Files:**
- Create: `apps/api/src/common/logger/logger.service.ts`
- Modify: `apps/api/src/main.ts` (initialize logger)
- Modify: Key services to add logging

**Issues:**
- Limited structured audit information
- No correlation IDs
- Hard to trace requests across services

**Required Changes:**
- Add structured logging service (Winston or Pino)
- Add request correlation ID middleware
- Add logging to:
  - Authentication attempts
  - Payment operations
  - Wallet transfers
  - Order creation/status changes
- Log format: JSON with timestamp, level, correlationId, context

**Interfaces:**
- Produces: Structured logging with correlation IDs

- [ ] **Step 1: Create logger service**
- [ ] **Step 2: Add correlation ID middleware**
- [ ] **Step 3: Add logging to auth service**
- [ ] **Step 4: Add logging to payments service**
- [ ] **Step 5: Add logging to wallet service**
- [ ] **Step 6: Commit**

---

## Phase 4: Production Preparation

### Task 4.1: Replace db push with Prisma Migrations

**Files:**
- Modify: `scripts/deploy-staging.ps1` (or equivalent)
- Modify: `.github/workflows/ci.yml`
- Create: Prisma migration files for all schema changes

**Issues:**
- Staging deployment uses `db push`
- No versioned migrations for production

**Required Changes:**
- Create migration files for all current schema
- Update deployment scripts to use `migrate deploy` instead of `db push`
- Add migration step to CI workflow
- Test migration rollback

**Interfaces:**
- Produces: Versioned Prisma migrations for production

- [ ] **Step 1: Create baseline migration from current schema**
- [ ] **Step 2: Update deployment script to use migrations**
- [ ] **Step 3: Add migration step to CI**
- [ ] **Step 4: Test migration and rollback**
- [ ] **Step 5: Commit**

---

### Task 4.2: Remove Demo Credentials from Production

**Files:**
- Modify: `prisma/seed.ts` (add environment check)
- Modify: Deployment scripts (skip seed in production)

**Issues:**
- Seed script creates demo accounts with known password
- Staging deployment runs seed automatically

**Required Changes:**
- Add environment check to seed (only run in dev/staging)
- Add NODE_ENV check
- Update deployment scripts to skip seed in production
- Document production setup requires manual admin creation

**Interfaces:**
- Produces: Seed that only runs in non-production

- [ ] **Step 1: Add NODE_ENV check to seed script**
- [ ] **Step 2: Update deployment scripts to skip seed in prod**
- [ ] **Step 3: Test seed respects environment**
- [ ] **Step 4: Commit**

---

### Task 4.3: Add Backup and Restoration Testing

**Files:**
- Create: `scripts/backup-database.sh`
- Create: `scripts/restore-database.sh`
- Create: `scripts/test-backup-restore.sh`

**Issues:**
- No backup procedures documented
- No restoration testing

**Required Changes:**
- Create database backup script (pg_dump)
- Create database restoration script
- Create test script that:
  - Backs up database
  - Makes changes
  - Restores from backup
  - Verifies data integrity
- Add to CI or cron for regular backups
- Document backup frequency and retention

**Interfaces:**
- Produces: Backup and restoration scripts with tests

- [ ] **Step 1: Create backup script**
- [ ] **Step 2: Create restore script**
- [ ] **Step 3: Create test script**
- [ ] **Step 4: Run test and verify**
- [ ] **Step 5: Document backup procedures**
- [ ] **Step 6: Commit**

---

### Task 4.4: Build and Test Docker Production Images in CI

**Files:**
- Modify: `.github/workflows/ci.yml`
- Modify: `docker-compose.prod.yml`

**Issues:**
- CI validates Compose but doesn't build images
- No integration test of production container startup

**Required Changes:**
- Add Docker build step to CI
- Add container startup test
- Add health check verification
- Test production images can start successfully
- Test database connection from container

**Interfaces:**
- Produces: CI that builds and tests production Docker images

- [ ] **Step 1: Add Docker build step to CI**
- [ ] **Step 2: Add container startup test**
- [ ] **Step 3: Add health check verification**
- [ ] **Step 4: Run CI and verify**
- [ ] **Step 5: Commit**

---

### Task 4.5: Improve Mobile Performance

**Files:**
- Modify: `apps/mobile/lib/services/` (API services)
- Modify: `apps/mobile/lib/models/`

**Issues:**
- No offline caching
- No retry handling
- No connection-state awareness

**Required Changes:**
- Add offline-friendly caching (sqflite or hive)
- Add retry logic with exponential backoff
- Add connection state awareness
- Add image compression helpers
- Test on poor network conditions

**Interfaces:**
- Produces: Mobile app with offline support and retry logic

- [ ] **Step 1: Add offline caching layer**
- [ ] **Step 2: Add retry logic to API services**
- [ ] **Step 3: Add connection state awareness**
- [ ] **Step 4: Add image compression**
- [ ] **Step 5: Test on slow network**
- [ ] **Step 6: Commit**

---

### Task 4.6: Update Docker Compose for Production

**Files:**
- Modify: `docker-compose.prod.yml`

**Issues:**
- Multiple issues from audit (secrets, ports, CORS)

**Required Changes:**
- Remove all fallback secrets
- Remove public PostgreSQL port
- Add health checks
- Add resource limits
- Add restart policies
- Configure proper logging
- Use environment file with no defaults

**Interfaces:**
- Produces: Production-ready Docker Compose configuration

- [ ] **Step 1: Remove fallback secrets**
- [ ] **Step 2: Remove public port mappings**
- [ ] **Step 3: Add health checks**
- [ ] **Step 4: Add resource limits**
- [ ] **Step 5: Add restart policies**
- [ ] **Step 6: Configure logging**
- [ ] **Step 7: Commit**

---

## Final Verification

### Task 5.1: Run Full Test Suite

**Files:** None (verification only)

- [ ] **Step 1: Run all unit tests**
- [ ] **Step 2: Run all integration tests**
- [ ] **Step 3: Run mobile tests**
- [ ] **Step 4: Run typecheck**
- [ ] **Step 5: Run lint**
- [ ] **Step 6: Verify all pass**

---

### Task 5.2: Security Audit Verification

**Files:** None (verification only)

- [ ] **Step 1: Verify missing token returns 401**
- [ ] **Step 2: Verify suspended user returns 403**
- [ ] **Step 3: Verify payment ownership enforced**
- [ ] **Step 4: Verify webhook signature required**
- [ ] **Step 5: Verify wallet top-up requires payment**
- [ ] **Step 6: Verify order ownership enforced**
- [ ] **Step 7: Verify SSE authentication required**
- [ ] **Step 8: Verify production fails without secrets**

---

### Task 5.3: Final Commit and Documentation

**Files:**
- Create: `docs/SECURITY_REMEDIATION.md`
- Modify: `README.md` (add security section)

- [ ] **Step 1: Document all changes made**
- [ ] **Step 2: Update README with security notes**
- [ ] **Step 3: Final commit**
- [ ] **Step 4: Create git tag for remediation baseline**
