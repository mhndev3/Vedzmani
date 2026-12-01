"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import { apiRequest, BrowserApiError } from "@/lib/browser-api";

type Point = { date: string; revenue: string; orders: number };
type Report = {
  timezone: string;
  currency: string;
  totals: { today: string; week: string; month: string; year: string };
  series: { daily: Point[]; weekly: Point[]; monthly: Point[]; yearly: Point[] };
  comparison: {
    start_date: string; end_date: string; previous_start_date: string; previous_end_date: string;
    current_revenue: string; previous_revenue: string; difference: string; change_percent: string | null;
  };
  best_seller: { product_name: string; quantity: number; revenue: string; period: string } | null;
  revenue_basis: string;
};
type Period = "daily" | "weekly" | "monthly" | "yearly";

const labels: Record<Period, string> = { daily: "روزانه", weekly: "هفتگی", monthly: "ماهانه", yearly: "سالانه" };
const inputClass = "rounded-xl border border-border bg-background px-3 py-2.5 text-sm";
const primaryClass = "rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50";
const money = (value: string | number) => Number(value).toLocaleString("fa-IR") + " تومان";

function errorText(error: unknown) {
  if (error instanceof BrowserApiError && (error.status === 401 || error.status === 403)) return "مجوز مشاهده گزارش مالی برای حساب شما فعال نیست.";
  if (error instanceof BrowserApiError && error.status === 0) return "ارتباط با سرور برقرار نشد.";
  return "دریافت گزارش مالی انجام نشد. بازه تاریخ را بررسی کنید.";
}

export default function AdminFinancePage() {
  const params = useParams<{ locale: string }>();
  const locale = params.locale || "fa";
  const [report, setReport] = useState<Report | null>(null);
  const [period, setPeriod] = useState<Period>("daily");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState("");

  const fetchReport = useCallback(async (start?: string, end?: string) => {
    const query = new URLSearchParams();
    if (start && end) {
      query.set("start_date", start);
      query.set("end_date", end);
    }
    const suffix = query.toString();
    return apiRequest<Report>("GET", "/api/admin/finance/report/" + (suffix ? "?" + suffix : ""));
  }, []);

  const load = useCallback(async (start?: string, end?: string) => {
    setLoading(true);
    setError("");
    try {
      setReport(await fetchReport(start, end));
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setLoading(false);
      setComparing(false);
    }
  }, [fetchReport]);

  useEffect(() => {
    let active = true;
    void fetchReport().then((data) => {
      if (active) setReport(data);
    }).catch((cause) => {
      if (active) setError(errorText(cause));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [fetchReport]);

  const points = useMemo(() => report?.series[period] ?? [], [report, period]);
  const maxRevenue = Math.max(1, ...points.map((point) => Number(point.revenue)));

  async function compare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!startDate || !endDate) {
      setError("برای مقایسه، تاریخ شروع و پایان را انتخاب کنید.");
      return;
    }
    setComparing(true);
    await load(startDate, endDate);
  }

  return (
    <main dir="rtl" className="mx-auto w-full max-w-7xl px-4 py-8 sm:py-10 admin-workspace">
      <div className="mb-7">
        <Link href={`/${locale}/admin-panel`} className="text-sm text-muted-foreground hover:text-foreground">← بازگشت به پنل مدیریت</Link>
        <h1 className="mt-3 text-2xl font-bold sm:text-3xl">گزارش مالی و فروش</h1>
        <p className="mt-2 text-sm text-muted-foreground">مجموع مبالغ سفارش‌هایی که پرداخت آن‌ها در سرور تأیید شده است.</p>
      </div>

      {error && <p role="alert" className="mb-4 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm">{error}</p>}
      {loading && !report ? <p className="rounded-2xl border border-border p-10 text-center text-sm text-muted-foreground">در حال محاسبه گزارش…</p> : report && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {([
              ["امروز", report.totals.today],
              ["این هفته", report.totals.week],
              ["این ماه", report.totals.month],
              ["امسال", report.totals.year],
            ] as const).map(([label, value]) => (
              <article key={label} className="rounded-2xl border border-border bg-card p-5">
                <p className="text-sm text-muted-foreground">فروش {label}</p>
                <strong className="mt-3 block text-xl tabular-nums">{money(value)}</strong>
              </article>
            ))}
          </section>

          <section className="mt-6 rounded-2xl border border-border bg-card p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="font-bold">روند فروش</h2><p className="mt-1 text-xs text-muted-foreground">مبالغ به تومان، بر اساس زمان محلی سرور ({report.timezone})</p></div>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(labels) as Period[]).map((key) => (
                  <button key={key} type="button" aria-pressed={period === key} onClick={() => setPeriod(key)} className={period === key ? primaryClass : inputClass}>{labels[key]}</button>
                ))}
              </div>
            </div>
            {points.length === 0 ? <p className="py-12 text-center text-sm text-muted-foreground">در این بازه فروش تأییدشده‌ای ثبت نشده است.</p> : (
              <div className="mt-6 flex h-64 items-end gap-2 overflow-x-auto border-b border-border pb-2">
                {points.map((point) => {
                  const value = Number(point.revenue);
                  const height = Math.max(2, value / maxRevenue * 100);
                  return (
                    <div key={point.date} className="flex h-full min-w-8 flex-1 flex-col items-center justify-end gap-2" title={`${point.date}: ${money(point.revenue)} · ${point.orders} سفارش`}>
                      <span className="text-[10px] text-muted-foreground">{value ? value.toLocaleString("fa-IR") : "۰"}</span>
                      <div className="w-full rounded-t-md bg-primary/75" style={{ height: `${height}%` }} />
                      <span className="max-w-16 truncate text-[10px] text-muted-foreground" dir="ltr">{point.date}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(280px,.8fr)]">
            <article className="rounded-2xl border border-border bg-card p-5 sm:p-6">
              <h2 className="font-bold">مقایسه درآمد دو بازه</h2>
              <form onSubmit={compare} className="mt-4 flex flex-wrap items-end gap-3">
                <label className="text-xs text-muted-foreground">از تاریخ<input type="date" required value={startDate} onChange={(event) => setStartDate(event.target.value)} className={inputClass + " mt-1 block"} /></label>
                <label className="text-xs text-muted-foreground">تا تاریخ<input type="date" required min={startDate || undefined} value={endDate} onChange={(event) => setEndDate(event.target.value)} className={inputClass + " mt-1 block"} /></label>
                <button type="submit" disabled={loading || comparing} className={primaryClass}>{comparing ? "در حال مقایسه…" : "مقایسه درآمد"}</button>
              </form>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-muted/50 p-4"><p className="text-xs text-muted-foreground">درآمد بازه انتخابی</p><strong className="mt-2 block">{money(report.comparison.current_revenue)}</strong><p className="mt-1 text-xs text-muted-foreground">{report.comparison.start_date} تا {report.comparison.end_date}</p></div>
                <div className="rounded-xl bg-muted/50 p-4"><p className="text-xs text-muted-foreground">درآمد بازه قبلی هم‌اندازه</p><strong className="mt-2 block">{money(report.comparison.previous_revenue)}</strong><p className="mt-1 text-xs text-muted-foreground">{report.comparison.previous_start_date} تا {report.comparison.previous_end_date}</p></div>
              </div>
              <p className="mt-3 text-sm">اختلاف: <strong>{money(report.comparison.difference)}</strong> {report.comparison.change_percent !== null && <span className="text-muted-foreground">({Number(report.comparison.change_percent).toLocaleString("fa-IR")}٪)</span>}</p>
            </article>
            <article className="rounded-2xl border border-border bg-card p-5 sm:p-6">
              <h2 className="font-bold">پرفروش‌ترین محصول این ماه</h2>
              {report.best_seller ? (
                <>
                  <strong className="mt-4 block text-lg">{report.best_seller.product_name}</strong>
                  <p className="mt-2 text-sm text-muted-foreground">{report.best_seller.quantity.toLocaleString("fa-IR")} عدد فروخته‌شده</p>
                  <p className="mt-2 font-semibold">{money(report.best_seller.revenue)}</p>
                </>
              ) : <p className="mt-4 text-sm text-muted-foreground">در ماه جاری فروش ثبت نشده است.</p>}
            </article>
          </section>
          <p className="mt-5 text-xs leading-6 text-muted-foreground">{report.revenue_basis} این گزارش درآمد ناخالص پرداخت‌های تأییدشده است؛ چون مدل فعلی بازپرداخت مستقل ندارد، نباید آن را سود خالص یا درآمد پس از بازپرداخت تلقی کرد.</p>
        </>
      )}
    </main>
  );
}
