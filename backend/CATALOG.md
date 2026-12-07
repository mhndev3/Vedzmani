# Catalog (product domain) — Agent 4, Session 1

App: `backend/apps/catalog`. PostgreSQL is the source of truth.

```
Category ─< Product >─< Collection        (Product.collections, M2M)
              ├─< ProductSizeMeasurement >─ Size       (per-product, per-size measurement rows)
              ├─< ProductSizeDescription >─ Size        (shared size-specific description)
              └─< ColorVariant ─┬─< VariantImage        (metadata only, WebP)
                                └─< VariantSize >─ Size (color-specific stock by size)
                                      └─ VariantSizeDescription (optional color + size override)
```

- `VariantSize` is the **exact purchasable unit** (product + color + size). Cart/order items FK to it.
  It has a unique `sku` and `stock_quantity` (>= 0); each color owns its own size rows and stock counts.
- `Product.price` / `sale_price` are owned by the product, so every color has the same product price.
- `ProductSizeDescription` stores an optional text description by product + size, shared across colors.
  `VariantSizeDescription` stores an optional override for one exact `VariantSize` (color + size). The API resolves
  descriptions in this order: color + size override, then product + size, then empty; the general `Product.description`
  remains separate and is still shown below the purchase controls.
- `ProductSizeMeasurement` stores flexible table rows by product + size (name, value, optional unit, position).
  They are shared across that product's colors, and a product may have different rows or no measurements at all
  for any size.
- **Inventory boundary:** (stock adjustments, their audit trail and the read-only admin now live in `apps/inventory`, see `INVENTORY.md`.) This session only persisted the column. Decrement, reservation, checkout validation and
  concurrency control belong to the inventory agent (use `select_for_update` / atomic updates on `VariantSize`).
  Redis must never hold stock.
- Money: `Decimal(14, 0)`; one stored unit is **one Iranian Toman** (never Rial). `sale_price`, if set, must be `0 < sale_price < price` (DB check).
- Products are created **unpublished** (`is_active=False`).

## Constraints
- unique: `Category.slug`, `Collection.slug`, `Product.slug`, `Size.code`, `VariantSize.sku`, `VariantImage.storage_key`
- unique: `(ColorVariant.product, slug)`, `(VariantSize.variant, size)`, `(VariantImage.variant, position)`
- partial unique: one `is_primary` image per variant
- checks: positive price, valid sale price, positive image dimensions, `content_type = image/webp`
- FKs: Category/Size are `PROTECT`; Product -> variants -> sizes/images are `CASCADE`
- index: `Product(category, is_active, -created_at)` for the future category listing

## Images
DB stores **relative WebP storage keys**, never public URLs or signed URLs. In production, originals live under
`MEDIA_ROOT` (default `/app/media`), backed by `PRODUCT_MEDIA_DIR` (default `/home/vzinfra/prod/media`).
The backend mounts the directory read/write; Nginx mounts it read-only and serves `/media/<storage_key>` with
immutable caching. The local development Compose stack uses a persistent `product_media` volume shared with Nginx
read-only. If `MEDIA_CDN_BASE_URL` is set, `public_image_url` returns the CDN URL instead.

Original files are never modified. When a `VariantImage` row is saved after its source file has been copied into
`MEDIA_ROOT`, an after-commit hook generates content-addressed WebP renditions: a 640px maximum-edge thumbnail
for product cards/category tiles and a 1600px maximum-edge display image for the product gallery. The source
fingerprint is part of each rendition key, so changed source bytes get a new cache URL; existing original URLs
and cached files remain valid. Small originals are reused without redundant copies. The API returns
`thumbnail_url` and `display_url` with a safe fallback to the original `url` until a rendition exists.

For media copied after the image metadata was created, run from the backend container:
`python manage.py optimize_catalog_images --dry-run`, inspect the count, then
`python manage.py optimize_catalog_images`. The command is repeatable, leaves originals untouched, reports missing
sources and exits unsuccessfully if any row cannot be processed. `--force` regenerates derivatives without
changing their content-addressed URLs for unchanged source files. A manual file-copy/import step is still required;
there is no browser upload endpoint in V1 yet.

## API
`GET /api/catalog/products/<slug>/` — public, read-only; active product/category/variants/images/sizes only;
per-size `stock_quantity` and its derived `in_stock` boolean are exposed for the storefront size selector. Each size includes its product-specific `measurements[]` rows and resolved `size_description`; the latter prefers an exact color + size override, then falls back to the product + size description. The same measurements and fallback description are shared across colors unless an exact override exists, while stock remains color-specific. Constant query count (tested).

### Listing: `GET /api/catalog/products/` (Agent 6, Session 1)
Public, read-only, no auth. Only `Product.is_active` products in an active category are returned. Unknown query
params are ignored; invalid values return `400` with the standard `{"error": {...}}` envelope.

| Param | Meaning |
|---|---|
| `search` | Case-insensitive substring search, DB-side. Whitespace-separated terms (max 5) are ANDed; each term may match product `name`, `slug`, `description`, category `name` or an active collection `name`. Blank = no filter. |
| `category` | Category slug(s), comma-separated (max 10). Unknown slug -> empty result. |
| `collection` | Active collection slug(s), comma-separated. |
| `color` | `ColorVariant.slug`(s), comma-separated. Only active variants count. |
| `size` | `Size.code`(s), comma-separated. Only active variant sizes count. |
| `min_price`, `max_price` | Whole-unit integers, inclusive, applied to the **current** price (`sale_price` if set, else `price`). `min_price > max_price` -> 400. |
| `in_stock` | `true` -> only products with at least one purchasable `VariantSize` (active size, active variant) with `stock_quantity > 0`. `false`/absent -> no filter. |
| `sort` | `newest` (default), `price_asc`, `price_desc`, `name_asc`, `name_desc`. Anything else -> 400. Blank = default. Price sorts use current price. Every order ends in `id`, so pagination is deterministic. |
| `page`, `page_size` | DRF page-number pagination. Default 24, max 60. Response: `count`, `next`, `previous`, `results`. Out-of-range page -> 404. |

`color`, `size` and `in_stock` are evaluated against **one** `VariantSize` row: `color=black&size=m&in_stock=true` means
"a black, size-M unit that is in stock", not "has black somewhere and M somewhere".

Result item (card data only): `id, name, slug, code, price, sale_price, category{name,slug}, in_stock, image, colors[]`.
`image` is one representative fallback image as `{url, thumbnail_url, alt_text, width, height}`. Each active
`colors[]` item contains `{id, name, slug, hex_color, images[], in_stock}`. Its `images[]` are that color's active
images ordered primary-first, then by position and id, with CDN-safe `url`, `thumbnail_url`, `display_url`, `alt_text`,
`position`, `is_primary`, `width` and `height`. Per-color stock is a boolean only. No sizes, SKUs, stock quantities,
storage keys or descriptions are exposed in product-card data.

Performance: filtering, search, price and ordering are SQL. Collections/variants/sizes are `Exists` sub-queries (no
join fan-out, so no duplicates and an exact `count`). In-stock flag and representative image are annotations
(correlated sub-queries, 1 image per product, not a prefetch of all images). A page costs 3 queries: count, products,
color swatches (regression-tested). Search is `icontains`; it is simple and index-free, fine at V1 catalog size. If
the catalog grows large, add `pg_trgm` GIN indexes (or Postgres full-text) without changing the API.

Intentionally unsupported: discounted-only (`on_sale`) filter and discount percentage sorting (discount rules are
still undecided; only the raw `sale_price` exists), relevance ranking, typo tolerance, facet counts, autocomplete,
filtering by arbitrary fields, `in_stock=false` meaning "out of stock only".

## Not implemented (for later agents)
write APIs for customer-facing catalog changes, a browser-based media upload/import UI, reviews, favorites,
orders, inventory logic, pricing/discount engine, caching. Image resizing/conversion for already-copied WebP
media is now handled by `image_processing.py` and `optimize_catalog_images`.

### Filter vocabulary: `GET /api/catalog/filters/` (Agent 6, Session 2)
Public, read-only. Returns `{categories[{id,name,slug}], collections[{name,slug}], colors[{name,slug,hex_color}], sizes[{code,label}]}`
containing **only values that exist on published products** (active product + active category/variant/size/collection).
Optional repeated `category=<slug>` parameters scope dependent facets (collections, colors and sizes) to the selected
category set; the top-level category list remains global so customers can change their selection. Fixed cost of 4
queries regardless of catalog size or selected category count. Added so the storefront never offers fake filter values. Colors are de-duplicated by slug.

### Storefront (frontend) notes
Routes: `/[locale]/products` (listing), `/[locale]/products/[slug]` (legacy detail) and `/[locale]/products/[slug]/[variant]` (one color variant per detail page).
Each product is rendered once per product id. Its card offers all active color swatches; selecting a swatch changes the card gallery to images owned by that color and updates the detail-page link. The image transition cross-fades, and reduced-motion preferences disable the animation. Product detail routes still resolve the selected variant and show only its gallery, stock and size options. Legacy product URLs remain supported.
Filters use a staged GET flow: choosing a category refreshes dependent facets through a draft URL parameter without changing the visible results. The customer chooses collections, colors, sizes and price constraints, sees the matching count on the apply button, and only then submits the applied filters. The listing remains server-rendered; `FilterDrawer`, `AddToCart` and the product-detail `ProductGallery` are client components.
The product gallery orders the primary image first and slides through the selected color's images. Selecting another color
keeps URL state and cross-fades to that color's gallery. The size selector shows exact stock quantities; zero-stock sizes
are red and disabled. After a size is selected, its resolved size description and measurement rows appear and update when the customer changes size; color + size descriptions override the product + size description, and no empty section/table is shown when no data was entered. All storefront prices are formatted in Toman. E2E fixtures: `e2e/seed_catalog.py` (throwaway DB only).


### Color-level storefront cards

`GET /api/catalog/variant-products/` remains available as a compatibility endpoint for consumers that explicitly need
one row per active `ColorVariant` (for example variant-specific diagnostics). The public storefront listing, homepage
shelves, category shelves, search suggestions and sitemap use `GET /api/catalog/products/`, which returns one row per
parent product and embeds the color-owned card galleries.
Each row carries the parent product identity, category and price plus the exact color's
`variant_id`, color label/slug, representative image and stock flag. Image selection is scoped
strictly to that variant; a card never borrows another color's image. Search also matches the color
name, and color/size/in-stock filters apply to the same variant. Pagination on the compatibility endpoint counts color rows. The storefront product endpoint counts parent products.

A selected product-card color links to `/[locale]/products/<product-slug>/<variant-slug>`.
The variant detail page resolves the existing parent product and the exact `ColorVariant`, showing
only its images and `VariantSize` rows. Size-specific stock, SKU, measurements, descriptions,
guest-cart snapshots and cart `VariantSize` references remain unchanged. No product rows, variant rows, inventory quantities or media files are duplicated.
Products with one active color still produce one card; inactive colors and unpublished products
remain hidden. The legacy `/products/` endpoint remains available for compatibility.
