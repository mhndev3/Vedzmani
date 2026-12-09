"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

type PageTheme = {
  background_color?: string;
  background_image?: string;
};
type ThemeSettings = {
  pages?: Record<string, PageTheme>;
};

function pageThemeForPath(pages: Record<string, PageTheme>, pathname: string): PageTheme | undefined {
  const route = pathname.replace(/^\\/[a-z]{2}(?=\\/|$)/, "") || "/";
  if (pages[route]) return pages[route];
  const wildcard = Object.keys(pages)
    .filter((key) => key.endsWith("/*") && route.startsWith(key.slice(0, -1)))
    .sort((a, b) => b.length - a.length)[0];
  return wildcard ? pages[wildcard] : undefined;
}

export function StorefrontPageTheme({ settings }: { settings: ThemeSettings }) {
  const pathname = usePathname();
  const [previewSettings, setPreviewSettings] = useState<ThemeSettings | null>(null);

  useEffect(() => {
    if (window.parent === window) return;
    const receivePreview = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== window.parent) return;
      if (event.data?.type === "vedzmani-theme-preview" && event.data.settings && typeof event.data.settings === "object") {
        setPreviewSettings(event.data.settings as ThemeSettings);
      } else if (event.data?.type === "vedzmani-theme-preview-clear") {
        setPreviewSettings(null);
      }
    };
    window.addEventListener("message", receivePreview);
    window.parent.postMessage({ type: "vedzmani-theme-preview-ready" }, window.location.origin);
    return () => window.removeEventListener("message", receivePreview);
  }, []);

  useEffect(() => {
    const active = previewSettings ?? settings;
    const page = pageThemeForPath(active.pages ?? {}, pathname);
    const body = document.body;
    body.style.backgroundColor = page?.background_color ?? "";
    body.style.backgroundImage = page?.background_image ? `url("${page.background_image}")` : "";
    body.style.backgroundSize = page?.background_image ? "cover" : "";
    body.style.backgroundPosition = page?.background_image ? "center" : "";
    body.style.backgroundAttachment = page?.background_image ? "fixed" : "";
    return () => {
      body.style.backgroundColor = "";
      body.style.backgroundImage = "";
      body.style.backgroundSize = "";
      body.style.backgroundPosition = "";
      body.style.backgroundAttachment = "";
    };
  }, [pathname, settings, previewSettings]);

  return null;
}
