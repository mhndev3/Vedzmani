"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { apiRequest, BrowserApiError } from "@/lib/browser-api";

type PageThemeSettings = { background_color?: string; background_image?: string };
type ThemeSettings = {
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
type ThemeResponse = {
  draft_settings: ThemeSettings;
  published_settings: ThemeSettings;
  published_at: string | null;
};
const defaults: ThemeSettings = {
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
  const [selectedPage, setSelectedPage] = useState("/");
  const [customPagePath, setCustomPagePath] = useState("");
  const previewFrame = useRef<HTMLIFrameElement>(null);
  const [published, setPublished] = useState<ThemeSettings>(defaults);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [revisions, setRevisions] = useState<ThemeRevision[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<ThemeResponse>("GET", "/api/admin/storefront/theme/");
      setDraft({ ...data.draft_settings, mode: "light", pages: data.draft_settings.pages ?? {} });
      setPublished({ ...data.published_settings, mode: "light", pages: data.published_settings.pages ?? {} });
      setError("");
    } catch (e) { setError(errorMessage(e)); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    let active = true;
    void apiRequest<ThemeResponse>("GET", "/api/admin/storefront/theme/").then(data => {
      if (!active) return;
      setDraft({ ...data.draft_settings, mode: "light", pages: data.draft_settings.pages ?? {} });
      setPublished({ ...data.published_settings, mode: "light", pages: data.published_settings.pages ?? {} });
    }).catch(e => { if (active) setError(errorMessage(e)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  function update<K extends keyof ThemeSettings>(key: K, value: ThemeSettings[K]) {
    setDraft(current => ({ ...current, [key]: value }));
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
    setSelectedPage(path);
    setCustomPagePath("");
    setError("");
  }

  const sendPreview = useCallback(() => {
    previewFrame.current?.contentWindow?.postMessage(
      { type: "vedzmani-theme-preview", settings: draft },
      window.location.origin,
    );
  }, [draft]);

  useEffect(() => { sendPreview(); }, [sendPreview, selectedPage]);

  useEffect(() => {
    const receiveReady = (event: MessageEvent) => {
      if (
        event.origin !== window.location.origin
        || event.source !== previewFrame.current?.contentWindow
        || event.data?.type !== "vedzmani-theme-preview-ready"
      ) return;
      sendPreview();
    };
    window.addEventListener("message", receiveReady);
    return () => window.removeEventListener("message", receiveReady);
  }, [sendPreview]);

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
      setDraft({ ...result.draft_settings, mode: "light", pages: result.draft_settings.pages ?? {} });
      setPublished({ ...result.published_settings, mode: "light", pages: result.published_settings.pages ?? {} });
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
      <section className="space-y-5 rounded-2xl border border-border bg-card p-5">
        <div><h2 className="font-bold">قالب‌های آماده رنگ</h2><p className="mt-1 text-xs text-muted-foreground">پالت رنگ فقط رنگ اجزا و جزئیات را تغییر می‌دهد؛ حالت روشن یا تیره مستقل از پالت انتخاب می‌شود.</p>
          <div className="mt-3 flex flex-wrap gap-2">{presets.map(preset => <button key={preset.name} type="button" className={button} onClick={() => setDraft(current => ({ ...current, ...preset.settings }))}>{preset.name}</button>)}</div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {([
            ["primary", "رنگ اصلی"],
            ["primary_foreground", "متن روی رنگ اصلی"],
            ["accent", "رنگ مکمل"],
            ["accent_foreground", "متن روی رنگ مکمل"],
          ] as const).map(([key, label]) => <label key={key} className="block text-sm">{label}<div className="mt-1 flex items-center gap-2"><input aria-label={label} type="color" value={draft[key]} onChange={e => update(key, e.target.value)} className="h-11 w-14 cursor-pointer rounded-lg border border-border bg-background p-1" /><input dir="ltr" value={draft[key]} onChange={e => update(key, e.target.value)} className={field} maxLength={7} /></div></label>)}
        </div>
        <div className="space-y-3 rounded-xl border border-border p-4">
          <div><h3 className="font-semibold">قالب اختصاصی صفحه‌ها</h3><p className="mt-1 text-xs leading-6 text-muted-foreground">برای هر مسیر رنگ پس‌زمینه و تصویر جداگانه تعیین کنید. مسیرهای دارای * برای همه صفحه‌های همان نوع اعمال می‌شوند.</p></div>
          <label className="block text-sm">انتخاب صفحه
            <select value={selectedPage} onChange={e => setSelectedPage(e.target.value)} className={field}>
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
          </div>
          <label className="block text-sm">افزودن مسیر دلخواه
            <div className="mt-1 flex gap-2"><input dir="ltr" value={customPagePath} onChange={e => setCustomPagePath(e.target.value)} placeholder="/about-us" className={field} /><button type="button" className={button} onClick={addCustomPage}>افزودن مسیر</button></div>
          </label>
          <p className="text-xs text-muted-foreground">برای تصویر می‌توانید نشانی عمومی فایل از کتابخانه رسانه یا یک نشانی HTTPS معتبر وارد کنید.</p>
        </div>
        <label className="block text-sm">فونت فروشگاه<select value={draft.font} onChange={e => update("font", e.target.value as ThemeSettings["font"])} className={field}><option value="system">سیستمی</option><option value="persian-modern">فارسی مدرن</option><option value="classic">کلاسیک</option></select></label>
        <label className="block text-sm">گردی گوشه‌ها<select value={draft.radius} onChange={e => update("radius", e.target.value as ThemeSettings["radius"])} className={field}><option value="compact">کم</option><option value="medium">متوسط</option><option value="rounded">زیاد</option></select></label>
        <label className="block text-sm">حرکت و انیمیشن<select value={draft.motion} onChange={e => update("motion", e.target.value as ThemeSettings["motion"])} className={field}><option value="none">بدون انیمیشن</option><option value="subtle">ملایم</option><option value="standard">استاندارد</option></select></label>
        <div className="flex flex-wrap gap-2 pt-2"><button type="button" disabled={saving} onClick={() => void saveDraft()} className="rounded-xl border border-border px-4 py-2.5 text-sm font-semibold disabled:opacity-50">{saving ? "در حال ذخیره…" : "ذخیره پیش‌نویس"}</button><button type="button" disabled={saving} onClick={() => void publish()} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">انتشار قالب</button></div>
      </section>
      <section className="space-y-4">
        <div className="rounded-2xl border border-border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="font-bold">پیش‌نمایش واقعی صفحه</h2><p className="mt-1 text-xs text-muted-foreground">صفحه واقعی فروشگاه با تنظیمات پیش‌نویس نمایش داده می‌شود؛ تا انتشار، بازدیدکنندگان تغییری نمی‌بینند.</p></div>
            <button type="button" className={button} onClick={sendPreview}>به‌روزرسانی پیش‌نمایش</button>
          </div>
          <iframe ref={previewFrame} title="پیش‌نمایش واقعی صفحه فروشگاه"
            src={`/${locale}${selectedPage === "/" || selectedPage === "/*" ? "" : selectedPage === "/categories/*" ? "/categories/jeans" : selectedPage.endsWith("/*") ? selectedPage.slice(0, -2) : selectedPage}`}
            onLoad={sendPreview} referrerPolicy="same-origin"
            className="mt-4 h-[680px] w-full rounded-xl border border-border bg-background" />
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
