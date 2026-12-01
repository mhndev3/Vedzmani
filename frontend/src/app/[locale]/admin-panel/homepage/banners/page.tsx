"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { useParams } from "next/navigation";
import { apiMultipartRequest, apiRequest, BrowserApiError } from "@/lib/browser-api";

type BannerGroup = { id: number; name: string; slug: string; position: number; is_active: boolean; is_slideshow: boolean };
type Banner = {
  id: number; group: number; title: string; subtitle: string; alt_text: string;
  desktop_image_url: string | null; mobile_image_url: string | null;
  cta_label: string; cta_url: string; status: "draft" | "published";
  position: number; starts_at: string | null; ends_at: string | null;
};
type BannerDraft = {
  group: string; title: string; subtitle: string; alt_text: string;
  cta_label: string; cta_url: string; position: string; status: "draft" | "published";
  starts_at: string; ends_at: string;
};

const field = "mt-1 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm";
const primary = "rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50";
const secondary = "rounded-xl border border-border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50";
const blankDraft = (group = ""): BannerDraft => ({
  group, title: "", subtitle: "", alt_text: "", cta_label: "", cta_url: "",
  position: "0", status: "draft", starts_at: "", ends_at: "",
});

function errorMessage(error: unknown) {
  if (error instanceof BrowserApiError && (error.status === 401 || error.status === 403)) return "مجوز مدیریت بنرها و گروه‌ها را ندارید.";
  if (error instanceof BrowserApiError && error.status === 400) return "اطلاعات یا تصویر انتخاب‌شده معتبر نیست. متن جایگزین و فایل تصویر را بررسی کنید.";
  if (error instanceof BrowserApiError && error.status === 409) return "این گروه یا بنر هنوز وابستگی دارد و حذف آن امن نیست.";
  if (error instanceof BrowserApiError && error.status === 0) return "ارتباط با سرور برقرار نشد.";
  return "ذخیره تغییرات انجام نشد. دوباره تلاش کنید.";
}

function toLocalDateTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

export default function AdminHomepageBannersPage() {
  const params = useParams<{ locale: string }>();
  const locale = params.locale || "fa";
  const [groups, setGroups] = useState<BannerGroup[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [selectedGroup, setSelectedGroup] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState<BannerDraft>(blankDraft());
  const [desktopFile, setDesktopFile] = useState<File | null>(null);
  const [mobileFile, setMobileFile] = useState<File | null>(null);
  const [desktopPreview, setDesktopPreview] = useState("");
  const [mobilePreview, setMobilePreview] = useState("");
  const [desktopMediaRef, setDesktopMediaRef] = useState("");
  const [mobileMediaRef, setMobileMediaRef] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    const [nextGroups, nextBanners] = await Promise.all([
      apiRequest<BannerGroup[]>("GET", "/api/admin/homepage/banner-groups/"),
      apiRequest<Banner[]>("GET", "/api/admin/homepage/banners/"),
    ]);
    const orderedGroups = [...nextGroups].sort((a, b) => a.position - b.position || a.id - b.id);
    const orderedBanners = [...nextBanners].sort((a, b) => a.group - b.group || a.position - b.position || a.id - b.id);
    setGroups(orderedGroups);
    setBanners(orderedBanners);
    setSelectedGroup(String(orderedGroups.find((item) => item.slug === "main")?.id ?? ""));
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [nextGroups, nextBanners] = await Promise.all([
          apiRequest<BannerGroup[]>("GET", "/api/admin/homepage/banner-groups/"),
          apiRequest<Banner[]>("GET", "/api/admin/homepage/banners/"),
        ]);
        if (!active) return;
        const orderedGroups = [...nextGroups].sort((a, b) => a.position - b.position || a.id - b.id);
        const orderedBanners = [...nextBanners].sort((a, b) => a.group - b.group || a.position - b.position || a.id - b.id);
        setGroups(orderedGroups);
        setBanners(orderedBanners);
        setSelectedGroup(String(orderedGroups.find((item) => item.slug === "main")?.id ?? ""));
      } catch (cause) {
        if (active) setError(errorMessage(cause));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => () => {
    if (desktopPreview.startsWith("blob:")) URL.revokeObjectURL(desktopPreview);
    if (mobilePreview.startsWith("blob:")) URL.revokeObjectURL(mobilePreview);
  }, [desktopPreview, mobilePreview]);

  function updateDraft<K extends keyof BannerDraft>(key: K, value: BannerDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function resetForm() {
    setEditingId(null);
    setDraft(blankDraft(selectedGroup));
    setDesktopFile(null);
    setMobileFile(null);
    setDesktopPreview("");
    setMobilePreview("");
    setDesktopMediaRef("");
    setMobileMediaRef("");
  }

  function editBanner(banner: Banner) {
    setEditingId(banner.id);
    setSelectedGroup(String(banner.group));
    setDraft({
      group: String(banner.group),
      title: banner.title,
      subtitle: banner.subtitle,
      alt_text: banner.alt_text,
      cta_label: banner.cta_label,
      cta_url: banner.cta_url,
      position: String(banner.position),
      status: banner.status,
      starts_at: toLocalDateTime(banner.starts_at),
      ends_at: toLocalDateTime(banner.ends_at),
    });
    setDesktopFile(null);
    setMobileFile(null);
    setDesktopMediaRef("");
    setMobileMediaRef("");
    setDesktopPreview(banner.desktop_image_url ?? "");
    setMobilePreview(banner.mobile_image_url ?? "");
    setError("");
    setNotice("");
  }

  async function saveBanner(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingId && !desktopFile && !desktopMediaRef) {
      setError("برای بنر جدید، تصویر دسکتاپ الزامی است.");
      return;
    }
    if (!draft.group) {
      setError("ابتدا یک گروه فعال انتخاب کنید.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    const data = new FormData();
    data.set("group", draft.group);
    data.set("title", draft.title.trim());
    data.set("subtitle", draft.subtitle.trim());
    data.set("alt_text", draft.alt_text.trim());
    data.set("cta_label", draft.cta_label.trim());
    data.set("cta_url", draft.cta_url.trim());
    data.set("position", draft.position || "0");
    data.set("status", draft.status);
    if (draft.starts_at) data.set("starts_at", new Date(draft.starts_at).toISOString());
    else data.set("starts_at", "");
    if (draft.ends_at) data.set("ends_at", new Date(draft.ends_at).toISOString());
    else data.set("ends_at", "");
    if (desktopFile) data.set("desktop_image", desktopFile);
    else if (desktopMediaRef) data.set("desktop_image_media_ref", desktopMediaRef);
    if (mobileFile) data.set("mobile_image", mobileFile);
    else if (mobileMediaRef) data.set("mobile_image_media_ref", mobileMediaRef);
    try {
      if (editingId) {
        await apiMultipartRequest("PATCH", `/api/admin/homepage/banners/${editingId}/`, data);
      } else {
        await apiMultipartRequest("POST", "/api/admin/homepage/banners/", data);
      }
      await refresh();
      resetForm();
      setNotice("اطلاعات بنر ذخیره شد. اگر منتشر شده باشد در بازه زمانی تعیین‌شده نمایش داده می‌شود.");
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  async function removeFromSite(banner: Banner) {
    if (!window.confirm(`بنر «${banner.title || banner.alt_text}» از سایت برداشته شود؟ نسخه و تصاویر آن در پیش‌نویس باقی می‌ماند.`)) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await apiRequest("PATCH", `/api/admin/homepage/banners/${banner.id}/`, { status: "draft" });
      await refresh();
      if (editingId === banner.id) resetForm();
      setNotice("بنر از نمایش عمومی خارج شد و برای ویرایش یا انتشار دوباره باقی ماند.");
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  async function deleteBanner(banner: Banner) {
    if (!window.confirm(`بنر «${banner.title || banner.alt_text}» و سابقه نسخه‌های آن به‌طور کامل حذف شود؟`)) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await apiRequest("DELETE", `/api/admin/homepage/banners/${banner.id}/`);
      if (editingId === banner.id) resetForm();
      await refresh();
      setNotice("بنر حذف شد.");
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  async function toggleSlideshow() {
    const mainGroup = groups.find((group) => group.slug === "main");
    if (!mainGroup) return;
    const nextValue = !mainGroup.is_slideshow;
    setSaving(true);
    setError("");
    setNotice("");
    setGroups((current) => current.map((group) =>
      group.id === mainGroup.id ? { ...group, is_slideshow: nextValue } : group
    ));
    try {
      const updated = await apiRequest<BannerGroup>("PATCH", `/api/admin/homepage/banner-groups/${mainGroup.id}/`, {
        is_slideshow: nextValue,
      });
      setGroups((current) => current.map((group) => group.id === updated.id ? updated : group));
      setNotice(updated.is_slideshow
        ? "نمایش اسلایدی فعال شد؛ بنرها هر ۵ ثانیه با محوشدن نرم جابه‌جا می‌شوند."
        : "نمایش اسلایدی خاموش شد؛ فقط بنر اول صفحه اصلی نمایش داده می‌شود.");
    } catch (cause) {
      setGroups((current) => current.map((group) =>
        group.id === mainGroup.id ? { ...group, is_slideshow: mainGroup.is_slideshow } : group
      ));
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  async function moveBanner(banner: Banner, delta: number) {
    const ordered = banners.filter((item) => item.group === banner.group).sort((a, b) => a.position - b.position || a.id - b.id);
    const index = ordered.findIndex((item) => item.id === banner.id);
    const target = index + delta;
    if (target < 0 || target >= ordered.length) return;
    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await Promise.all(ordered.map((item, position) =>
        apiRequest("PATCH", `/api/admin/homepage/banners/${item.id}/`, { position }),
      ));
      await refresh();
      setNotice("ترتیب بنرهای صفحه اصلی ذخیره شد.");
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  const mainGroup = groups.find((group) => group.slug === "main") ?? null;
  const visibleBanners = banners.filter((banner) => String(banner.group) === selectedGroup);


  return (
    <main dir="rtl" className="admin-panel mx-auto w-full max-w-7xl px-4 py-8 sm:py-10 admin-workspace">
      <div className="mb-7">
        <Link href={`/${locale}/admin-panel`} className="text-sm text-muted-foreground hover:text-foreground">← بازگشت به پنل مدیریت</Link>
        <h1 className="mt-3 text-2xl font-bold text-foreground sm:text-3xl">مدیریت بنرها و محتوای تصویری</h1>
        <p className="mt-2 text-sm leading-7 text-muted-foreground">بنرهای صفحه اصلی را بارگذاری یا از تصاویر قبلی انتخاب کنید، ترتیب نمایش را تغییر دهید و نمایش اسلایدی را روشن یا خاموش کنید.</p>
      </div>

      {notice && <p role="status" className="mb-4 rounded-xl border border-border bg-muted p-3 text-sm">{notice}</p>}
      {error && <p role="alert" className="mb-4 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm">{error}</p>}

      <section className="mb-6 rounded-2xl border border-border bg-card p-5">
        <label className="flex cursor-pointer items-start gap-3">
          <input type="checkbox" className="mt-1 size-4 accent-current" checked={mainGroup?.is_slideshow ?? false} disabled={!mainGroup || saving} onChange={() => void toggleSlideshow()} />
          <span>
            <strong className="block text-sm">بنر اسلایدی</strong>
            <span className="mt-1 block text-xs leading-6 text-muted-foreground">در حالت روشن، بنرهای منتشرشده صفحه اصلی هر ۵ ثانیه با افکت محوشدن نرم جابه‌جا می‌شوند. در حالت خاموش فقط اولین بنر منتشرشده نمایش داده می‌شود.</span>
          </span>
        </label>
      </section>

      {loading ? <p className="py-12 text-center text-sm text-muted-foreground">در حال دریافت بنرها…</p> : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(340px,.9fr)]">
          <section className="rounded-2xl border border-border bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="font-bold">بنرهای این گروه</h2><p className="mt-1 text-xs text-muted-foreground">{visibleBanners.length.toLocaleString("fa-IR")} بنر · ترتیب نمایش از بالا به پایین</p></div>
              <button type="button" disabled={!selectedGroup || saving} onClick={() => { resetForm(); setDraft(blankDraft(selectedGroup)); }} className={primary}>＋ بنر جدید</button>
            </div>
            {visibleBanners.length === 0 ? <p className="mt-4 rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">هنوز بنری برای صفحه اصلی ثبت نشده است.</p> : (
              <div className="mt-4 space-y-3">
                {visibleBanners.map((banner, index) => (
                  <article key={banner.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3">
                    {banner.desktop_image_url && <div className="relative h-20 w-32 shrink-0 overflow-hidden rounded-lg bg-muted"><Image src={banner.desktop_image_url} alt={banner.alt_text} fill unoptimized sizes="128px" className="object-cover" /></div>}
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{banner.title || banner.alt_text || `بنر ${banner.id}`}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{banner.status === "published" ? "منتشرشده" : "پیش‌نویس"} · جایگاه {banner.position + 1}</p>
                      <p className="mt-1 truncate text-xs text-muted-foreground">{banner.subtitle}</p>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      <button type="button" disabled={saving || index === 0} onClick={() => void moveBanner(banner, -1)} className={secondary}>بالا</button>
                      <button type="button" disabled={saving || index === visibleBanners.length - 1} onClick={() => void moveBanner(banner, 1)} className={secondary}>پایین</button>
                      <button type="button" disabled={saving} onClick={() => editBanner(banner)} className={secondary}>ویرایش</button>
                      {banner.status === "published" && <button type="button" disabled={saving} onClick={() => void removeFromSite(banner)} className={secondary}>پیش‌نویس</button>}
                      <button type="button" disabled={saving} onClick={() => void deleteBanner(banner)} className={secondary}>حذف</button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-border bg-card p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold">{editingId ? "ویرایش بنر" : "ساخت بنر جدید"}</h2>
              {editingId && <button type="button" onClick={resetForm} className={secondary}>لغو ویرایش</button>}
            </div>
            <form onSubmit={saveBanner} className="mt-4 space-y-3">
              <p className="rounded-xl bg-muted p-3 text-xs leading-6 text-muted-foreground">این بنر فقط در اسلایدر صفحه اصلی وب‌سایت نمایش داده می‌شود.</p>
              <label className="block text-sm">عنوان بنر<input value={draft.title} onChange={(event) => updateDraft("title", event.target.value)} className={field} maxLength={180} /></label>
              <label className="block text-sm">متن کوتاه<input value={draft.subtitle} onChange={(event) => updateDraft("subtitle", event.target.value)} className={field} maxLength={300} /></label>
              <label className="block text-sm">متن جایگزین تصویر (برای دسترس‌پذیری)<input required value={draft.alt_text} onChange={(event) => updateDraft("alt_text", event.target.value)} className={field} maxLength={200} /></label>
              <label className="block text-sm">متن دکمه لینک<input value={draft.cta_label} onChange={(event) => updateDraft("cta_label", event.target.value)} className={field} maxLength={80} /></label>
              <label className="block text-sm">لینک داخلی سایت<input value={draft.cta_url} onChange={(event) => updateDraft("cta_url", event.target.value)} className={field} placeholder="/products" maxLength={500} dir="ltr" /></label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">جایگاه<input type="number" min="0" value={draft.position} onChange={(event) => updateDraft("position", event.target.value)} className={field} /></label>
                <label className="block text-sm">وضعیت انتشار<select value={draft.status} onChange={(event) => updateDraft("status", event.target.value as BannerDraft["status"])} className={field}><option value="draft">پیش‌نویس</option><option value="published">انتشار</option></select></label>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">شروع نمایش (اختیاری)<input type="datetime-local" value={draft.starts_at} onChange={(event) => updateDraft("starts_at", event.target.value)} className={field} /></label>
                <label className="block text-sm">پایان نمایش (اختیاری)<input type="datetime-local" value={draft.ends_at} onChange={(event) => updateDraft("ends_at", event.target.value)} className={field} /></label>
              </div>
              <label className="block text-sm">تصویر دسکتاپ (JPEG، PNG یا WebP، حداکثر ۸ مگابایت)<input type="file" accept="image/jpeg,image/png,image/webp" required={!editingId && !desktopMediaRef} onChange={(event) => { const file = event.target.files?.[0] ?? null; setDesktopFile(file); if (file) setDesktopMediaRef(""); setDesktopPreview(file ? URL.createObjectURL(file) : desktopPreview); }} className={field} /></label>
              {banners.some((item) => item.desktop_image_url) && (
                <div className="rounded-xl border border-border p-3">
                  <p className="mb-2 text-xs font-semibold">انتخاب تصویر از بنرهای قبلی</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {banners.filter((item) => item.desktop_image_url).map((item) => (
                      <button key={item.id} type="button" onClick={() => { setDesktopFile(null); setDesktopMediaRef(`banner-${item.id}-desktop_image`); setDesktopPreview(item.desktop_image_url ?? ""); }} className={`overflow-hidden rounded-lg border p-1 text-right text-xs ${desktopMediaRef === `banner-${item.id}-desktop_image` ? "border-primary bg-primary/5" : "border-border"}`}>
                        <span className="relative block aspect-[16/7] overflow-hidden rounded-md"><Image src={item.desktop_image_url!} alt={item.alt_text} fill unoptimized sizes="160px" className="object-cover" /></span>
                        <span className="mt-1 block truncate">{item.title || item.alt_text || `بنر ${item.id}`}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {desktopPreview && <div className="relative mt-2 aspect-[2048/746] overflow-hidden rounded-xl bg-muted"><Image src={desktopPreview} alt="پیش‌نمایش بنر دسکتاپ" fill unoptimized sizes="(max-width: 768px) 100vw, 600px" className="object-cover" /></div>}
              <label className="block text-sm">تصویر موبایل (اختیاری)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { const file = event.target.files?.[0] ?? null; setMobileFile(file); if (file) setMobileMediaRef(""); setMobilePreview(file ? URL.createObjectURL(file) : mobilePreview); }} className={field} /></label>
              {banners.some((item) => item.mobile_image_url) && (
                <div className="rounded-xl border border-border p-3">
                  <p className="mb-2 text-xs font-semibold">انتخاب تصویر موبایل از بنرهای قبلی</p>
                  <div className="grid grid-cols-3 gap-2">
                    {banners.filter((item) => item.mobile_image_url).map((item) => (
                      <button key={item.id} type="button" onClick={() => { setMobileFile(null); setMobileMediaRef(`banner-${item.id}-mobile_image`); setMobilePreview(item.mobile_image_url ?? ""); }} className={`overflow-hidden rounded-lg border p-1 text-xs ${mobileMediaRef === `banner-${item.id}-mobile_image` ? "border-primary bg-primary/5" : "border-border"}`}>
                        <span className="relative block aspect-[4/5] overflow-hidden rounded-md"><Image src={item.mobile_image_url!} alt={item.alt_text} fill unoptimized sizes="96px" className="object-cover" /></span>
                        <span className="mt-1 block truncate">{item.title || item.alt_text || `بنر ${item.id}`}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <p className="text-xs text-muted-foreground">حجم هر تصویر حداکثر ۸ مگابایت و مجموع تصویر دسکتاپ و موبایل در هر بار ذخیره حداکثر ۱۶ مگابایت است.</p>
              {mobilePreview && <div className="relative mx-auto mt-2 aspect-[4/5] max-w-48 overflow-hidden rounded-xl bg-muted"><Image src={mobilePreview} alt="پیش‌نمایش بنر موبایل" fill unoptimized sizes="192px" className="object-cover" /></div>}
              <button type="submit" disabled={saving || !draft.group || !draft.alt_text.trim()} className={primary}>{saving ? "در حال ذخیره…" : editingId ? "ذخیره تغییرات بنر" : "ساخت و ذخیره بنر"}</button>
            </form>
          </section>
        </div>
      )}
      <p className="mt-5 text-xs leading-6 text-muted-foreground">همه بنرها فقط در صفحه اصلی استفاده می‌شوند. با انتخاب «پیش‌نویس» بنر از سایت پنهان می‌شود و با «حذف» رکورد و سابقه آن حذف خواهد شد. تصاویر مشترک با بنرهای دیگر هنگام حذف حفظ می‌شوند.</p>
    </main>
  );
}
