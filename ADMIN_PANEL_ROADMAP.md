# Admin Panel Rebuild: Requirements, Roadmap, and Agent Handoff

> This document is the authoritative working contract for the independent admin-panel PR. Keep it in English. Update it in the same PR whenever implementation, tests, decisions, or scope change. The latest status in this file must describe the actual repository state, not intended work.

## 1. Goal and Scope

Rework the Vedzmani staff-facing admin experience so a non-technical store administrator can manage the complete storefront workflow from one coherent workspace.

The approved scope consists of:
1. Product creation.
2. Product browsing and editing.
3. Category management.
4. Storefront/site customization.
5. Paid-order management and customer-visible fulfillment status.
6. Sales and finance reporting.
7. Safe image ingestion and WebP optimization.
8. A developer attribution block at the bottom of the About page.

This is one independent feature branch and one PR. Do not merge or deploy partial work simply because a subsection is complete. Keep the PR reviewable through clear commits and this roadmap.

## 2. Non-Negotiable Engineering Rules

- Django/DRF is the authority for business rules, permissions, validation, pricing, inventory, order state, and financial aggregation. Next.js is a presentation client.
- PostgreSQL is the source of truth. Redis must not become authoritative for orders, payments, inventory, or sales totals.
- Preserve existing customer, product, variant, image, inventory, order, and payment records. UI replacement is not permission to delete or reset data.
- Never run destructive production database operations as part of this PR. No production migration is to be applied before its plan, reversibility, backup, and rollout are reviewed.
- Never use `docker compose down -v`.
- Never print or request full production Compose configuration or environment values. They contain secrets.
- Do not change payment-provider behavior, checkout enablement flags, shipping policy, or stock reservation policy unless a specific requirement in this document demands it and the owner explicitly approves the design.
- Keep the existing modular-monolith architecture. No microservices, new database, queue, or infrastructure product without a measured requirement and explicit approval.
- Use existing domain models and API contracts where they satisfy the requirements. Extend them additively and compatibly where possible.
- Admin endpoints must enforce staff authorization on the server. Hiding UI controls is not authorization.
- Validate all writes server-side. Use database transactions and row locks for inventory and order state transitions where needed.
- Never trust browser-submitted prices, paid status, sales totals, or inventory totals.
- Add tests for permissions, validation, concurrency-sensitive behavior, and customer-visible effects.
- Do not invent business policy. Record unresolved decisions here and stop before implementing dependent behavior.
- Keep the PR independent of production deployment. Merge approval and deployment are separate owner decisions.

## 3. Approved Functional Requirements

### 3.1 Product Creation

Provide one simple, coherent product-creation flow containing all product data. Avoid splitting required product setup across unrelated admin pages.

Required fields and behavior:
- Product name.
- Select an existing category.
- Base price.
- Optional percentage discount.
- When discount is enabled, show the discounted price prominently, show the original price struck through, and show the discount percentage. The server must calculate and validate the final sale price; the browser preview is informational only.
- Product description, rendered in the product detail page's description area.
- One or more color variants. Each color has a human-readable name and a color swatch/hex value.
- Upload images for each color independently.
- Allow image ordering and image deletion. The first image in the saved order is the card/representative image for that color.
- Add sizes to each color. Admin chooses the size label and sets initial stock using visible plus/minus controls. The server must reject negative stock and invalid size references.
- For each size, allow multiple measurement rows. Each row has a measurement name, value, optional unit, and delete action. Unit examples include centimetres. Do not force a unit when it is not applicable.
- Show the calculated total initial stock before saving. Calculate it from the current draft across all color-size combinations and validate it server-side.
- Save the product and its variants as one coherent operation. Avoid leaving half-created products when validation fails.

UX principles:
- Keep the workflow understandable for a non-technical operator.
- Group fields in the order the operator thinks about a product: identity/category/pricing, description, colors/images, sizes/stock/measurements, review/total, save.
- Make the selected color and selected size context explicit so images and measurements cannot accidentally be attached to the wrong variant.
- Use accessible labels, keyboard-operable controls, clear validation, loading states, and a useful success/error message.
- Preserve the storefront's existing product and variant representation unless an additive API change is required.

### 3.2 Product Management and Editing

- Show the catalog as a visual grid/list of product cards, using storefront-relevant imagery and product information.
- Selecting a card opens an editor that presents the product's complete information in a layout close to the customer-facing product page.
- All product fields must be editable: name, category, price, discount, description, colors, swatches, color images, image order, sizes, stock, and per-size measurements.
- Support adding and deleting editable items where domain constraints allow.
- Provide an explicit action to mark a product unavailable/out of stock. Clarify whether this means product deactivation, variant deactivation, or stock adjustment in the UI and preserve inventory audit rules. Do not silently rewrite stock to achieve a visual status.
- Provide an explicit save action with unsaved-change protection and clear save feedback.
- Respect historical references and PROTECT constraints. Where records cannot safely be deleted because they are referenced by orders or inventory history, use a supported deactivation/archive behavior and explain it to the operator.

### 3.3 Category Management

- List all categories and allow adding, renaming/editing, reordering, activating/deactivating, and deleting where safe.
- Active categories appear in the customer-facing category navigation and product category selectors.
- Inactive categories must not be exposed to customers or offered for new product assignment, while existing product/order history remains readable.
- A newly created active category must become selectable in product creation without a code deployment.
- Prevent unsafe deletion of categories that are referenced by products or historical records; use an explicit reassignment/deactivation flow where necessary.
- Reordering must be persisted by the backend, not only rearranged locally.

### 3.4 Site Customization

- Provide a simple overview of editable storefront content.
- Allow administrators to edit supported site texts.
- Allow banner upload, deletion, and ordering.
- One banner may render as a static banner. Multiple active banners render as an automatically advancing slider, changing every five seconds.
- Slider behavior must be accessible: pause/interaction behavior should respect reduced-motion preferences and avoid disruptive focus changes.
- Banner ordering and active/published state must be persisted.
- Do not expose draft content publicly before publication.
- Audit existing homepage/banner/theme/content models and reuse them where suitable rather than creating duplicate content systems.

### 3.5 Order Management

- Admin order list includes orders whose payment has been successfully verified. Do not treat pending/unpaid/failed orders as paid sales.
- Show purchased product, color/size where available, quantity, unit/line amounts, and total amount actually paid.
- Show purchaser/delivery details needed for fulfillment: recipient name, first/last name when stored, address, postal code, national ID when collected and stored, and phone number.
- Do not fabricate missing customer fields. If the current schema does not store a requested field (for example national ID or separate first/last name), record it as a schema/product decision and do not infer it from another field.
- Sensitive customer data must be visible only to authorized staff with an explicit permission. Keep it out of search, filters, logs, analytics, and general API responses unless authorized.
- Admin can transition an order through exactly these customer-facing statuses:
  - `under_review` (Persian label: درحال بررسی) — default for a newly eligible paid order.
  - `confirmed` (تأیید شده).
  - `shipping` (درحال ارسال).
  - `shipped` (ارسال شده).
- The backend owns the transition rules and records status changes. The customer order page must display the current server-owned status.
- Existing payment status and fulfillment status are separate concepts. Never overwrite payment verification state with a fulfillment status.
- Define behavior for existing paid orders when introducing the new default status. Use an additive migration/backfill with a reviewed plan; do not silently rewrite order history.
- Do not introduce cancellation/refund transitions unless separately approved.

### 3.6 Finance and Sales Reporting

- Add a finance dashboard with a sales chart.
- Display daily, weekly, monthly, and yearly sales totals, calculated automatically from server-side verified payments.
- Display the best-selling product, with the ranking metric and time range made explicit.
- Provide an income comparison action for comparing selected periods.
- All displayed aggregates must be computed server-side from authoritative paid/verified transactions and persisted order snapshots, not from client-side cart/product prices.
- Define timezone boundaries explicitly. For this store, use the configured business timezone consistently; do not mix browser-local and server-local boundaries.
- Exclude unpaid, failed, reversed, refunded, or otherwise non-settled transactions according to the final payment-state model. If refund/reversal representation is incomplete, document the limitation and do not claim net revenue.
- Protect finance endpoints with staff permissions. Avoid exposing PII in aggregate responses.
- Add tests for date boundaries, empty periods, multiple currencies/amount units if applicable, and payment-state inclusion/exclusion.

### 3.7 Image Upload and Optimization (Cross-Cutting Requirement)

All admin-uploaded product and banner images must pass through a safe server-side image pipeline.

- Do not trust filename extensions or browser-provided MIME types. Inspect/decode the actual file.
- Allow only explicitly supported raster formats. Reject SVG and arbitrary document formats unless a separately reviewed sanitization pipeline is designed.
- Enforce upload byte-size, pixel-dimension, frame-count, and decompression/resource limits before expensive processing.
- Decode and re-encode accepted images to WebP. Strip unnecessary metadata.
- Generate required responsive variants/thumbnails where the existing storage and delivery architecture expects them.
- Use deterministic, collision-resistant storage keys. Do not use user-provided filenames as storage paths.
- Store dimensions and generated format metadata accurately.
- Process uploads safely and atomically: a failed conversion must not leave a broken product image reference.
- Avoid loading unbounded image payloads into memory. Review the existing image library and storage implementation before choosing processing settings.
- Keep the existing storage abstraction and CDN/public URL behavior. Do not add a new storage vendor as part of this work.
- Add tests for valid JPEG/PNG/WebP input, spoofed extensions/MIME, corrupt images, oversized files/dimensions, animation/multi-frame input, metadata stripping, and output WebP decoding.
- Never claim the pipeline prevents every possible denial-of-service vector; resource limits and infrastructure limits must both be documented.

### 3.8 About Page: Developer Attribution

At the bottom of the About page, add a clearly labeled “طراحان سایت” section with two clickable profile cards/boxes:

- GitHub: https://github.com/mhndev3
  Telegram: https://t.me/Mahan_Dev3
- GitHub: https://github.com/0amirhossein
  Telegram: https://t.me/amirhossein0f

Use the supplied destinations exactly. External links must use safe new-tab attributes if opened in a new tab. Do not invent display names beyond the supplied handles unless confirmed by the owner.

## 4. Preliminary Repository Audit (2026-12-01)

This is a preliminary source inspection, not a complete implementation audit. Re-check the current code before each change.

### Existing architecture
- Repository uses a Next.js App Router frontend and Django/DRF backend as a modular monolith.
- Backend is authoritative for catalog, inventory, orders, pricing, payments, and permissions.
- PostgreSQL is the source of truth.
- Existing contracts include `backend/ADMIN.md`, `backend/CATALOG.md`, `backend/ORDERS.md`, `backend/INVENTORY.md`, and `backend/PAYMENT.md`.

### Existing admin UI observed
- `frontend/src/app/[locale]/admin-panel/page.tsx` contains links for product creation/editing, category management, homepage banners, and successful orders.
- `frontend/src/app/[locale]/admin-panel/catalog/page.tsx` is a large client-side catalog workspace and imports `CreateProductWithVariantsForm`, `VariantImageManager`, and `InventoryHistory`.
- `frontend/src/app/[locale]/admin-panel/catalog/CreateProductWithVariantsForm.tsx` is the current product-creation flow and must be audited end-to-end before replacement.
- `frontend/src/app/[locale]/admin-panel/catalog/taxonomy/page.tsx` already contains category add/edit, ordering, and active/inactive controls in the inspected implementation. Verify whether delete is absent and whether public category APIs honor `is_active`.
- Existing category model includes category-specific product/measurement metadata. Do not preserve an admin-only measurement UI that is disconnected from the product creation workflow.
- Existing homepage banner group/banner, theme, and revision models are present in `backend/apps/catalog/models.py`. Existing banner management UI is under `frontend/src/app/[locale]/admin-panel/homepage/banners/`. Audit APIs and storefront rendering before extending.
- `backend/apps/orders/models.py` currently has payment status values including unpaid/paid/failed, and fulfillment `status` currently has only pending/confirmed. The order model snapshot includes recipient name, province, city, address, postal code, and customer phone. The inspected model does not show separate first/last name or national ID fields.
- `backend/apps/orders/views.py` customer order list/detail are user-scoped. Admin order APIs and permissions must be audited separately.
- Catalog image serializers expose thumbnail/display URLs and image metadata. A dedicated staff image API and documented WebP pipeline already exist (`docs/ADMIN_CATALOG_IMAGES.md`): JPEG/PNG/WebP input, 12 MiB and 40-megapixel limits, server-side decode/re-encode to WebP, opaque storage keys, responsive renditions, reorder, and safe deactivation. The next audit must inspect the actual implementation and test its resource limits before deciding whether hardening is needed; do not build a duplicate optimizer.
- The About page route was not yet located in the preliminary inspection; find the actual route before adding attribution.

## 5. Decisions Required / Do Not Guess

Record an answer here when the owner decides:
- Should the admin “mark unavailable” action deactivate the whole product, deactivate a single color/size variant, or only set available stock to zero? Recommended UX: separate “deactivate product” from stock adjustment, preserving inventory audit history.
- Product deletion: hard deletion is unsafe for order/inventory references. Use archive/deactivate by default.
- What is the exact business timezone for sales reporting? Use Django's configured timezone until owner confirms a different business timezone.
- Does checkout currently collect national ID and separate first/last name? If not, do not add mandatory collection without approval; report the gap.
- What payment state(s) count as settled sales, especially for TorobPay settlement and SEP reversal/refund outcomes? Confirm against payment service state transitions.
- Should order fulfillment status transitions be strictly sequential, or may an authorized admin correct a status backwards? Default recommendation: enforce valid transitions and require explicit privileged correction with audit trail.
- Banner behavior when multiple banners are active: use all active/published banners in the selected banner group, sorted by persisted position.
- Discount calculation rounding: use the backend's integer Toman rounding rule and show the same result in UI/API.
- Image processing library/version and resource ceilings: inspect deployed dependencies and existing code before deciding; avoid unreviewed new dependencies.

## 6. Implementation Roadmap

The PR should be implemented in small, testable phases, all on this branch.

### E2E coverage added (2026-12-01)
- [x] Reuse the repository's existing Playwright setup and isolated Compose E2E workflow; do not introduce a second browser-testing framework.
- [x] Add an E2E-only `admin_session` helper action guarded by `E2E_THROWAWAY_DB=1` and dev/test settings. It creates a real Django staff session with only category view/add/change permissions.
- [x] Add `e2e/tests/admin-panel.spec.ts`: staff dashboard access, category create/rename/deactivate through the real UI and API, and customer denial at both the admin API and dashboard.
- [ ] Verify the new spec is discovered and passes in GitHub Actions on PR #190. A committed test is not a passing test until the workflow run proves it.

### Phase 0 — Audit and Contract (current)
- [x] Create this English roadmap/handoff document.
- [ ] Inspect all current admin routes, API endpoints, serializers, permissions, models, tests, and public storefront consumers.
- [ ] Map every requirement to existing code, missing behavior, and planned changes.
- [ ] Record decisions from Section 5.
- [ ] Add/refresh API and data-flow diagrams or concise written contracts where helpful.

### Phase 1 — Safe Shared Foundations
- [ ] Verify and harden the server-side image optimization pipeline to WebP.
- [ ] Add shared admin API permission/validation patterns where existing code lacks them.
- [ ] Add audit/history support for sensitive stock and fulfillment changes.
- [ ] Confirm product create/update API atomicity and transaction boundaries.

### Phase 2 — Product Workflow
- [ ] Rebuild the product creation flow around the approved end-to-end sequence.
- [ ] Ensure color-specific images and first-image card representation.
- [ ] Ensure per-color/per-size initial stock and measurements save correctly.
- [ ] Rebuild product cards and complete product editor.
- [ ] Add product availability/deactivation action consistent with inventory history.
- [ ] Add backend, frontend, and Playwright coverage.

### Phase 3 — Categories and Storefront Customization
- [ ] Complete category CRUD/reorder/activation with safe delete behavior.
- [ ] Verify inactive category filtering in all public category/product discovery APIs.
- [ ] Complete text/banner editing and persisted ordering.
- [ ] Implement accessible five-second automatic banner slider for multiple active banners.
- [ ] Add API and Playwright coverage.

### Phase 4 — Orders
- [ ] Design additive fulfillment status model/migration and transition service.
- [ ] Ensure paid-order filtering uses verified server-owned payment state.
- [ ] Add permission-gated PII details without leaking them in list/search/logs.
- [ ] Add admin status update UI and customer order status display.
- [ ] Backfill existing paid orders safely after reviewing migration plan.
- [ ] Add tests for transitions, permissions, customer isolation, and payment/fulfillment separation.

### Phase 5 — Finance
- [ ] Confirm settled-payment semantics and timezone boundaries.
- [ ] Add server-side daily/weekly/monthly/yearly aggregation endpoint.
- [ ] Add best-selling product and period comparison endpoints.
- [ ] Add finance chart and comparison UI.
- [ ] Add date-boundary and payment-state tests.

### Phase 6 — About Page and Final Integration
- [ ] Locate the About page route and add the supplied developer links.
- [ ] Run backend checks, migrations check, focused tests, full tests where feasible.
- [ ] Run frontend lint, typecheck, production build.
- [ ] Run Playwright coverage for admin flows and customer-visible effects.
- [ ] Update this document with exact completed work, test outputs, known limitations, and deployment notes.

## 7. Definition of Done

The PR is ready for owner review only when:
- Every approved requirement is implemented or explicitly marked blocked by an owner decision, with no silent omissions.
- All admin writes are protected by backend authorization and validation.
- Product create/edit persists correct variant images, sizes, stock, and measurements.
- Image uploads are validated and converted to WebP with resource limits.
- Active/inactive category behavior is correct in admin and storefront.
- Multiple banners rotate every five seconds and respect accessibility preferences.
- Paid orders show correct purchase and delivery data to authorized admins.
- Order fulfillment status is reflected in the customer's own order view.
- Finance totals use verified/settled payments and server-side aggregation.
- About page attribution links work.
- Backend tests, frontend lint/typecheck/build, and relevant E2E tests pass.
- No production secrets, customer PII, or payment credentials are added to source/docs/logs.
- This document accurately records implementation, test results, migration plan, rollout/rollback, and handoff.

## 8. Agent Handoff Protocol

Any agent continuing this work must:
1. Read this file completely before editing.
2. Read `PROJECT_CONTROL.md` and the relevant backend contracts.
3. Check the branch, working tree, and latest `main`; never assume a previous agent's local changes were committed.
4. Inspect the actual implementation and tests for the assigned phase. Do not infer completion from a route existing or a health check passing.
5. Work only on this feature branch unless the owner explicitly changes the plan.
6. Do not reset, revert, or overwrite unrelated work. Do not delete existing production data.
7. Implement one coherent phase at a time; update this document in the same commit/PR with files changed, behavior, tests, migration impact, known gaps, and next exact task.
8. Run the narrowest relevant tests first, then the required broader checks.
9. Never apply a production migration or deploy without an explicit owner-approved rollout step and verified backup.
10. If context/usage limits are near, stop at a clean committed checkpoint and update the “Current Status” section below with exact next steps. Do not claim unfinished work is complete.

## 9. Current Status

- **Branch:** `feat/comprehensive-admin-panel`
- **PR:** Not yet opened at initial document creation.
- **Base:** latest `main` at branch creation.
- **Completed in this branch:** English roadmap/handoff contract. A preliminary follow-up audit confirmed an existing documented WebP image pipeline (`docs/ADMIN_CATALOG_IMAGES.md`) and read-only staff order APIs with PII gating (`backend/apps/orders/admin_api.py`). Existing product creation UI already has multi-color drafts, per-color images, per-size stock and measurement inputs, and total initial stock, but needs a complete audit against the approved UX and save atomicity requirements.
- **Implementation status:** functional changes have not started. The preliminary audit is not a substitute for a full code audit.
- **Tests:** not run for this documentation checkpoint.
- **Database migrations:** none created or applied in this checkpoint.
- **Production:** untouched.
- **Next exact task:** finish Phase 0 by tracing the product create/update API and image upload sequence, image processing implementation/tests, public category filtering, banner APIs and storefront rendering, admin order routes/permissions and customer order status UI, finance/payment state semantics, and the actual About page route. Then update the requirement-to-code matrix and begin implementation by reusing existing safe foundations.
