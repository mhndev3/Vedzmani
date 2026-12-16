"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

type PageTheme = {
  background_color?: string;
  background_image?: string;
};
type ThemeSettings = {
  mode?: "light" | "dark";
  palette?: Record<"light" | "dark", Record<string, string>>;
  primary?: string;
  primary_foreground?: string;
  accent?: string;
  accent_foreground?: string;
  font?: "system" | "persian-modern" | "classic";
  radius?: "compact" | "medium" | "rounded";
  motion?: "none" | "subtle" | "standard";
  pages?: Record<string, PageTheme>;
};

function pageThemeForPath(pages: Record<string, PageTheme>, pathname: string): PageTheme | undefined {
  const route = pathname.replace(/^\/[a-z]{2}(?=\/|$)/, "") || "/";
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
        window.parent.postMessage({ type: "vedzmani-theme-preview-ready" }, window.location.origin);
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
    const root = document.documentElement;
    const body = document.body;
    const properties = [
      ...(["light", "dark"] as const).flatMap(mode => Object.keys(active.palette?.[mode] ?? {}).map(key => "--store-" + mode + "-" + key.replace(/_/g, "-"))),
      "--store-primary",
      "--store-primary-foreground",
      "--store-accent",
      "--store-accent-foreground",
      "--store-radius",
      "--store-font-family",
      "--store-motion-duration",
    ];
    const previousProperties = new Map(properties.map((property) => [property, root.style.getPropertyValue(property)]));
    const previousMotion = root.getAttribute("data-motion");
    const previousDark = root.classList.contains("dark");
    const previousBody = {
      backgroundColor: body.style.backgroundColor,
      backgroundImage: body.style.backgroundImage,
      backgroundSize: body.style.backgroundSize,
      backgroundPosition: body.style.backgroundPosition,
      backgroundAttachment: body.style.backgroundAttachment,
    };

    const tokens: Record<string, string | undefined> = {
      ...(["light", "dark"] as const).reduce((all, mode) => {
        for (const [key, value] of Object.entries(active.palette?.[mode] ?? {})) {
          all["--store-" + mode + "-" + key.replace(/_/g, "-")] = value;
        }
        return all;
      }, {} as Record<string, string>),
      "--store-primary": active.primary,
      "--store-primary-foreground": active.primary_foreground,
      "--store-accent": active.accent,
      "--store-accent-foreground": active.accent_foreground,
      "--store-radius": active.radius === "compact" ? "0.35rem" : active.radius === "rounded" ? "1rem" : active.radius === "medium" ? "0.5rem" : undefined,
      "--store-font-family": active.font === "classic"
        ? '"Noto Naskh Arabic", Tahoma, serif'
        : active.font === "persian-modern"
          ? 'Tahoma, "Noto Sans Arabic", sans-serif'
          : active.font === "system"
            ? '"Mikhak", Tahoma, "Noto Sans Arabic", sans-serif'
            : undefined,
      "--store-motion-duration": active.motion === "subtle" ? "180ms" : active.motion === "standard" ? "280ms" : undefined,
    };
    for (const [property, value] of Object.entries(tokens)) {
      if (value) root.style.setProperty(property, value);
    }
    if (active.motion) root.setAttribute("data-motion", active.motion);
    if (previewSettings) root.classList.toggle("dark", active.mode === "dark");

    const page = pageThemeForPath(active.pages ?? {}, pathname);
    body.style.backgroundColor = page?.background_color ?? "";
    body.style.backgroundImage = page?.background_image ? 'url("' + page.background_image + '")' : "";
    body.style.backgroundSize = page?.background_image ? "cover" : "";
    body.style.backgroundPosition = page?.background_image ? "center" : "";
    body.style.backgroundAttachment = page?.background_image ? "fixed" : "";

    return () => {
      for (const [property, value] of previousProperties) {
        if (value) root.style.setProperty(property, value);
        else root.style.removeProperty(property);
      }
      root.classList.toggle("dark", previousDark);
      if (previousMotion === null) root.removeAttribute("data-motion");
      else root.setAttribute("data-motion", previousMotion);
      body.style.backgroundColor = previousBody.backgroundColor;
      body.style.backgroundImage = previousBody.backgroundImage;
      body.style.backgroundSize = previousBody.backgroundSize;
      body.style.backgroundPosition = previousBody.backgroundPosition;
      body.style.backgroundAttachment = previousBody.backgroundAttachment;
    };
  }, [pathname, settings, previewSettings]);

  return null;
}
