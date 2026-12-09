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
  return {
    metadataBase: new URL(siteUrl),
    title: { default: t.meta.title, template: `%s | ${siteConfig.name}` },
    description: t.meta.description,
    applicationName: "Vedzmani",
    openGraph: {
      type: "website",
      siteName: "ودزمانی | Vedzmani",
      locale: localeMeta[locale].ogLocale,
    },
    robots: allowIndexing ? { index: true, follow: true } : { index: false, follow: false },
  };
}

// Apply the site-customizer default mode before first paint.
const themeScript = `(function(){var root=document.documentElement;if(!root.dataset.themeInitialized){root.classList.remove("dark");root.dataset.themeInitialized="true";}})()`;

type StorefrontThemeSettings = {
  mode: "light" | "dark";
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
    const response = await apiGet<{ settings: StorefrontThemeSettings }>("/api/catalog/storefront/theme/", { cache: "force-cache", next: { revalidate: 30 } });
    theme = response.settings;
  } catch {
    // Keep the compiled default theme if the configuration API is unavailable.
  }

  const themeStyle = {
    "--store-primary": theme.primary,
    "--store-primary-foreground": theme.primary_foreground,
    "--store-accent": theme.accent,
    "--store-accent-foreground": theme.accent_foreground,
    "--store-radius": theme.radius === "compact" ? "0.35rem" : theme.radius === "rounded" ? "1rem" : "0.5rem",
    "--store-font-family": theme.font === "classic" ? '"Noto Naskh Arabic", Tahoma, serif' : theme.font === "persian-modern" ? 'Tahoma, "Noto Sans Arabic", sans-serif' : '"Mikhak", Tahoma, "Noto Sans Arabic", sans-serif',
    "--store-motion-duration": theme.motion === "subtle" ? "180ms" : "280ms",
  } as CSSProperties;

  return (
    <html lang={locale} dir={localeMeta[locale].dir} data-motion={theme.motion} data-default-mode="light" style={themeStyle} suppressHydrationWarning>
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
