"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/browser-api";
import { formatCurrency } from "@/lib/format";

type Item = {
  id: number;
  product_name: string;
  color_name: string;
  size_label: string;
  sku: string;
  quantity: number;
  subtotal: string;
};
type Order = {
  id: number;
  status: string;
  payment_status: string;
  customer_phone: string;
  recipient_name: string;
  recipient_first_name: string;
  recipient_last_name: string;
  national_code: string;
  province: string;
  city: string;
  address: string;
  postal_code: string;
  total: string;
  created_at: string;
  items: Item[];
};

const statusLabels: Record<string, string> = {
  under_review: "درحال بررسی",
  confirmed: "تأیید شده",
  shipping: "درحال ارسال",
  shipped: "ارسال شده",
};

export function OrderHistory() {
  const [rows, setRows] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    apiRequest<Order[]>("GET", "/api/orders/")
      .then((data) => {
        if (live) setRows(data.filter((order) => order.payment_status === "paid"));
      })
      .catch(() => {
        if (live) setFailed(true);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => { live = false; };
  }, []);

  return (
    <section dir="rtl" aria-labelledby="purchase-history-title">
      <div className="mb-5">
        <h2 id="purchase-history-title" className="text-lg font-bold">تاریخچه خرید</h2>
        <p className="mt-1 text-sm text-muted-foreground">وضعیت سفارش‌های پرداخت‌شده را از این قسمت پیگیری کنید.</p>
      </div>
      {loading ? (
        <p className="py-8 text-center text-sm text-muted-foreground">در حال بارگذاری سفارش‌ها…</p>
      ) : failed ? (
        <p role="alert" className="rounded-xl border border-border p-5 text-sm text-muted-foreground">بارگذاری تاریخچه خرید انجام نشد. دوباره تلاش کنید.</p>
      ) : rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border bg-muted/30 px-4 py-10 text-center text-sm text-muted-foreground">هنوز سفارش پرداخت‌شده‌ای برای حساب شما ثبت نشده است.</p>
      ) : (
        <ul className="grid gap-4">
          {rows.map((order) => (
            <li key={order.id} className="rounded-xl border border-border p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
                <div>
                  <p className="font-semibold">سفارش شماره {order.id.toLocaleString("fa-IR")}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {new Intl.DateTimeFormat("fa-IR", { dateStyle: "long", timeStyle: "short" }).format(new Date(order.created_at))}
                  </p>
                </div>
                <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold">
                  {statusLabels[order.status] ?? "درحال بررسی"}
                </span>
              </div>
              <ol aria-label="مراحل آماده‌سازی و ارسال" className="my-4 grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-4">
                {(["under_review", "confirmed", "shipping", "shipped"] as const).map((stage, index) => {
                  const activeIndex = ["under_review", "confirmed", "shipping", "shipped"].indexOf(order.status);
                  const reached = activeIndex >= index;
                  return (
                    <li key={stage} className={`rounded-lg border px-2 py-2 ${reached ? "border-primary/50 bg-primary/5 font-semibold text-foreground" : "border-border text-muted-foreground"}`}>
                      <span className="block text-[10px]">{index + 1}</span>
                      {statusLabels[stage]}
                    </li>
                  );
                })}
              </ol>
              <ul className="divide-y divide-border">
                {order.items.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium">{item.product_name}</p>
                      <p className="mt-1 text-xs text-muted-foreground">رنگ: {item.color_name} · سایز: {item.size_label} · تعداد: {item.quantity.toLocaleString("fa-IR")}</p>
                    </div>
                    <span className="shrink-0">{formatCurrency(item.subtotal, "fa")}</span>
                  </li>
                ))}
              </ul>
              <div className="grid gap-2 border-t border-border pt-3 text-sm sm:grid-cols-2">
                <p><span className="text-muted-foreground">گیرنده: </span>{order.recipient_name || "ثبت نشده"}</p>
                <p><span className="text-muted-foreground">نام و نام خانوادگی: </span>{[order.recipient_first_name, order.recipient_last_name].filter(Boolean).join(" ") || "ثبت نشده"}</p>
                {order.national_code && <p><span className="text-muted-foreground">کد ملی: </span><bdi dir="ltr">{order.national_code}</bdi></p>}
                <p><span className="text-muted-foreground">شماره تماس: </span><bdi dir="ltr">{order.customer_phone}</bdi></p>
                <p className="sm:col-span-2"><span className="text-muted-foreground">نشانی ارسال: </span>{[order.province, order.city, order.address, order.postal_code].filter(Boolean).join("، ") || "ثبت نشده"}</p>
              </div>
              <div className="mt-3 flex justify-between border-t border-border pt-3 text-sm font-semibold">
                <span>مبلغ پرداخت‌شده</span>
                <span>{formatCurrency(order.total, "fa")}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
