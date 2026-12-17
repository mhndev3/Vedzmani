import type { Metadata, Viewport } from "next";
import type { CSSProperties, ReactNode } from "react";
import { apiGet } from "@/lib/api";
import { isLocale, locales, localeMeta } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { siteConfig } from "@/lib/site-config";
import { Footer } from "@/components/storefront/Footer";
import { StorefrontPageTheme } from "@/components/storefront/StorefrontPageTheme";
import { Header } from "@/components/storefront/Header";
import { notFound } from "next/navigation";
import "../globals.css";

export const dynamicParams = false;

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

/** Indexing remains disabled in development/preview builds. */
const allowIndexing = process.env.SITE_ALLOW_INDEXING === "true";
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://vedzmani.ir";
const organizationId = `${siteUrl}/#organization`;
const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": organizationId,
      name: "ودزمانی",
      alternateName: "Vedzmani",
      url: siteUrl,
    },
    {
      "@type": "WebSite",
      "@id": `${siteUrl}/#website`,
      url: siteUrl,
      name: "ودزمانی",
      alternateName: "Vedzmani",
      publisher: { "@id": organizationId },
      inLanguage: "fa-IR",
    },
  ],
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDictionary(locale);
  const title = "Vedzmani | ودزمانی";
  const description =
    locale === "fa"
      ? "فروشگاه اینترنتی پوشاک مردانه | Vedzmani"
      : "Men's clothing online store | Vedzmani";
  return {
    metadataBase: new URL(siteUrl),
    title: { default: title, template: `%s | ${siteConfig.name}` },
    description,
    applicationName: "Vedzmani",
    openGraph: {
      type: "website",
      siteName: "Vedzmani | ودزمانی",
      title,
      description,
      url: siteUrl,
      images: [
        {
          url: "/opengraph-image",
          width: 1200,
          height: 630,
          alt: "Vedzmani | ودزمانی، فروشگاه اینترنتی پوشاک مردانه",
        },
      ],
      locale: localeMeta[locale].ogLocale,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ["/opengraph-image"],
    },
    robots: allowIndexing ? { index: true, follow: true } : { index: false, follow: false },
  };
}

// Apply the site-customizer default mode before first paint.
const themeScript = `(function(){var root=document.documentElement;try{var saved=localStorage.getItem("vedzmani-theme-mode");var mode=saved==="dark"||saved==="light"?saved:root.dataset.defaultMode;}catch(e){var mode=root.dataset.defaultMode;}root.classList.toggle("dark",mode==="dark");root.dataset.themeInitialized="true";})()`;

type StorefrontThemeSettings = {
  mode: "light" | "dark";
  palette: Record<"light" | "dark", Record<string, string>>;
  primary: string;
  primary_foreground: string;
  accent: string;
  accent_foreground: string;
  font: "system" | "persian-modern" | "classic";
  radius: "compact" | "medium" | "rounded";
  motion: "none" | "subtle" | "standard";
  pages: Record<string, { background_color?: string; background_image?: string }>;
};

const defaultTheme: StorefrontThemeSettings = {
  mode: "light",
  palette: {"light":{"background":"#ffffff","foreground":"#171717","muted":"#f5f5f5","card":"#ffffff","muted_foreground":"#525252","border":"#e5e5e5","primary":"#6a2931","primary_foreground":"#f3ece2","accent":"#e7d8c3","accent_foreground":"#531b24","sale_price":"#6a2931","original_price":"#737373","discount":"#b42318","success":"#16803c","warning":"#a16207","danger":"#b42318","header_background":"#ffffff","footer_background":"#171717","footer_foreground":"#f5f5f5"},"dark":{"background":"#101010","foreground":"#f5f5f5","muted":"#1d1d1d","card":"#181818","muted_foreground":"#b5b5b5","border":"#333333","primary":"#b86a73","primary_foreground":"#1a1011","accent":"#3a2d2e","accent_foreground":"#f3e7e8","sale_price":"#e6a0a6","original_price":"#a3a3a3","discount":"#ff8a80","success":"#72c58b","warning":"#f0c36d","danger":"#ff8a80","header_background":"#151515","footer_background":"#090909","footer_foreground":"#eeeeee"}},
  primary: "#6a2931",
  primary_foreground: "#f3ece2",
  accent: "#e7d8c3",
  accent_foreground: "#531b24",
  font: "system",
  radius: "medium",
  motion: "standard",
  pages: {},
};

export default async function RootLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale);
  let theme = defaultTheme;
  try {
    const response = await apiGet<{ settings: StorefrontThemeSettings }>("/api/catalog/storefront/theme/", { cache: "no-store" });
    theme = response.settings;
  } catch {
    // Keep the compiled default theme if the configuration API is unavailable.
  }

  const themeStyle = {
    ...Object.fromEntries((["light", "dark"] as const).flatMap(mode => Object.entries(theme.palette?.[mode] ?? {}).map(([key, value]) => ["--store-" + mode + "-" + key.replace(/_/g, "-"), value]))),
    "--store-primary": theme.primary,
    "--store-primary-foreground": theme.primary_foreground,
    "--store-accent": theme.accent,
    "--store-accent-foreground": theme.accent_foreground,
    "--store-radius": theme.radius === "compact" ? "0.35rem" : theme.radius === "rounded" ? "1rem" : "0.5rem",
    "--store-font-family": theme.font === "classic" ? '"Noto Naskh Arabic", Tahoma, serif' : theme.font === "persian-modern" ? 'Tahoma, "Noto Sans Arabic", sans-serif' : '"Mikhak", Tahoma, "Noto Sans Arabic", sans-serif',
    "--store-motion-duration": theme.motion === "subtle" ? "180ms" : "280ms",
  } as CSSProperties;

  return (
    <html lang={locale} dir={localeMeta[locale].dir} data-motion={theme.motion} data-default-mode={theme.mode} style={themeStyle} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }}
        />
      </head>
      <body className="flex min-h-dvh flex-col bg-background text-foreground antialiased">
        <a
          href="#main"
          className="sr-only rounded-lg bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50"
        >
          {t.a11y.skipToContent}
        </a>
        <Header locale={locale} t={t} />
        <StorefrontPageTheme settings={theme} />
        <main id="main" tabIndex={-1} className="flex-1 outline-none">
          {children}
        </main>
        <Footer locale={locale} t={t} />
      </body>
    </html>
  );
}
