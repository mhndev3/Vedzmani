import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocale, type Locale } from "@/i18n/config";
import { getDictionary, type Dictionary } from "@/i18n/dictionaries";
import { emptyState, getProduct, getProducts, type ProductDetail } from "@/lib/catalog";
import { Price } from "@/components/storefront/catalog/ProductCard";
import { AddToCart } from "@/components/storefront/cart/AddToCart";
import { ProductGallery } from "@/components/storefront/product/ProductGallery";
import { ProductActions } from "@/components/storefront/product/ProductActions";
import { ProductCard } from "@/components/storefront/catalog/ProductCard";
import { ColorSwatch } from "@/components/storefront/catalog/ColorSwatch";
import { StorefrontProductEditor } from "@/components/storefront/product/StorefrontProductEditor";

type Props = {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function RelatedProductsSection({
  product,
  locale,
  t,
}: {
  product: ProductDetail;
  locale: Locale;
  t: Dictionary;
}) {
  const response = await getProducts(
    { ...emptyState, category: [product.category.slug] },
    { cache: "force-cache", next: { revalidate: 60 } },
  ).catch(() => null);
  const relatedProducts = (response?.results ?? [])
    .filter((item) => item.id !== product.id)
    .slice(0, 4);

  if (relatedProducts.length === 0) return null;

  return (
    <section aria-labelledby="related-products-title" className="mt-12">
      <h2 id="related-products-title" className="mb-4 text-xl font-semibold tracking-tight">محصولات مشابه</h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {relatedProducts.map((item, index) => (
          <ProductCard key={item.id} product={item} locale={locale} t={t} eager={index < 2} />
        ))}
      </ul>
    </section>
  );
}

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  try {
    const product = await getProduct(slug);
    return {
      title: product?.name ?? getDictionary(locale).product.notFoundTitle,
      alternates: { canonical: `/${locale}/products/${encodeURIComponent(slug)}` },
    };
  } catch {
    return {};
  }
}

export default async function ProductPage({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale);
  const colorParam = (await searchParams).color;

  let product: ProductDetail | null = null;
  let failed = false;
  try {
    product = await getProduct(slug);
  } catch {
    failed = true;
  }
  if (!failed && !product) notFound();

  const backLink = (
    <Link
      href={`/${locale}/products`}
      prefetch={false}
      className="inline-flex items-center rounded-lg text-sm text-muted-foreground hover:text-foreground"
    >
      <span aria-hidden="true" className="me-1 rtl:rotate-180">
        ←
      </span>
      {t.product.back}
    </Link>
  );

  if (failed || !product) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        {backLink}
        <div role="alert" className="mt-6 rounded-lg border border-border bg-muted p-8 text-center">
          <h1 className="font-medium">{t.catalog.errorTitle}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{t.catalog.errorText}</p>
          <Link
            href={`/${locale}/products/${slug}`}
            className="mt-4 inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            {t.catalog.retry}
          </Link>
        </div>
      </div>
    );
  }

  // Color is URL state (?color=slug); unknown or absent falls back to the first variant.
  const wanted = Array.isArray(colorParam) ? colorParam[0] : colorParam;
  const color = product.colors.find((c) => c.slug === wanted) ?? product.colors[0] ?? null;
  const images = color
    ? [...color.images].sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.position - b.position)
    : [];
  const inStock = !!color?.sizes.some((s) => s.in_stock);
  const visibleAttributes = (product.category.product_fields ?? [])
    .map((field) => ({
      ...field,
      value: String(product.attributes?.[field.key] ?? "").trim(),
    }))
    .filter((field) => field.value && field.value !== "//");
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <nav aria-label={t.product.breadcrumb} className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {backLink}
        <Link
          href={"/" + locale + "/categories/" + encodeURIComponent(product.category.slug)}
          prefetch={false}
          className="rounded-lg text-sm text-muted-foreground hover:text-foreground"
        >
          {product.category.name}
        </Link>
      </nav>

      <div className="mt-6 grid gap-8 md:grid-cols-2">
        <div className="relative">
          <ProductGallery
            images={images}
            productName={product.name}
            colorName={color?.name ?? ""}
            variantKey={color?.slug ?? "none"}
            labels={{
              gallery: t.product.gallery,
              previous: t.product.galleryPrevious,
              next: t.product.galleryNext,
              slide: t.product.gallerySlide,
              noImages: t.product.noImages,
            }}
          />
          <ProductActions
            productId={product.id}
            productSlug={product.slug}
            productName={product.name}
            locale={locale}
            placement="image"
          />
        </div>

        <section className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{product.name}</h1>
          <StorefrontProductEditor productId={product.id} locale={locale} name={product.name} description={product.description} price={product.price} salePrice={product.sale_price} />
          {(color?.product_code ?? product.code) && <p className="mt-1 text-sm text-muted-foreground">کد محصول: {color?.product_code ?? product.code}</p>}
          <Price
            price={product.price}
            salePrice={product.sale_price}
            locale={locale}
            t={t}
            className="mt-3 text-xl"
          />
          {color && (
            <p className={`mt-2 text-sm ${inStock ? "text-muted-foreground" : "font-medium"}`}>
              {inStock ? t.catalog.inStock : t.catalog.outOfStock}
            </p>
          )}

          {product.colors.length > 0 && color && (
            <div className="mt-6">
              <h2 className="text-sm font-semibold">
                {t.product.colors}: <span className="font-normal">{color.name}</span>
              </h2>
              <ul className="mt-2 flex flex-wrap gap-2">
                {product.colors.map((c) => {
                  const current = c.slug === color.slug;
                  return (
                    <li key={c.slug}>
                      <Link
                        href={`/${locale}/products/${encodeURIComponent(product.slug)}?color=${encodeURIComponent(c.slug)}`}
                        prefetch={false}
                        scroll={false}
                        aria-label={`انتخاب رنگ ${c.name}`}
                        title={c.name}
                        aria-current={current ? "true" : undefined}
                        className={`inline-flex size-8 items-center justify-center rounded-lg border p-1 transition-transform duration-150 active:scale-95 ${
                          current ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:bg-muted"
                        }`}
                      >
                        <ColorSwatch name={c.name} hexColor={c.hex_color} className="size-3.5 transition-transform duration-150 hover:scale-110" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}


          {color &&
            (color.sizes.length > 0 ? (
              <AddToCart
                key={color.slug}
                locale={locale}
                sizes={color.sizes.map((s) => ({
                  id: s.id,
                  sku: s.sku,
                  label: s.label,
                  in_stock: s.in_stock,
                  stock_quantity: s.stock_quantity,
                  measurements: s.measurements,
                  description: s.size_description,
                }))}
                guestContext={{
                  product: { id: product.id, name: product.name, slug: product.slug },
                  color: { name: color.name, slug: color.slug, hex_color: color.hex_color },
                  unit_price: product.sale_price ?? product.price,
                  image: images[0] ? {
                    url: images[0].url,
                    thumbnail_url: images[0].thumbnail_url ?? images[0].url,
                    alt_text: images[0].alt_text || product.name,
                    width: images[0].width,
                    height: images[0].height,
                  } : null,
                }}
                labels={{
                  sizes: t.product.sizes,
                  sizeOutOfStock: t.product.sizeOutOfStock,
                  outOfStock: t.catalog.outOfStock,
                  outOfStockMessage: t.product.outOfStockMessage,
                  addToCart: t.product.addToCart,
                  adding: t.product.adding,
                  added: t.product.added,
                  viewCart: t.product.viewCart,
                  sizeRequired: t.product.sizeRequired,
                  sizeMeasurements: t.product.sizeMeasurements,
                  description: t.product.description,
                }}
                errors={t.cart.errors}
              />
            ) : (
              <div className="mt-6">
                <h2 className="text-sm font-semibold">{t.product.sizes}</h2>
                <p className="mt-2 text-sm text-muted-foreground">{t.product.noSizes}</p>
              </div>
            ))}

          {visibleAttributes.length > 0 && (
            <section className="mt-8 border-t border-border pt-6">
              <h2 className="text-sm font-semibold">مشخصات محصول</h2>
              <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                {visibleAttributes.map((field) => (
                  <div key={field.key} className="rounded-lg bg-muted/40 px-3 py-2">
                    <dt className="text-xs text-muted-foreground">{field.label}</dt>
                    <dd className="mt-1 text-sm font-medium">{field.value}{field.unit ? ` ${field.unit}` : ""}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {product.description.trim() && (
            <div className="mt-8 border-t border-border pt-6">
              <h2 className="text-sm font-semibold">{t.product.description}</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-7 text-muted-foreground">
                {product.description}
              </p>
            </div>
          )}
        </section>
      </div>

      <Suspense fallback={null}>
        <RelatedProductsSection product={product} locale={locale} t={t} />
      </Suspense>
    </div>
  );
}
