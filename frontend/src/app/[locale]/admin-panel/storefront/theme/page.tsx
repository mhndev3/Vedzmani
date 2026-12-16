"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { apiRequest, BrowserApiError } from "@/lib/browser-api";

type PageThemeSettings = { background_color?: string; background_image?: string };
type ThemeSettings = {
  palette: Record<"light" | "dark", Record<string, string>>;
  pages: Record<string, PageThemeSettings>;
  mode: "light" | "dark";
  primary: string;
  primary_foreground: string;
  accent: string;
  accent_foreground: string;
  font: "system" | "persian-modern" | "classic";
  radius: "compact" | "medium" | "rounded";
  motion: "none" | "subtle" | "standard";
};
type ThemeRevision = { id: number; action: "baseline" | "draft_saved" | "published" | "rollback"; snapshot: { draft_settings: ThemeSettings; published_settings: ThemeSettings }; created_by_label: string; created_at: string };
type MediaItem = { id: string; source_label: string; title: string; alt_text: string; url: string; thumbnail_url: string };
type MediaPage = { count: number; next: string | null; results: MediaItem[] };
type ThemeResponse = {
  draft_settings: ThemeSettings;
  published_settings: ThemeSettings;
  published_at: string | null;
};
const defaults: ThemeSettings = {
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
const presets: { name: string; settings: Pick<ThemeSettings, "primary" | "primary_foreground" | "accent" | "accent_foreground"> }[] = [
  { name: "زرشکی", settings: { primary: "#6a2931", primary_foreground: "#f3ece2", accent: "#e7d8c3", accent_foreground: "#531b24" } },
  { name: "اقیانوسی", settings: { primary: "#0f5e83", primary_foreground: "#e1f2fa", accent: "#0a3c55", accent_foreground: "#e1f2fa" } },
];
const field = "mt-1 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm";
const pageOptions = [
  { path: "/", label: "صفحه اصلی" },
  { path: "/products", label: "فهرست محصولات" },
  { path: "/products/*", label: "جزئیات محصولات" },
  { path: "/categories/*", label: "جزئیات دسته‌بندی‌ها" },
  { path: "/cart", label: "سبد خرید" },
  { path: "/checkout", label: "تسویه حساب" },
  { path: "/checkout/payment-result", label: "نتیجه پرداخت" },
  { path: "/profile", label: "پروفایل کاربر" },
  { path: "/sign-in", label: "ورود و ثبت‌نام" },
  { path: "/*", label: "صفحه‌های محتوایی با مسیر دلخواه" },
];
const button = "rounded-xl border border-border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50";

function errorMessage(error: unknown) {
  if (error instanceof BrowserApiError && (error.status === 401 || error.status === 403)) return "دسترسی لازم برای مدیریت قالب را ندارید.";
  if (error instanceof BrowserApiError && error.status === 0) return "ارتباط با سرور برقرار نشد.";
  return "عملیات انجام نشد. اطلاعات را بررسی و دوباره تلاش کنید.";
}

export default function StorefrontThemePage() {
  const params = useParams<{ locale: string }>();
  const locale = params.locale || "fa";
  const [draft, setDraft] = useState<ThemeSettings>(defaults);
  const [paletteMode, setPaletteMode] = useState<"light" | "dark">("light");
  const [selectedPage, setSelectedPage] = useState("/");
  const [customPagePath, setCustomPagePath] = useState("");
  const [mediaOpen, setMediaOpen] = useState(false);
  const [mediaQuery, setMediaQuery] = useState("");
  const [mediaItems, setMediaItems] = useState<MediaItem[]>([]);
  const [mediaLoading, setMediaLoading] = useState(false);
  const previewFrame = useRef<HTMLIFrameElement>(null);
  const previewViewport = useRef<HTMLDivElement>(null);
  const [previewScale, setPreviewScale] = useState(1);
  const [previewReady, setPreviewReady] = useState(false);
  const [published, setPublished] = useState<ThemeSettings>(defaults);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [previewExpanded, setPreviewExpanded] = useState(true);
  const [previewMode, setPreviewMode] = useState<"windows" | "mobile">("mobile");
  const [revisions, setRevisions] = useState<ThemeRevision[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<ThemeResponse>("GET", "/api/admin/storefront/theme/");
      setDraft({ ...data.draft_settings, palette: { light: { ...defaults.palette.light, ...data.draft_settings.palette?.light }, dark: { ...defaults.palette.dark, ...data.draft_settings.palette?.dark } }, pages: data.draft_settings.pages ?? {} });
      setPublished({ ...data.published_settings, palette: { light: { ...defaults.palette.light, ...data.published_settings.palette?.light }, dark: { ...defaults.palette.dark, ...data.published_settings.palette?.dark } }, pages: data.published_settings.pages ?? {} });
      setError("");
    } catch (e) { setError(errorMessage(e)); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    let active = true;
    void apiRequest<ThemeResponse>("GET", "/api/admin/storefront/theme/").then(data => {
      if (!active) return;
      setDraft({ ...data.draft_settings, palette: { light: { ...defaults.palette.light, ...data.draft_settings.palette?.light }, dark: { ...defaults.palette.dark, ...data.draft_settings.palette?.dark } }, pages: data.draft_settings.pages ?? {} });
      setPublished({ ...data.published_settings, palette: { light: { ...defaults.palette.light, ...data.published_settings.palette?.light }, dark: { ...defaults.palette.dark, ...data.published_settings.palette?.dark } }, pages: data.published_settings.pages ?? {} });
    }).catch(e => { if (active) setError(errorMessage(e)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function loadMedia() {
    setMediaLoading(true);
    setError("");
    try {
      const query = new URLSearchParams({ page: "1", source: "all" });
      if (mediaQuery.trim()) query.set("q", mediaQuery.trim());
      const result = await apiRequest<MediaPage>("GET", `/api/admin/media/?${query.toString()}`);
      setMediaItems(result.results);
      setMediaOpen(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setMediaLoading(false);
    }
  }

  function chooseBackgroundImage(item: MediaItem) {
    updatePage("background_image", item.url);
    setMediaOpen(false);
    setNotice(`تصویر «${item.title}» برای این صفحه انتخاب شد؛ برای اعمال عمومی، قالب را منتشر کنید.`);
  }

  function update<K extends keyof ThemeSettings>(key: K, value: ThemeSettings[K]) {
    setDraft(current => ({ ...current, [key]: value }));
  }

  function updatePalette(key: string, value: string) {
    setDraft(current => ({ ...current, palette: { ...current.palette, [paletteMode]: { ...current.palette[paletteMode], [key]: value } } }));
  }

  function updatePage(key: keyof PageThemeSettings, value: string) {
    setDraft(current => {
      const currentPage = { ...(current.pages[selectedPage] ?? {}) };
      if (value) currentPage[key] = value;
      else delete currentPage[key];
      return { ...current, pages: { ...current.pages, [selectedPage]: currentPage } };
    });
  }

  function addCustomPage() {
    const path = customPagePath.trim();
    if (!path.startsWith("/") || path.startsWith("//") || path.includes("..") || path.length > 180) {
      setError("مسیر صفحه باید با / شروع شود و معتبر باشد.");
      return;
    }
    setPreviewReady(false);
    setSelectedPage(path);
    setCustomPagePath("");
    setError("");
  }

  const sendPreview = useCallback(() => {
    previewFrame.current?.contentWindow?.postMessage(
      { type: "vedzmani-theme-preview", settings: { ...draft, mode: paletteMode } },
      window.location.origin,
    );
  }, [draft, paletteMode]);
  const sendPreviewRef = useRef(sendPreview);
  const previewRetryRef = useRef<number | null>(null);

  useEffect(() => {
    sendPreviewRef.current = sendPreview;
  }, [sendPreview]);

  useEffect(() => {
    sendPreviewRef.current();
  }, [draft, paletteMode]);

  useEffect(() => {
    if (previewMode !== "windows" || !previewExpanded) {
      return;
    }

    const viewport = previewViewport.current;
    if (!viewport) return;

    const updateScale = () => {
      const availableWidth = Math.max(1, viewport.clientWidth - 16);
      setPreviewScale(Math.min(1, availableWidth / 1280));
    };

    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [previewMode, previewExpanded]);

  useEffect(() => {
    sendPreviewRef.current();
    previewRetryRef.current = window.setInterval(() => {
      sendPreviewRef.current();
    }, 250);
    return () => {
      if (previewRetryRef.current !== null) {
        window.clearInterval(previewRetryRef.current);
        previewRetryRef.current = null;
      }
    };
  }, [selectedPage, previewMode]);

  useEffect(() => {
    const receiveReady = (event: MessageEvent) => {
      if (
        event.origin !== window.location.origin
        || event.source !== previewFrame.current?.contentWindow
        || event.data?.type !== "vedzmani-theme-preview-ready"
      ) return;
      // The iframe announces readiness only after its message listener is installed.
      // Send the latest settings now; earlier interval messages may have arrived before hydration.
      sendPreviewRef.current();
      setPreviewReady(true);
      if (previewRetryRef.current !== null) {
        window.clearInterval(previewRetryRef.current);
        previewRetryRef.current = null;
      }
    };
    window.addEventListener("message", receiveReady);
    return () => window.removeEventListener("message", receiveReady);
  }, []);

  async function saveDraft() {
    setSaving(true); setError(""); setNotice("");
    try {
      await apiRequest("PATCH", "/api/admin/storefront/theme/", { settings: draft });
      setNotice("پیش‌نویس قالب ذخیره شد؛ هنوز روی فروشگاه اعمال نشده است.");
      await refresh();
    } catch (e) { setError(errorMessage(e)); }
    finally { setSaving(false); }
  }

  async function publish() {
    setSaving(true); setError(""); setNotice("");
    try {
      await apiRequest("PATCH", "/api/admin/storefront/theme/", { settings: draft });
      await apiRequest("POST", "/api/admin/storefront/theme/", { action: "publish" });
      setPublished(draft);
      setNotice("قالب جدید منتشر شد و در ویترین فروشگاه اعمال می‌شود.");
    } catch (e) { setError(errorMessage(e)); }
    finally { setSaving(false); }
  }

  async function toggleHistory() {
    if (historyOpen) { setHistoryOpen(false); return; }
    setHistoryOpen(true); setHistoryLoading(true); setError("");
    try {
      const rows = await apiRequest<ThemeRevision[]>("GET", "/api/admin/storefront/theme/revisions/");
      setRevisions(rows);
    } catch (e) { setError(errorMessage(e)); }
    finally { setHistoryLoading(false); }
  }

  async function rollback(revision: ThemeRevision) {
    if (!window.confirm("تنظیمات پیش‌نویس با این نسخه جایگزین شود؟ قالب منتشرشده فعلی بدون تغییر می‌ماند.")) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const result = await apiRequest<{ draft_settings: ThemeSettings; published_settings: ThemeSettings }>(
        "POST", "/api/admin/storefront/theme/revisions/", { revision_id: revision.id },
      );
      setDraft({ ...result.draft_settings, palette: { light: { ...defaults.palette.light, ...result.draft_settings.palette?.light }, dark: { ...defaults.palette.dark, ...result.draft_settings.palette?.dark } }, pages: result.draft_settings.pages ?? {} });
      setPublished({ ...result.published_settings, palette: { light: { ...defaults.palette.light, ...result.published_settings.palette?.light }, dark: { ...defaults.palette.dark, ...result.published_settings.palette?.dark } }, pages: result.published_settings.pages ?? {} });
      setNotice("نسخه به پیش‌نویس بازگردانی شد. برای اعمال روی فروشگاه باید جداگانه منتشرش کنید.");
      const rows = await apiRequest<ThemeRevision[]>("GET", "/api/admin/storefront/theme/revisions/");
      setRevisions(rows);
    } catch (e) { setError(errorMessage(e)); }
    finally { setSaving(false); }
  }

  return <main dir="rtl" className="mx-auto w-full max-w-6xl px-4 py-8 sm:py-10 admin-workspace">
    <div className="mb-7">
      <Link href={`/${locale}/admin-panel`} className="text-sm text-muted-foreground hover:text-foreground">← بازگشت به پنل مدیریت</Link>
      <h1 className="mt-3 text-2xl font-bold sm:text-3xl">شخصی‌سازی ظاهر فروشگاه</h1>
      <p className="mt-2 text-sm leading-7 text-muted-foreground">قالب را تغییر دهید، پیش‌نمایش بگیرید و پس از تأیید منتشر کنید. تغییرات پیش‌نویس روی فروشگاه عمومی اعمال نمی‌شوند.</p>
    </div>
    {notice && <p role="status" className="mb-4 rounded-xl border border-border bg-muted p-3 text-sm">{notice}</p>}
    {error && <p role="alert" className="mb-4 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm">{error}</p>}
    {loading ? <p className="py-16 text-center text-sm text-muted-foreground">در حال دریافت تنظیمات قالب…</p> : <div className="grid gap-6 lg:grid-cols-2">
      <section className="order-2 space-y-5 rounded-2xl border border-border bg-card p-5 lg:order-1">
        <details open className="rounded-xl border border-border p-4"><summary className="cursor-pointer font-semibold">سیستم رنگ و طراحی روشن / تاریک</summary><div className="mt-3 space-y-4"><div className="flex flex-wrap gap-2"><button type="button" aria-pressed={paletteMode === "light"} className={`${button} ${paletteMode === "light" ? "border-primary bg-primary text-primary-foreground" : ""}`} onClick={() => setPaletteMode("light")}>طراحی حالت روشن</button><button type="button" aria-pressed={paletteMode === "dark"} className={`${button} ${paletteMode === "dark" ? "border-primary bg-primary text-primary-foreground" : ""}`} onClick={() => setPaletteMode("dark")}>طراحی حالت شب</button></div><p className="text-xs text-muted-foreground">پالت روشن و تاریک را مستقل ویرایش کنید. انتخاب این بخش فقط حالت پیش‌نمایش را عوض می‌کند و پیش‌فرض نمایش فروشگاه را تغییر نمی‌دهد.</p>
          <div className="mt-3 flex flex-wrap gap-2">{presets.map(preset => <button key={preset.name} type="button" className={button} onClick={() => setDraft(current => ({ ...current, ...preset.settings, palette: { ...current.palette, [paletteMode]: { ...current.palette[paletteMode], ...preset.settings } } }))}>{preset.name}</button>)}</div>
        <div className="grid gap-4 sm:grid-cols-2">{[["background","پس‌زمینه اصلی"],["foreground","متن اصلی"],["muted","پس‌زمینه خنثی"],["card","پس‌زمینه کارت"],["muted_foreground","متن فرعی"],["border","حاشیه و جداکننده"],["primary","رنگ اصلی برند و دکمه"],["primary_foreground","متن روی دکمه اصلی"],["accent","رنگ مکمل"],["accent_foreground","متن روی رنگ مکمل"],["sale_price","قیمت فروش"],["original_price","قیمت قبلی"],["discount","تخفیف و درصد تخفیف"],["success","وضعیت موفق و موجود"],["warning","هشدار موجودی"],["danger","خطا و وضعیت ناموفق"],["header_background","پس‌زمینه هدر"],["footer_background","پس‌زمینه فوتر"],["footer_foreground","متن فوتر"]].map(([key, label]) => <label key={key} className="block text-sm">{label}<div className="mt-1 flex items-center gap-2"><input aria-label={label} type="color" value={draft.palette[paletteMode][key] ?? "#ffffff"} onChange={e => updatePalette(key, e.target.value)} className="h-11 w-14 shrink-0 cursor-pointer rounded-lg border border-border bg-background p-1" /><input dir="ltr" value={draft.palette[paletteMode][key] ?? "#ffffff"} onChange={e => updatePalette(key, e.target.value)} className={field} maxLength={7} /></div></label>)}</div>
        </div>
        </details>
        <details className="rounded-xl border border-border p-4">
          <summary className="cursor-pointer font-semibold">پس‌زمینه اختصاصی صفحه‌ها</summary>
          <div className="mt-3 space-y-3">
          <p className="text-xs leading-6 text-muted-foreground">برای هر مسیر رنگ پس‌زمینه و تصویر جداگانه تعیین کنید. مسیرهای دارای * برای همه صفحه‌های همان نوع اعمال می‌شوند.</p>
          <label className="block text-sm">انتخاب صفحه
            <select value={selectedPage} onChange={e => { setPreviewReady(false); setSelectedPage(e.target.value); }} className={field}>
              {pageOptions.map(page => <option key={page.path} value={page.path}>{page.label} ({page.path})</option>)}
              {Object.keys(draft.pages).filter(path => !pageOptions.some(page => page.path === path)).map(path => <option key={path} value={path}>{path}</option>)}
            </select>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">رنگ پس‌زمینه این صفحه
              <div className="mt-1 flex items-center gap-2"><input aria-label="رنگ پس‌زمینه صفحه" type="color" value={draft.pages[selectedPage]?.background_color ?? "#ffffff"} onChange={e => updatePage("background_color", e.target.value)} className="h-11 w-14 cursor-pointer rounded-lg border border-border bg-background p-1" /><button type="button" className={button} onClick={() => updatePage("background_color", "")}>حذف رنگ اختصاصی</button></div>
            </label>
            <label className="block text-sm">نشانی تصویر پس‌زمینه
              <input dir="ltr" value={draft.pages[selectedPage]?.background_image ?? ""} onChange={e => updatePage("background_image", e.target.value)} placeholder="https://... یا /media/..." className={field} />
            </label>
            <button type="button" disabled={mediaLoading} onClick={() => void loadMedia()} className={button}>
              {mediaLoading ? "در حال دریافت رسانه‌ها…" : "انتخاب از کتابخانه رسانه"}
            </button>
          </div>
          {mediaOpen && <div className="rounded-xl border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-semibold">انتخاب تصویر از کتابخانه رسانه</h4>
              <button type="button" className={button} onClick={() => setMediaOpen(false)}>بستن</button>
            </div>
            <div className="mt-3 flex gap-2">
              <input value={mediaQuery} onChange={e => setMediaQuery(e.target.value)} placeholder="جستجوی نام محصول یا بنر…" className={field} />
              <button type="button" disabled={mediaLoading} onClick={() => void loadMedia()} className={button}>جستجو</button>
            </div>
            {mediaLoading ? <p className="py-5 text-center text-xs text-muted-foreground">در حال دریافت تصاویر…</p> : mediaItems.length === 0 ? <p className="py-5 text-center text-xs text-muted-foreground">تصویری با این جستجو پیدا نشد.</p> : <div className="mt-3 grid max-h-80 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
              {mediaItems.map(item => <button key={item.id} type="button" onClick={() => chooseBackgroundImage(item)} className="overflow-hidden rounded-lg border border-border text-right hover:border-primary">
                <span className="relative block aspect-[4/5] bg-muted">
                  <Image src={item.thumbnail_url || item.url} alt={item.alt_text || item.title} fill sizes="(max-width:640px) 40vw, 180px" unoptimized className="object-cover" />
                </span>
                <span className="block truncate px-2 pt-2 text-xs font-medium">{item.title}</span>
                <span className="block px-2 pb-2 text-[10px] text-muted-foreground">{item.source_label}</span>
              </button>)}
            </div>}
            <p className="mt-2 text-[11px] leading-5 text-muted-foreground">برای بارگذاری تصویر تازه، ابتدا آن را در بخش محصول یا بنر ثبت کنید؛ سپس از این کتابخانه انتخابش کنید.</p>
          </div>}
          <label className="block text-sm">افزودن مسیر دلخواه
            <div className="mt-1 flex gap-2"><input dir="ltr" value={customPagePath} onChange={e => setCustomPagePath(e.target.value)} placeholder="/about-us" className={field} /><button type="button" className={button} onClick={addCustomPage}>افزودن مسیر</button></div>
          </label>
          <p className="text-xs text-muted-foreground">برای تصویر می‌توانید نشانی عمومی فایل از کتابخانه رسانه یا یک نشانی HTTPS معتبر وارد کنید.</p>
          </div>
        </details>
        <details className="rounded-xl border border-border p-4">
          <summary className="cursor-pointer font-semibold">فونت و جزئیات ظاهری</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="block text-sm">فونت فروشگاه<select value={draft.font} onChange={e => update("font", e.target.value as ThemeSettings["font"])} className={field}><option value="system">سیستمی</option><option value="persian-modern">فارسی مدرن</option><option value="classic">کلاسیک</option></select></label>
        <label className="block text-sm">گردی گوشه‌ها<select value={draft.radius} onChange={e => update("radius", e.target.value as ThemeSettings["radius"])} className={field}><option value="compact">کم</option><option value="medium">متوسط</option><option value="rounded">زیاد</option></select></label>
        <label className="block text-sm">حرکت و انیمیشن<select value={draft.motion} onChange={e => update("motion", e.target.value as ThemeSettings["motion"])} className={field}><option value="none">بدون انیمیشن</option><option value="subtle">ملایم</option><option value="standard">استاندارد</option></select></label>
          </div>
        </details>
        <div className="flex flex-wrap gap-2 pt-2"><button type="button" disabled={saving} onClick={() => void saveDraft()} className="rounded-xl border border-border px-4 py-2.5 text-sm font-semibold disabled:opacity-50">{saving ? "در حال ذخیره…" : "ذخیره پیش‌نویس"}</button><button type="button" disabled={saving} onClick={() => void publish()} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">انتشار قالب</button></div>
      </section>
      <section className="order-1 space-y-4 lg:order-2">
        <div className="rounded-2xl border border-border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="font-bold">پیش‌نمایش زنده</h2><p className="mt-1 text-xs text-muted-foreground">صفحه واقعی فروشگاه با تنظیمات پیش‌نویس نمایش داده می‌شود.</p></div>
            <div className="flex flex-wrap gap-2">
              <button type="button" aria-pressed={previewMode === "windows"} className={`${button} ${previewMode === "windows" ? "border-primary bg-primary text-primary-foreground" : ""}`} onClick={() => { setPreviewReady(false); setPreviewMode("windows"); }}>حالت ویندوز</button>
              <button type="button" aria-pressed={previewMode === "mobile"} className={`${button} ${previewMode === "mobile" ? "border-primary bg-primary text-primary-foreground" : ""}`} onClick={() => { setPreviewReady(false); setPreviewMode("mobile"); }}>حالت موبایل</button>
              <button type="button" className={button} onClick={() => setPreviewExpanded(value => !value)}>{previewExpanded ? "پنهان کردن" : "نمایش پیش‌نمایش"}</button>
              <button type="button" className={button} onClick={() => { setPreviewReady(false); sendPreview(); }}>به‌روزرسانی</button>
            </div>
          </div>
          {previewExpanded && <div ref={previewViewport} className={`relative mt-4 w-full ${previewMode === "windows" ? "overflow-hidden rounded-xl border border-border bg-muted p-2" : "overflow-hidden rounded-[2rem] border-[6px] border-neutral-800 bg-background p-1"}`}>
            <div dir="ltr" className={previewMode === "windows" ? "mx-auto" : ""} style={previewMode === "windows" ? { width: `${1280 * previewScale}px`, height: `${760 * previewScale}px` } : undefined}>
              <iframe key={previewMode} ref={previewFrame} title="پیش‌نمایش زنده فروشگاه" loading="eager"
                src={`/${locale}${selectedPage === "/" || selectedPage === "/*" ? "" : selectedPage === "/categories/*" ? "/categories/jeans" : selectedPage.endsWith("/*") ? selectedPage.slice(0, -2) : selectedPage}`}
                onLoad={() => { setPreviewReady(true); sendPreviewRef.current(); }} referrerPolicy="same-origin"
                className={previewMode === "windows"
                  ? "block h-[760px] w-[1280px] max-w-none border border-border bg-background"
                  : "mx-auto block h-[844px] w-[390px] max-w-full rounded-[1.4rem] border border-border bg-background"}
                style={previewMode === "windows" ? { transform: `scale(${previewScale})`, transformOrigin: "top left" } : undefined} />
              {!previewReady && <div role="status" className="pointer-events-none absolute inset-2 z-10 flex items-center justify-center rounded-lg bg-background/90 p-4 text-center text-sm text-muted-foreground">در حال بارگذاری پیش‌نمایش فروشگاه… اگر این پیام باقی ماند، صفحه را با دکمه «به‌روزرسانی» دوباره بارگذاری کنید.</div>}
            </div>
          </div>}
        </div>
        <div className="rounded-2xl border border-border bg-card p-5"><h2 className="font-bold">قالب منتشرشده فعلی</h2><div className="mt-3 flex flex-wrap gap-2">{[published.primary,published.primary_foreground,published.accent,published.accent_foreground].map((color,index)=><span key={index} title={color} className="size-9 rounded-lg border border-border" style={{backgroundColor:color}} />)}</div><p className="mt-2 text-xs text-muted-foreground">رنگ اصلی منتشرشده: <span dir="ltr">{published.primary}</span></p></div>
        <div className="rounded-2xl border border-border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold">تاریخچه نسخه‌های قالب</h2><p className="mt-1 text-xs text-muted-foreground">بازگردانی فقط پیش‌نویس را تغییر می‌دهد؛ انتشار نیازمند تأیید جداگانه است.</p></div><button type="button" disabled={saving} onClick={() => void toggleHistory()} className={button}>{historyOpen ? "بستن تاریخچه" : "نمایش تاریخچه"}</button></div>
          {historyOpen && <div className="mt-4 space-y-2">
            {historyLoading ? <p className="text-xs text-muted-foreground">در حال دریافت تاریخچه…</p> : revisions.length === 0 ? <p className="text-xs text-muted-foreground">نسخه‌ای ثبت نشده است.</p> : revisions.map((revision, index) => <div key={revision.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/50 p-3">
              <div><p className="text-sm font-medium">{revision.action === "baseline" ? "نسخه پایه" : revision.action === "draft_saved" ? "ذخیره پیش‌نویس" : revision.action === "published" ? "انتشار قالب" : "بازگردانی"}</p><p className="mt-1 text-xs text-muted-foreground">{revision.snapshot.draft_settings.primary} · {new Date(revision.created_at).toLocaleString("fa-IR")} · {revision.created_by_label}</p></div>
              {index > 0 && <button type="button" disabled={saving} onClick={() => void rollback(revision)} className={button}>بازگردانی به پیش‌نویس</button>}
            </div>)}
          </div>}
        </div>
      </section>
    </div>}
  </main>;
}
