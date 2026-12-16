"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries";
import { type CatalogImage, type ProductCardData } from "@/lib/catalog-types";
import { formatCurrency } from "@/lib/format";
import { ColorSwatch } from "./ColorSwatch";

/** Shows real prices only: a struck-through original appears solely when the backend sends a sale_price. */
export function Price({
  price,
  salePrice,
  locale,
  t,
  className = "",
}: {
  price: string;
  salePrice: string | null;
  locale: Locale;
  t: Dictionary;
  className?: string;
}) {
  const discountPercent = salePrice && Number(price) > 0
    ? Math.max(0, Math.round(((Number(price) - Number(salePrice)) / Number(price)) * 100))
    : 0;
  return (
    <p className={"flex flex-wrap items-baseline gap-x-2 " + className}>
      {salePrice ? (
        <>
          <span className="font-medium text-[var(--store-sale-price,var(--primary))]">
            <span className="sr-only">{t.catalog.salePrice}: </span>
            {formatCurrency(salePrice, locale)}
          </span>
          <del className="text-xs text-[var(--store-original-price,var(--muted-foreground))] decoration-[var(--store-discount)] decoration-1">
            <span className="sr-only">{t.catalog.originalPrice}: </span>
            {formatCurrency(price, locale)}
          </del>
          {discountPercent > 0 && (
            <span className="text-xs font-semibold text-[var(--store-discount)]">
              {discountPercent.toLocaleString(locale === "fa" ? "fa-IR" : "en-US")}٪
            </span>
          )}
        </>
      ) : (
        <span className="font-medium">{formatCurrency(price, locale)}</span>
      )}
    </p>
  );
}

/**
 * Product media is served directly by Nginx from the shared /media volume and
 * is already WebP with immutable cache headers. Keep it unoptimized until the
 * Next image optimizer has an explicit internal route to that Nginx media path.
 */
export function CatalogPicture({
  image,
  fallbackAlt,
  sizes,
  eager,
  noImage,
}: {
  image: CatalogImage | null;
  fallbackAlt: string;
  sizes: string;
  eager?: boolean;
  noImage: string;
}) {
  return (
    <div className="relative aspect-[3/4] overflow-hidden rounded-xl bg-muted">
      {image ? (
        <Image
          src={image.thumbnail_url || image.url}
          alt={image.alt_text || fallbackAlt}
          fill
          sizes={sizes}
          unoptimized
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : "auto"}
          className="object-cover transition-transform duration-200 motion-reduce:transition-none group-hover:scale-[1.02]"
        />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
          {noImage}
        </span>
      )}
    </div>
  );
}

export function ProductCard({
  product,
  locale,
  t,
  eager,
  variant = "grid",
  removeAction,
  "aria-hidden": ariaHidden,
  inert,
}: {
  product: ProductCardData;
  locale: Locale;
  t: Dictionary;
  eager?: boolean;
  variant?: "grid" | "carousel" | "carousel-wide";
  removeAction?: ReactNode;
  "aria-hidden"?: boolean;
  inert?: boolean;
}) {
  const variantClass = variant === "carousel"
    ? "min-w-0 shrink-0 basis-[70%] snap-start sm:basis-[40%] lg:basis-[calc(25%-12px)]"
    : variant === "carousel-wide"
      ? "min-w-0 shrink-0 basis-[70%] snap-start sm:basis-[40%] lg:basis-[calc(50%-8px)]"
      : "min-w-0";
  const [selectedSlug, setSelectedSlug] = useState(product.colors[0]?.slug ?? "");
  const [previousImage, setPreviousImage] = useState<CatalogImage | null>(null);
  const selectedColor = product.colors.find((color) => color.slug === selectedSlug) ?? product.colors[0] ?? null;
  const currentImage = selectedColor?.images?.[0] ?? (product.colors.every((color) => !color.images?.length) ? product.image : null);

  useEffect(() => {
    if (!previousImage) return;
    const timeout = window.setTimeout(() => setPreviousImage(null), 460);
    return () => window.clearTimeout(timeout);
  }, [previousImage, selectedSlug]);

  function chooseColor(slug: string) {
    if (slug === selectedSlug) return;
    setPreviousImage(currentImage);
    setSelectedSlug(slug);
  }

  const productHref = "/" + locale + "/products/" + encodeURIComponent(product.slug)
    + (selectedColor ? "?color=" + encodeURIComponent(selectedColor.slug) : "");

  return (
    <li className={variantClass + " relative"} aria-hidden={ariaHidden} inert={inert}>
      {removeAction && <div className="absolute end-4 top-4 z-30">{removeAction}</div>}
      <article className="group relative h-full rounded-2xl border border-border bg-card p-2.5 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-primary/30 hover:shadow-lg">
        <div className="block">
          <div className="relative aspect-[3/4] overflow-hidden rounded-xl bg-muted">
              {previousImage && (
                <Image
                  src={previousImage.thumbnail_url || previousImage.url}
                  alt=""
                  fill
                  sizes="(min-width:1024px) 20vw, (min-width:640px) 33vw, 50vw"
                  unoptimized
                  aria-hidden="true"
                  className="z-10 object-cover animate-[product-gallery-fade-out_420ms_ease-out_forwards] motion-reduce:animate-none"
                />
              )}
              {currentImage ? (
                <Image
                  key={selectedColor?.slug ?? "product-image"}
                  src={currentImage.thumbnail_url || currentImage.url}
                  alt={currentImage.alt_text || product.name}
                  fill
                  sizes="(min-width:1024px) 20vw, (min-width:640px) 33vw, 50vw"
                  unoptimized
                  loading={eager ? "eager" : "lazy"}
                  fetchPriority={eager ? "high" : "auto"}
                  className="object-cover animate-[product-gallery-fade-in_420ms_ease-out] motion-reduce:animate-none group-hover:scale-[1.02]"
                />
              ) : (
                <span className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
                  {t.catalog.noImage}
                </span>
              )}
          </div>
          <h3 className="mt-3 line-clamp-2 min-h-10 text-sm font-semibold">{product.name}</h3>
        </div>
        {product.colors.length > 0 && (
          <div className="relative z-20 mt-2 flex flex-wrap items-center gap-2" role="group" aria-label="انتخاب رنگ">
            {product.colors.map((color) => {
              const active = color.slug === selectedColor?.slug;
              return (
                <button
                  key={color.id}
                  type="button"
                  onClick={() => chooseColor(color.slug)}
                  aria-label={color.name}
                  aria-pressed={active}
                  title={color.name}
                  className={"rounded-full p-0.5 transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring "
                    + (active ? "ring-2 ring-primary ring-offset-2 ring-offset-card" : "hover:ring-1 hover:ring-border")}
                >
                  <ColorSwatch name={color.name} hexColor={color.hex_color} className="size-4 rounded-full" />
                </button>
              );
            })}
            <span className="text-xs text-muted-foreground">{selectedColor?.name}</span>
          </div>
        )}
        <Price
          price={product.price}
          salePrice={product.sale_price}
          locale={locale}
          t={t}
          className="mt-2 text-base"
        />
        <p className={"mt-1 text-xs " + ((selectedColor?.in_stock ?? product.in_stock) ? "text-muted-foreground" : "font-medium text-foreground")}>
          {(selectedColor?.in_stock ?? product.in_stock) ? t.catalog.inStock : t.catalog.outOfStock}
        </p>
        <Link href={productHref} prefetch={false} aria-label={product.name} className="absolute inset-0 z-10 rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <span className="sr-only">{product.name}</span>
        </Link>
      </article>
    </li>
  );
}
