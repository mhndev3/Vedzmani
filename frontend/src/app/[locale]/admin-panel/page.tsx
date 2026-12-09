"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { authApi } from "@/lib/auth/api";
import type { AuthUser } from "@/lib/auth/api";

type WorkspaceLink = {
  title: string;
  description: string;
  href: (locale: string) => string;
  icon: string;
  eyebrow?: string;
};

const primaryActions: WorkspaceLink[] = [
  {
    title: "سایت کاستومایزر",
    description: "انتخاب صفحه، تنظیم رنگ و تصویر، پیش‌نمایش و انتشار قالب",
    href: (locale) => `/${locale}/admin-panel/storefront/theme`,
    icon: "✧",
  },
  {
    title: "مدیریت ویترین‌ها",
    description: "مدیریت ویترین‌های فعلی، محصولات و ترتیب نمایش صفحه اصلی",
    href: (locale) => `/${locale}/admin-panel/homepage`,
    icon: "▱",
  },
  {
    title: "افزودن محصول",
    description: "ثبت محصول، تصاویر، رنگ‌ها، سایزها و موجودی اولیه",
    href: (locale) => `/${locale}/admin-panel/catalog?mode=create`,
    icon: "＋",
  },
  {
    title: "مدیریت محصولات",
    description: "جست‌وجو، ویرایش مشخصات، تصاویر، قیمت و موجودی",
    href: (locale) => `/${locale}/admin-panel/catalog?mode=edit`,
    icon: "▦",
  },
];

const workspaceGroups: { title: string; description: string; links: WorkspaceLink[] }[] = [
  {
    title: "فروش و سفارش‌ها",
    description: "پیگیری سفارش‌های پرداخت‌شده و عملکرد فروشگاه",
    links: [
      {
        title: "سفارش‌ها",
        description: "بررسی سفارش‌ها و مدیریت مراحل آماده‌سازی و ارسال",
        href: (locale) => `/${locale}/admin-panel/orders`,
        icon: "▤",
      },
      {
        title: "گزارش فروش",
        description: "مشاهده گزارش‌های مالی و مقایسه بازه‌های زمانی",
        href: (locale) => `/${locale}/admin-panel/finance`,
        icon: "▥",
      },
    ],
  },
  {
    title: "کاتالوگ فروشگاه",
    description: "ساختار محصولات و دسته‌بندی‌ها",
    links: [
      {
        title: "دسته‌بندی‌ها",
        description: "افزودن، مرتب‌سازی و ویرایش دسته‌بندی‌ها",
        href: (locale) => `/${locale}/admin-panel/catalog/taxonomy`,
        icon: "◇",
      },
      {
        title: "مدیریت ویترین‌های صفحه اصلی",
        description: "ساخت، ویرایش، حذف و مرتب‌سازی ویترین‌های صفحه اصلی",
        href: (locale) => `/${locale}/admin-panel/homepage`,
        icon: "▱",
      },
    ],
  },
  {
    title: "محتوای فروشگاه",
    description: "مدیریت بنرهای صفحه اصلی فروشگاه",
    links: [
      {
        title: "بنرهای صفحه اصلی",
        description: "انتخاب تصاویر، حذف، مرتب‌سازی و تنظیم نمایش اسلایدی",
        href: (locale) => `/${locale}/admin-panel/homepage/banners`,
        icon: "▧",
      },
      {
        title: "سایت کاستومایزر",
        description: "تنظیم صفحه‌ها، رنگ‌ها، تصویر پس‌زمینه، پیش‌نمایش و انتشار",
        href: (locale) => `/${locale}/admin-panel/storefront/theme`,
        icon: "✧",
      },
    ],
  },
];

function WorkspaceCard({ item, locale }: { item: WorkspaceLink; locale: string }) {
  return (
    <Link
      href={item.href(locale)}
      className="group flex min-h-28 items-center gap-4 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-foreground/25 hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:p-5"
    >
      <span
        aria-hidden="true"
        className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-muted text-xl text-foreground transition-colors group-hover:bg-foreground group-hover:text-background"
      >
        {item.icon}
      </span>
      <span className="min-w-0 flex-1">
        <strong className="block text-sm font-semibold text-foreground sm:text-base">{item.title}</strong>
        <span className="mt-1.5 block text-xs leading-6 text-muted-foreground sm:text-sm">{item.description}</span>
      </span>
      <span aria-hidden="true" className="shrink-0 text-lg text-muted-foreground transition-transform group-hover:-translate-x-1">←</span>
    </Link>
  );
}

export default function AdminWorkspacePage() {
  const params = useParams<{ locale: string }>();
  const locale = params.locale || "fa";
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    authApi.me().then((current) => {
      if (!active) return;
      if (!current?.is_staff) {
        setUser(null);
        setChecking(false);
        return;
      }
      setUser(current);
      setChecking(false);
    }).catch(() => {
      if (active) {
        setUser(null);
        setChecking(false);
      }
    });
    return () => { active = false; };
  }, []);

  if (checking) {
    return <main dir="rtl" className="mx-auto w-full max-w-6xl px-4 py-20 text-center text-sm text-muted-foreground">در حال بررسی دسترسی مدیریت…</main>;
  }

  if (!user) {
    return (
      <main dir="rtl" className="mx-auto flex w-full max-w-xl flex-col items-center px-4 py-24 text-center">
        <div className="mb-5 flex size-14 items-center justify-center rounded-2xl bg-muted text-2xl" aria-hidden="true">🔒</div>
        <h1 className="text-2xl font-bold tracking-tight">دسترسی مدیریت</h1>
        <p className="mt-3 text-sm leading-7 text-muted-foreground">برای ورود به پنل مدیریت باید با حساب دارای دسترسی مدیریتی وارد شوید.</p>
        <Link href={`/${locale}/sign-in?next=/${locale}/admin-panel`} className="mt-7 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90">ورود مدیر</Link>
        <button type="button" onClick={() => router.push(`/${locale}`)} className="mt-3 rounded-xl px-5 py-2 text-sm text-muted-foreground hover:bg-muted">بازگشت به فروشگاه</button>
      </main>
    );
  }

  return (
    <main dir="rtl" className="admin-panel mx-auto w-full max-w-6xl px-4 py-7 sm:px-6 sm:py-10 lg:px-8">
      <header className="flex flex-col gap-5 border-b border-border pb-7 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-wide text-muted-foreground">VEDZMANI · WORKSPACE</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">پنل مدیریت</h1>
          <p className="mt-2 text-sm leading-7 text-muted-foreground">همه ابزارهای موردنیاز برای اداره فروشگاه، در یک نمای ساده و مرتب.</p>
        </div>
        <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3">
          <span aria-hidden="true" className="flex size-9 items-center justify-center rounded-full bg-muted text-sm font-bold">م</span>
          <span className="min-w-0">
            <span className="block text-[11px] text-muted-foreground">حساب مدیر</span>
            <span className="mt-0.5 block text-sm font-semibold" dir="ltr">{user.phone}</span>
          </span>
        </div>
      </header>

      <section aria-labelledby="quick-actions-title" className="mt-7">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h2 id="quick-actions-title" className="text-base font-bold">دسترسی سریع</h2>
            <p className="mt-1 text-xs text-muted-foreground">کارهای پرتکرار را مستقیم شروع کنید.</p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {primaryActions.map((item) => (
            <WorkspaceCard key={item.title} item={item} locale={locale} />
          ))}
        </div>
      </section>

      <div className="mt-9 space-y-9">
        {workspaceGroups.map((group) => (
          <section key={group.title} aria-label={group.title}>
            <div className="mb-3 border-b border-border pb-3">
              <h2 className="text-base font-bold">{group.title}</h2>
              <p className="mt-1 text-xs leading-6 text-muted-foreground">{group.description}</p>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {group.links.map((item) => (
                <WorkspaceCard key={item.title} item={item} locale={locale} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
