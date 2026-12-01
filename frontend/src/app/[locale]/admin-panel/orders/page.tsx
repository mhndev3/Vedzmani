"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { apiRequest, BrowserApiError } from "@/lib/browser-api";

type OrderItem = {
  id: number;
  variant_size_id: number;
  product_name: string;
  color_name: string;
  size_label: string;
  sku: string;
  unit_price: string;
  quantity: number;
  subtotal: string;
};
type Order = {
  id: number;
  status: string;
  payment_status: string;
  customer_phone: string;
  customer_account_id: number;
  recipient_name: string;
  recipient_first_name: string;
  recipient_last_name: string;
  national_code: string;
  province: string;
  city: string;
  address: string;
  postal_code: string;
  pii_hidden: boolean;
  total: string;
  created_at: string;
  updated_at: string;
  shipping_provider: string;
  shipping_payment: string;
  status_history: { previous_status: string; new_status: string; changed_by_label: string; note: string; created_at: string }[];
  items: OrderItem[];
};
type Page = { count: number; next: string | null; previous: string | null; results: Order[] };

const inputClass = "rounded-xl border border-border bg-background px-3 py-2.5 text-sm";
const buttonClass = "rounded-xl border border-border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50";
const dateFormat = new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" });
const money = (value: string) => Number(value).toLocaleString("fa-IR") + " تومان";
const orderStatus: Record<string, string> = { pending: "در انتظار پرداخت", under_review: "درحال بررسی", confirmed: "تأیید شده", shipping: "درحال ارسال", shipped: "ارسال شده" };
const fulfillmentStatuses = [
  { value: "under_review", label: "درحال بررسی" },
  { value: "confirmed", label: "تأیید شده" },
  { value: "shipping", label: "درحال ارسال" },
  { value: "shipped", label: "ارسال شده" },
];
const paymentStatus: Record<string, string> = { unpaid: "پرداخت‌نشده", paid: "پرداخت‌شده", failed: "ناموفق" };

function errorText(error: unknown) {
  if (error instanceof BrowserApiError && error.status === 403) return "مجوز مشاهده سفارش‌ها برای حساب شما فعال نیست.";
  if (error instanceof BrowserApiError && error.status === 401) return "نشست ورود منقضی شده است. دوباره وارد حساب مدیریت شوید.";
  return "دریافت اطلاعات سفارش‌ها با خطا مواجه شد.";
}

export default function AdminOrdersPage() {
  const params = useParams<{ locale: string }>();
  const locale = params.locale || "fa";
  const [rows, setRows] = useState<Order[]>([]);
  const [selected, setSelected] = useState<Order | null>(null);
  const [count, setCount] = useState(0);
  const [next, setNext] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [statusDraft, setStatusDraft] = useState<{ orderId: number; status: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (url?: string) => {
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams();
      if (search.trim()) query.set("search", search.trim());
      if (status) query.set("status", status);
      const target = url ?? "/api/admin/orders/?" + query.toString();
      const data = await apiRequest<Page>("GET", target);
      setRows(data.results);
      setCount(data.count);
      setNext(data.next);
      setSelected((current) => current ? data.results.find((row) => row.id === current.id) ?? null : null);
    } catch (cause) {
      setError(errorText(cause));
      setRows([]);
      setCount(0);
      setNext(null);
    } finally {
      setLoading(false);
    }
  }, [search, status]);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  const selectedStatusDraft = selected && statusDraft?.orderId === selected.id
    ? statusDraft.status
    : selected?.status ?? "";

  async function updateOrderStatus() {
    if (!selected) return;
    const target = selectedStatusDraft;
    if (!target || target === selected.status) return;
    setSavingStatus(true);
    setError("");
    try {
      await apiRequest("POST", `/api/admin/orders/${selected.id}/status/`, {
        status: target,
        note: statusNote.trim(),
      });
      setStatusNote("");
      setStatusDraft(null);
      await load();
      const refreshed = await apiRequest<Order>("GET", `/api/admin/orders/${selected.id}/`);
      setSelected(refreshed);
      setStatusDraft(null);
    } catch (cause) {
      setError(cause instanceof BrowserApiError && cause.status === 400
        ? "وضعیت انتخاب‌شده معتبر نیست."
        : errorText(cause));
    } finally {
      setSavingStatus(false);
    }
  }

  async function openOrder(order: Order) {
    setSelected(order);
    setStatusDraft(null);
    setStatusNote("");
    try {
      const detail = await apiRequest<Order>("GET", `/api/admin/orders/${order.id}/`);
      setSelected(detail);
      setStatusDraft(null);
    } catch (cause) {
      setError(errorText(cause));
    }
  }

  return (
    <main dir="rtl" className="mx-auto w-full max-w-7xl px-4 py-8 sm:py-10 admin-workspace">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href={`/${locale}/admin-panel`} className="text-sm text-muted-foreground hover:text-foreground">← بازگشت به پنل مدیریت</Link>
          <h1 className="mt-3 text-2xl font-bold sm:text-3xl">مدیریت سفارش‌ها</h1>
          <p className="mt-2 text-sm text-muted-foreground">فقط سفارش‌های پرداخت‌شده، اطلاعات گیرنده و مراحل آماده‌سازی و ارسال</p>
        </div>
        <div className="text-sm text-muted-foreground">{count.toLocaleString("fa-IR")} سفارش</div>
      </div>

      <section className="mb-5 grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-[minmax(220px,1fr)_180px_auto]">
        <input className={inputClass} value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void load(); }} placeholder="جست‌وجو با شماره سفارش، نام کالا یا SKU" />
        <select className={inputClass} value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">همه وضعیت‌ها</option><option value="under_review">درحال بررسی</option><option value="confirmed">تأیید شده</option><option value="shipping">درحال ارسال</option><option value="shipped">ارسال شده</option>
        </select>
        <button type="button" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground" onClick={() => void load()}>اعمال فیلتر</button>
      </section>

      {error && <div role="alert" className="mb-4 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm">{error}</div>}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(340px,.9fr)]">
        <section className="overflow-hidden rounded-2xl border border-border bg-card">
          <div className="border-b border-border px-4 py-3 font-semibold">فهرست سفارش‌ها</div>
          {loading ? <p className="p-8 text-center text-sm text-muted-foreground">در حال دریافت سفارش‌ها…</p> :
            rows.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">سفارشی برای نمایش وجود ندارد.</p> : (
              <div className="divide-y divide-border">
                {rows.map((order) => (
                  <button key={order.id} type="button" onClick={() => void openOrder(order)} className={`block w-full p-4 text-right transition hover:bg-muted/60 ${selected?.id === order.id ? "bg-muted" : ""}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong>سفارش #{order.id.toLocaleString("fa-IR")}</strong>
                      <span className="text-xs text-muted-foreground">{dateFormat.format(new Date(order.created_at))}</span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="text-muted-foreground" dir="ltr">{order.customer_phone}</span>
                      <strong>{money(order.total)}</strong>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2 text-xs">
                      <span className="rounded-full bg-muted px-2.5 py-1">{orderStatus[order.status] ?? order.status}</span>
                      <span className="rounded-full bg-muted px-2.5 py-1">{paymentStatus[order.payment_status] ?? order.payment_status}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          {next && <div className="border-t border-border p-3"><button type="button" className={buttonClass} onClick={() => { const url = new URL(next, window.location.origin); void load(url.pathname + url.search); }}>صفحه بعد</button></div>}
        </section>

        <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
          {!selected ? <div className="py-10 text-center text-sm text-muted-foreground">برای مشاهده جزئیات، یک سفارش را انتخاب کنید.</div> : (
            <>
              <div className="flex items-center justify-between gap-3 border-b border-border pb-4">
                <div><p className="text-xs text-muted-foreground">جزئیات سفارش</p><h2 className="mt-1 text-xl font-bold">#{selected.id.toLocaleString("fa-IR")}</h2></div>
                <strong>{money(selected.total)}</strong>
              </div>
              <div className="space-y-2 border-b border-border py-4 text-sm">
                <p>وضعیت سفارش: <strong>{orderStatus[selected.status] ?? selected.status}</strong></p>
                <p>وضعیت پرداخت: <strong>پرداخت‌شده</strong></p>
                <p>روش ارسال: <strong>{selected.shipping_provider === "tipax" ? "تیپاکس" : selected.shipping_provider}</strong> · {selected.shipping_payment === "collect_on_delivery" ? "پس‌کرایه" : selected.shipping_payment}</p>
                <p>شناسه حساب مشتری: <span dir="ltr">#{selected.customer_account_id}</span></p>
                <p>تلفن: <span dir="ltr">{selected.customer_phone}</span></p>
                {selected.pii_hidden ? <p className="rounded-lg bg-muted p-3 text-xs leading-6 text-muted-foreground">اطلاعات گیرنده و نشانی برای حساب شما مخفی است. برای مشاهده آن‌ها مجوز orders.view_order_pii لازم است.</p> : (
                  <div className="rounded-lg bg-muted p-3 leading-7">
                    <p>گیرنده: {selected.recipient_name}</p>
                    <p>نام: {selected.recipient_first_name || "—"} · نام خانوادگی: {selected.recipient_last_name || "—"}</p>
                    <p>کد ملی: <span dir="ltr">{selected.national_code || "ثبت نشده"}</span></p>
                    <p>استان و شهر: {selected.province}، {selected.city}</p>
                    <p>نشانی: {selected.address}</p><p>کد پستی: <span dir="ltr">{selected.postal_code}</span></p>
                  </div>
                )}
                <p className="text-xs text-muted-foreground">ثبت: {dateFormat.format(new Date(selected.created_at))}</p>
              </div>
              <div className="my-4 rounded-xl border border-primary/30 bg-primary/5 p-3">
                <label className="block text-xs text-muted-foreground">وضعیت سفارش
                  <select className={inputClass + " mt-1 w-full"} value={selectedStatusDraft} onChange={event => setStatusDraft({ orderId: selected.id, status: event.target.value })}>
                    {fulfillmentStatuses.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </label>
                <label className="mt-3 block text-xs text-muted-foreground">یادداشت داخلی (اختیاری)
                  <input className={inputClass + " mt-1 w-full"} value={statusNote} onChange={event => setStatusNote(event.target.value)} maxLength={200} placeholder="مثلاً اصلاح وضعیت پس از تماس با مشتری" />
                </label>
                <button type="button" className="mt-3 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50" disabled={savingStatus || !selectedStatusDraft || selectedStatusDraft === selected.status} onClick={() => void updateOrderStatus()}>
                  {savingStatus ? "در حال ثبت…" : "ذخیره وضعیت"}
                </button>
                <p className="mt-2 text-xs text-muted-foreground">وضعیت سفارش قابل اصلاح است؛ تمام تغییرها با نام مدیر و یادداشت در سابقه ثبت می‌شوند.</p>
              </div>
              {selected.status_history?.length > 0 && (
                <section className="my-4 border-t border-border pt-3">
                  <h3 className="mb-2 font-semibold">سابقه وضعیت سفارش</h3>
                  <ol className="space-y-2 text-xs text-muted-foreground">
                    {selected.status_history.map((event, index) => (
                      <li key={index} className="rounded-lg bg-muted/50 p-2">
                        {orderStatus[event.previous_status] ?? event.previous_status} ← {orderStatus[event.new_status] ?? event.new_status}
                        <span className="block mt-1">{event.changed_by_label} · {dateFormat.format(new Date(event.created_at))}</span>
                        {event.note && <span className="block mt-1">{event.note}</span>}
                      </li>
                    ))}
                  </ol>
                </section>
              )}
              <h3 className="py-3 font-semibold">اقلام سفارش</h3>
              <div className="space-y-3">
                {selected.items.map((item) => (
                  <article key={item.id} className="rounded-xl border border-border p-3 text-sm">
                    <div className="flex justify-between gap-3"><strong>{item.product_name}</strong><span className="text-xs text-muted-foreground">{item.quantity.toLocaleString("fa-IR")} عدد</span></div>
                    <p className="mt-1 text-xs text-muted-foreground">{item.color_name} · {item.size_label} · <span dir="ltr">{item.sku}</span></p>
                    <div className="mt-2 flex justify-between gap-3"><span>{money(item.unit_price)}</span><strong>{money(item.subtotal)}</strong></div>
                  </article>
                ))}
              </div>
              <p className="mt-4 text-xs leading-6 text-muted-foreground">هزینه ارسال تیپاکس به‌صورت پس‌کرایه توسط شرکت حمل دریافت می‌شود و در مبلغ پرداخت آنلاین این سفارش نیست.</p>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
