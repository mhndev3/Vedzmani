"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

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

function BannerLayer({ banner, locale, priority }: { banner: HomepageBanner; locale: string; priority: boolean }) {
  return (
    <div className="relative aspect-[2048/746]">
      {banner.mobile_image ? (
        <picture>
          <source media="(max-width: 639px)" srcSet={banner.mobile_image} />
          <Image src={banner.desktop_image} alt={banner.alt_text} fill priority={priority} sizes="(max-width: 768px) 100vw, 1440px" className="object-cover" unoptimized />
        </picture>
      ) : (
        <Image src={banner.desktop_image} alt={banner.alt_text} fill priority={priority} sizes="(max-width: 768px) 100vw, 1440px" className="object-cover" unoptimized />
      )}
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
    </div>
  );
}

export function HomepageHeroSlider({
  banners = [],
  locale = "fa",
  slideshow = false,
}: {
  banners?: HomepageBanner[];
  locale?: string;
  slideshow?: boolean;
}) {
  const slides = slideshow ? banners : banners.slice(0, 1);
  const [index, setIndex] = useState(0);
  const [previousIndex, setPreviousIndex] = useState<number | null>(null);
  const [fadeActive, setFadeActive] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const [manuallyPaused, setManuallyPaused] = useState(false);
  const transitionTimer = useRef<number | null>(null);
  const transitionFrame = useRef<number | null>(null);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  const transitionTo = useCallback((next: number) => {
    if (next === index || slides.length < 2) return;
    setPreviousIndex(index);
    setIndex(next);
    setFadeActive(false);
    if (transitionFrame.current !== null) window.cancelAnimationFrame(transitionFrame.current);
    transitionFrame.current = window.requestAnimationFrame(() => setFadeActive(true));
    if (transitionTimer.current !== null) window.clearTimeout(transitionTimer.current);
    transitionTimer.current = window.setTimeout(() => {
      setPreviousIndex(null);
      setFadeActive(false);
      transitionTimer.current = null;
    }, 1000);
  }, [index, slides.length]);

  useEffect(() => {
    if (!slideshow || slides.length < 2 || reducedMotion || hovered || focusWithin || manuallyPaused) return;
    const timer = window.setInterval(() => transitionTo((index + 1) % slides.length), 5000);
    return () => window.clearInterval(timer);
  }, [slideshow, slides.length, reducedMotion, hovered, focusWithin, manuallyPaused, index, transitionTo]);

  useEffect(() => () => {
    if (transitionTimer.current !== null) window.clearTimeout(transitionTimer.current);
    if (transitionFrame.current !== null) window.cancelAnimationFrame(transitionFrame.current);
  }, []);

  const safeIndex = Math.min(index, Math.max(0, slides.length - 1));

  if (slides.length === 0) {
    return (
      <section aria-label="بنر ویژه ودزمانی" className="mx-auto w-full max-w-[1440px] px-3 pt-4 sm:px-6 sm:pt-6">
        <div className="relative block aspect-[2048/746] overflow-hidden rounded-2xl bg-black">
          <Image src="/images/vedzmani-banner-vz.svg" alt="نشان ودزمانی" fill priority sizes="(max-width: 768px) 100vw, 1440px" className="object-cover dark:invert" />
        </div>
        <h1 className="sr-only">فروشگاه آنلاین ودزمانی</h1>
      </section>
    );
  }

  const banner = slides[safeIndex] ?? slides[0];
  const previousBanner = previousIndex === null ? null : slides[previousIndex];

  return (
    <section
      aria-label="بنرهای ویژه ودزمانی"
      aria-roledescription={slideshow ? "carousel" : undefined}
      className="mx-auto w-full max-w-[1440px] px-3 pt-4 sm:px-6 sm:pt-6"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocusWithin(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusWithin(false);
      }}
    >
      <div className="relative overflow-hidden rounded-2xl bg-muted">
        {previousBanner && (
          <div aria-hidden="true" inert className={`pointer-events-none absolute inset-0 z-10 transition-opacity duration-1000 ease-in-out motion-reduce:transition-none ${fadeActive ? "opacity-0" : "opacity-100"}`}>
            <BannerLayer banner={previousBanner} locale={locale} priority={false} />
          </div>
        )}
        <div className={`relative transition-opacity duration-1000 ease-in-out motion-reduce:transition-none ${previousBanner && !fadeActive ? "opacity-0" : "opacity-100"}`}>
          <BannerLayer banner={banner} locale={locale} priority={safeIndex === 0} />
        </div>
        {slideshow && slides.length > 1 && (
          <>
            <div className="absolute inset-x-0 top-3 z-20 flex items-center justify-between px-3 sm:top-4 sm:px-4">
              <button
                type="button"
                onClick={() => setManuallyPaused((value) => !value)}
                className="rounded-full bg-black/55 px-3 py-2 text-xs font-medium text-white backdrop-blur"
                aria-label={manuallyPaused ? "ادامه حرکت خودکار بنرها" : "توقف حرکت خودکار بنرها"}
              >
                {manuallyPaused ? "ادامه پخش" : "توقف"}
              </button>
              <span className="rounded-full bg-black/55 px-3 py-2 text-xs text-white backdrop-blur" aria-label={`بنر ${safeIndex + 1} از ${slides.length}`}>
                {(safeIndex + 1).toLocaleString("fa-IR")} / {slides.length.toLocaleString("fa-IR")}
              </span>
            </div>
            <div className="pointer-events-none absolute inset-y-0 inset-x-2 z-20 flex items-center justify-between">
              <button type="button" onClick={() => transitionTo((safeIndex - 1 + slides.length) % slides.length)} aria-label="بنر قبلی" className="pointer-events-auto grid size-10 place-items-center rounded-full bg-black/55 text-xl text-white backdrop-blur">‹</button>
              <button type="button" onClick={() => transitionTo((safeIndex + 1) % slides.length)} aria-label="بنر بعدی" className="pointer-events-auto grid size-10 place-items-center rounded-full bg-black/55 text-xl text-white backdrop-blur">›</button>
            </div>
            <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full bg-black/45 px-3 py-2 backdrop-blur" aria-label="انتخاب بنر">
              {slides.map((item, itemIndex) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => transitionTo(itemIndex)}
                  aria-label={`نمایش بنر ${itemIndex + 1}`}
                  aria-current={safeIndex === itemIndex ? "true" : undefined}
                  className={`size-2.5 rounded-full ${safeIndex === itemIndex ? "bg-white" : "bg-white/50"}`}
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
