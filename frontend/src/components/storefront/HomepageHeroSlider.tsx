"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";

export type HomepageBanner = {
  id: number;
  title: string;
  subtitle: string;
  alt_text: string;
  desktop_image: string;
  mobile_image: string | null;
  cta_label: string;
  cta_url: string;
};

export function HomepageHeroSlider({
  banners = [],
  locale = "fa",
  groupTitle,
}: {
  banners?: HomepageBanner[];
  locale?: string;
  groupTitle?: string;
}) {
  const [index, setIndex] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const [manuallyPaused, setManuallyPaused] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    setIndex((current) => Math.min(current, Math.max(0, banners.length - 1)));
  }, [banners.length]);

  useEffect(() => {
    if (banners.length < 2 || reducedMotion || hovered || focusWithin || manuallyPaused) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % banners.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [banners.length, reducedMotion, hovered, focusWithin, manuallyPaused]);

  if (banners.length === 0) {
    return (
      <section aria-label="بنر ویژه ودزمانی" className="mx-auto w-full max-w-[1440px] px-3 pt-4 sm:px-6 sm:pt-6">
        <div className="relative block aspect-[2048/746] overflow-hidden rounded-2xl bg-black">
          <Image src="/images/vedzmani-banner-vz.svg" alt="نشان ودزمانی" fill priority sizes="(max-width: 768px) 100vw, 1440px" className="object-cover" />
        </div>
        <h1 className="sr-only">فروشگاه آنلاین ودزمانی</h1>
      </section>
    );
  }

  const banner = banners[index] ?? banners[0];
  const move = (delta: number) => setIndex((current) => (current + delta + banners.length) % banners.length);

  return (
    <section
      aria-label={groupTitle ? `بنرهای ویژه ودزمانی، ${groupTitle}` : "بنرهای ویژه ودزمانی"}
      aria-roledescription="carousel"
      className="mx-auto w-full max-w-[1440px] px-3 pt-4 sm:px-6 sm:pt-6"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocusWithin(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusWithin(false);
      }}
    >
      {groupTitle && <h2 className="mb-2 px-1 text-sm font-semibold text-muted-foreground">{groupTitle}</h2>}
      <div className="relative overflow-hidden rounded-2xl bg-muted">
        <article key={banner.id} className="relative min-w-full overflow-hidden">
          <div className="relative aspect-[2048/746]">
            {banner.mobile_image ? (
              <picture>
                <source media="(max-width: 639px)" srcSet={banner.mobile_image} />
                <Image src={banner.desktop_image} alt={banner.alt_text} fill priority={index === 0} sizes="(max-width: 768px) 100vw, 1440px" className="object-cover" unoptimized />
              </picture>
            ) : (
              <Image src={banner.desktop_image} alt={banner.alt_text} fill priority={index === 0} sizes="(max-width: 768px) 100vw, 1440px" className="object-cover" unoptimized />
            )}
          </div>
          {(banner.title || banner.subtitle || (banner.cta_label && banner.cta_url)) && (
            <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-3 bg-gradient-to-t from-black/75 via-black/25 to-transparent p-4 pt-16 text-white sm:p-7 sm:pt-24">
              <div>
                {banner.title && <h2 className="text-lg font-bold sm:text-2xl">{banner.title}</h2>}
                {banner.subtitle && <p className="mt-1 max-w-2xl text-sm leading-6">{banner.subtitle}</p>}
              </div>
              {banner.cta_label && banner.cta_url && (
                <Link href={banner.cta_url.startsWith(`/${locale}/`) ? banner.cta_url : `/${locale}${banner.cta_url}`} className="rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-black">
                  {banner.cta_label}
                </Link>
              )}
            </div>
          )}
        </article>
        {banners.length > 1 && (
          <>
            <div className="absolute inset-x-0 top-3 flex items-center justify-between px-3 sm:top-4 sm:px-4">
              <button
                type="button"
                onClick={() => setManuallyPaused((value) => !value)}
                className="rounded-full bg-black/55 px-3 py-2 text-xs font-medium text-white backdrop-blur"
                aria-label={manuallyPaused ? "ادامه حرکت خودکار بنرها" : "توقف حرکت خودکار بنرها"}
              >
                {manuallyPaused ? "ادامه پخش" : "توقف"}
              </button>
              <span className="rounded-full bg-black/55 px-3 py-2 text-xs text-white backdrop-blur" aria-label={`بنر ${index + 1} از ${banners.length}`}>
                {String(index + 1).toLocaleString("fa-IR")} / {String(banners.length).toLocaleString("fa-IR")}
              </span>
            </div>
            <div className="absolute inset-y-0 inset-x-2 flex items-center justify-between pointer-events-none">
              <button type="button" onClick={() => move(-1)} aria-label="بنر قبلی" className="pointer-events-auto grid size-10 place-items-center rounded-full bg-black/55 text-xl text-white backdrop-blur">‹</button>
              <button type="button" onClick={() => move(1)} aria-label="بنر بعدی" className="pointer-events-auto grid size-10 place-items-center rounded-full bg-black/55 text-xl text-white backdrop-blur">›</button>
            </div>
            <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-black/45 px-3 py-2 backdrop-blur" aria-label="انتخاب بنر">
              {banners.map((item, itemIndex) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setIndex(itemIndex)}
                  aria-label={`نمایش بنر ${itemIndex + 1}`}
                  aria-current={index === itemIndex ? "true" : undefined}
                  className={`size-2.5 rounded-full ${index === itemIndex ? "bg-white" : "bg-white/50"}`}
                />
              ))}
            </div>
          </>
        )}
      </div>
      <h1 className="sr-only">فروشگاه آنلاین ودزمانی</h1>
    </section>
  );
}
