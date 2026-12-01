"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState, type ReactNode, type FormEvent } from "react";
import { SignInLink } from "@/components/auth/SignInLink";
import type { Locale } from "@/i18n/config";
import type { CheckoutDictionary } from "@/i18n/dictionaries/checkout";
import { fill } from "@/i18n/dictionaries/checkout";
import { formatCurrency } from "@/lib/format";
import { apiGet, apiPostJson, type ApiResult } from "@/lib/checkout/api";
import {
  EMPTY_DELIVERY,
  type Cart,
  type DeliveryField,
  type DeliveryValues,
  type FieldErrors,
  type Me,
  type Order,
  validateDelivery,
  fieldErrorFromServerCode,
  isConfirmedOrder,
} from "@/lib/checkout/model";
import { clearGuestCart, guestCartMergePayload } from "@/lib/guest-cart";

type Phase =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "signin" }
  | { kind: "empty" }
  | { kind: "ready"; cart: Cart };

type PaymentMethod = "sep" | "torobpay";
type Eligibility = "checking" | "eligible" | "ineligible" | "unavailable";

async function fetchSnapshot(): Promise<{ phase: Phase; me: Me | null }> {
  const meRes = await apiGet<Me>("/api/auth/me/");
  if (!meRes.ok) {
    const anonymous = meRes.kind === "http" && meRes.status === 401;
    return { phase: { kind: anonymous ? "signin" : "unavailable" }, me: null };
  }

  const guestPayload = guestCartMergePayload();
  if (guestPayload) {
    const merge = await apiPostJson<Cart>("/api/cart/merge-guest/", guestPayload);
    if (!merge.ok) {
      const anonymous = merge.kind === "http" && merge.status === 401;
      return { phase: { kind: anonymous ? "signin" : "unavailable" }, me: meRes.data };
    }
    clearGuestCart(merge.data.item_count);
    return {
      phase: merge.data.items.length ? { kind: "ready", cart: merge.data } : { kind: "empty" },
      me: meRes.data,
    };
  }

  const cartRes = await apiGet<Cart>("/api/cart/");
  if (!cartRes.ok) {
    const anonymous = cartRes.kind === "http" && cartRes.status === 401;
    return { phase: { kind: anonymous ? "signin" : "unavailable" }, me: meRes.data };
  }
  return {
    phase: cartRes.data.items.length ? { kind: "ready", cart: cartRes.data } : { kind: "empty" },
    me: meRes.data,
  };
}

const inputClass = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground";
const secondaryButton = "inline-flex items-center justify-center rounded-lg border border-border px-4 py-2.5 text-sm hover:bg-muted";
const primaryButton = "inline-flex items-center justify-center rounded-lg bg-foreground px-5 py-3 text-sm font-semibold text-background disabled:cursor-not-allowed disabled:opacity-50";

function apiMessage<T>(result: Extract<ApiResult<T>, { ok: false }>, t: CheckoutDictionary): string {
  if (result.kind === "network") return t.errors.unavailable;
  if (result.code === "payment_disabled" || result.code === "orders_disabled") return t.errors.payment_disabled;
  if (result.code === "not_eligible" || result.code === "torobpay_not_eligible") return t.errors.torobpay_ineligible;
  return t.errors.order_failed;
}

export function CheckoutForm({ locale, t }: { locale: Locale; t: CheckoutDictionary }) {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [me, setMe] = useState<Me | null>(null);
  const [values, setValues] = useState<DeliveryValues>(EMPTY_DELIVERY);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [order, setOrder] = useState<Order | null>(null);
  const [eligibility, setEligibility] = useState<Eligibility>("checking");
  const [method, setMethod] = useState<PaymentMethod>("sep");
  const [busy, setBusy] = useState(false);
  const [creationUnknown, setCreationUnknown] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    fetchSnapshot().then((snapshot) => {
      if (!active) return;
      setMe(snapshot.me);
      setPhase(snapshot.phase);
    }).catch(() => {
      if (active) setPhase({ kind: "unavailable" });
    });
    return () => { active = false; };
  }, []);

  async function recheck() {
    setPhase({ kind: "loading" });
    try {
      const snapshot = await fetchSnapshot();
      setMe(snapshot.me);
      setPhase(snapshot.phase);
    } catch {
      setPhase({ kind: "unavailable" });
    }
  }

  function setValue(field: DeliveryField, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || creationUnknown || phase.kind !== "ready") return;

    const validation = validateDelivery(values);
    setFieldErrors(validation);
    if (Object.keys(validation).length) {
      setMessage(t.errors.invalid);
      return;
    }
    if (phase.cart.has_issues) {
      setMessage(t.errors.cart_issues);
      return;
    }

    setBusy(true);
    setMessage("");

    const result = await apiPostJson<unknown>("/api/orders/", {
      recipient_name: values.recipient_name.trim(),
      province: values.province.trim(),
      city: values.city.trim(),
      address: values.address.trim(),
      postal_code: values.postal_code.trim(),
    });

    if (!result.ok) {
      if (result.kind === "network") {
        setCreationUnknown(true);
        setMessage(t.errors.outcome_unknown);
      } else {
        const mapped: FieldErrors = {};
        for (const field of Object.keys(EMPTY_DELIVERY) as DeliveryField[]) {
          const serverErrors = result.details?.[field];
          if (serverErrors?.[0]) {
            mapped[field] = fieldErrorFromServerCode(serverErrors[0].code);
          }
        }
        setFieldErrors(mapped);
        setMessage(Object.keys(mapped).length ? t.errors.invalid : apiMessage(result, t));
      }
      setBusy(false);
      return;
    }

    if (!isConfirmedOrder(result.data)) {
      setCreationUnknown(true);
      setMessage(t.errors.outcome_unknown);
      setBusy(false);
      return;
    }

    const createdOrder = result.data;
    setOrder(createdOrder);
    setEligibility("checking");
    setBusy(false);

    const check = await apiGet<{ eligible: boolean; amount_rial?: number }>(
      `/api/orders/${createdOrder.id}/payment/torobpay/eligibility/`
    );
    setEligibility(check.ok && check.data.eligible ? "eligible" : check.ok ? "ineligible" : "unavailable");
  }

  async function startPayment() {
    if (!order || busy) return;
    if (method === "torobpay" && eligibility !== "eligible") return;

    setBusy(true);
    setMessage("");

    if (method === "sep") {
      const result = await apiPostJson<{ payment_url: string; token: string }>(
        `/api/orders/${order.id}/payment/`, {}
      );
      setBusy(false);
      if (!result.ok) {
        setMessage(apiMessage(result, t));
        return;
      }
      try {
        const target = new URL(result.data.payment_url);
        if (target.protocol !== "https:" || !result.data.token) throw new Error("Invalid gateway response");
        const form = document.createElement("form");
        form.method = "POST";
        form.action = target.toString();
        const token = document.createElement("input");
        token.type = "hidden";
        token.name = "Token";
        token.value = result.data.token;
        form.appendChild(token);
        document.body.appendChild(form);
        form.submit();
      } catch {
        setMessage(t.errors.payment_failed);
      }
      return;
    }

    const result = await apiPostJson<{ payment_url: string }>(
      `/api/orders/${order.id}/payment/torobpay/`, {}
    );
    setBusy(false);
    if (!result.ok) {
      setMessage(apiMessage(result, t));
      return;
    }
    try {
      const target = new URL(result.data.payment_url);
      if (target.protocol !== "https:") throw new Error("Invalid gateway URL");
      window.location.assign(target.toString());
    } catch {
      setMessage(t.errors.payment_failed);
    }
  }

  if (phase.kind === "loading") {
    return <p role="status" className="mt-6 text-muted-foreground">{t.loading}</p>;
  }

  if (phase.kind === "unavailable") {
    return <Notice title={t.unavailable.title} body={t.unavailable.body}>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={recheck} className={secondaryButton}>{t.unavailable.retry}</button>
        <Link href={`/${locale}/cart`} className={secondaryButton}>{t.unavailable.backToCart}</Link>
      </div>
    </Notice>;
  }

  if (phase.kind === "signin") {
    return <Notice title={t.signIn.title} body={t.signIn.body}>
      <SignInLink locale={locale} next={`/${locale}/checkout`} />
    </Notice>;
  }

  if (phase.kind === "empty") {
    return <Notice title={t.empty.title} body={t.empty.body}>
      <Link href={`/${locale}/products`} className={secondaryButton}>{t.empty.browse}</Link>
    </Notice>;
  }

  const cart = phase.cart;

  return (
    <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_20rem]">
      <section className="order-2 grid content-start gap-4 lg:order-1">
        {!order ? (
          <>
            <h2 className="text-xl font-semibold">{t.form.title}</h2>
            {me && <p className="text-sm text-muted-foreground">
              {t.form.phoneNote.split("{phone}")[0]}<bdi dir="ltr">{me.phone}</bdi>
            </p>}
            <form onSubmit={submitOrder} noValidate className="grid gap-4">
              <Field id="checkout-recipient_name" label={t.form.recipient_name} error={fieldErrors.recipient_name ? t.errors[fieldErrors.recipient_name] : undefined}>
                <input id="checkout-recipient_name" name="recipient_name" autoComplete="name" value={values.recipient_name}
                  onChange={(e) => setValue("recipient_name", e.target.value)} className={inputClass} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="checkout-province" label={t.form.province} error={fieldErrors.province ? t.errors[fieldErrors.province] : undefined}>
                  <input id="checkout-province" name="province" autoComplete="address-level1" value={values.province}
                    onChange={(e) => setValue("province", e.target.value)} className={inputClass} />
                </Field>
                <Field id="checkout-city" label={t.form.city} error={fieldErrors.city ? t.errors[fieldErrors.city] : undefined}>
                  <input id="checkout-city" name="city" autoComplete="address-level2" value={values.city}
                    onChange={(e) => setValue("city", e.target.value)} className={inputClass} />
                </Field>
              </div>
              <Field id="checkout-address" label={t.form.address} error={fieldErrors.address ? t.errors[fieldErrors.address] : undefined}>
                <textarea id="checkout-address" name="address" autoComplete="street-address" rows={3} value={values.address}
                  onChange={(e) => setValue("address", e.target.value)} className={inputClass} />
              </Field>
              <Field id="checkout-postal_code" label={t.form.postal_code} hint={t.form.postalHint} error={fieldErrors.postal_code ? t.errors[fieldErrors.postal_code] : undefined}>
                <input id="checkout-postal_code" name="postal_code" autoComplete="postal-code" inputMode="numeric" dir="ltr"
                  value={values.postal_code} onChange={(e) => setValue("postal_code", e.target.value)}
                  className={`${inputClass} text-start`} />
              </Field>
              {message && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{message}</p>}
              <button type="submit" disabled={busy || cart.has_issues || creationUnknown} className={primaryButton}>
                {busy ? t.actions.submitting : t.actions.submit}
              </button>
            </form>
          </>
        ) : (
          <>
            <h2 className="text-xl font-semibold">{t.review.title}</h2>
            <p className="text-sm text-muted-foreground">{t.review.created}</p>
            <p className="text-sm">{fill(t.review.order, { id: order.id })}</p>
            <div className="rounded-lg border border-border p-4">
              <p className="font-medium">{t.review.recipient}: {order.recipient_name}</p>
              <p className="mt-1 text-sm">{order.province}، {order.city}</p>
              <p className="mt-1 text-sm">{order.address}</p>
              <p className="mt-1 text-sm">{t.review.postalCode}: <bdi dir="ltr">{order.postal_code}</bdi></p>
              <p className="mt-4 font-medium">{t.review.shipping}</p>
              <p className="mt-1 text-sm text-muted-foreground">{t.review.shippingPayment}</p>
            </div>
            <div className="grid gap-3">
              <h3 className="font-semibold">{t.review.paymentMethod}</h3>
              <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-border p-3">
                <input type="radio" name="payment-method" checked={method === "sep"} onChange={() => setMethod("sep")} />
                <Image
                  src="/images/payments/sep.jpg"
                  alt="SEP"
                  width={52}
                  height={32}
                  unoptimized
                  className="h-8 w-[52px] shrink-0 object-contain"
                />
                <span>{t.actions.sep}</span>
              </label>
              <label className={`flex items-center gap-3 rounded-lg border border-border p-3 ${eligibility === "eligible" ? "cursor-pointer" : "cursor-not-allowed opacity-50"}`}>
                <input type="radio" name="payment-method" checked={method === "torobpay"}
                  disabled={eligibility !== "eligible"} onChange={() => setMethod("torobpay")} />
                <Image
                  src="/images/payments/torobpay.jpg"
                  alt="TorobPay"
                  width={60}
                  height={32}
                  unoptimized
                  className="h-8 w-[60px] shrink-0 object-contain"
                />
                <span>{t.actions.torobpay}</span>
              </label>
              {eligibility === "checking" && <p className="text-xs text-muted-foreground">{t.loading}</p>}
              {eligibility === "ineligible" && <p className="text-xs text-muted-foreground">{t.errors.torobpay_ineligible}</p>}
              {eligibility === "unavailable" && <p className="text-xs text-muted-foreground">{t.errors.unavailable}</p>}
            </div>
            <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
              {t.review.payable}: <strong>{formatCurrency(order.total, locale)}</strong>
            </p>
            {message && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{message}</p>}
            <button type="button" onClick={startPayment}
              disabled={busy || (method === "torobpay" && eligibility !== "eligible")} className={primaryButton}>
              {busy ? t.actions.paying : t.actions.pay}
            </button>
            <Link href={`/${locale}/cart`} className={secondaryButton}>{t.actions.back}</Link>
          </>
        )}
      </section>

      <aside aria-labelledby="checkout-summary-title" className="order-1 h-fit rounded-lg border border-border p-4 lg:order-2">
        <h2 id="checkout-summary-title" className="text-lg font-semibold">{t.summary.title}</h2>
        {cart.has_issues && <p role="status" className="mt-3 rounded-lg bg-muted px-3 py-2 text-sm">{t.summary.issues}</p>}
        <ul className="mt-3 divide-y divide-border">
          {(order?.items ?? cart.items).map((item) => (
            <li key={item.id} className="py-3 text-sm">
              <p className="font-medium">{"product" in item ? item.product.name : item.product_name}</p>
              <p className="text-muted-foreground">
                {"color" in item ? `${item.color.name} · ${item.variant_size.label}` : `${item.color_name} · ${item.size_label}`}
              </p>
              <p className="mt-1 flex justify-between gap-2">
                <span>{fill(t.summary.quantity, { quantity: item.quantity })}</span>
                <span>{formatCurrency(item.subtotal, locale)}</span>
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-3 flex justify-between border-t border-border pt-3 font-semibold">
          <span>{t.summary.itemsTotal}</span>
          <span data-testid="cart-total">{formatCurrency(order?.total ?? cart.total, locale)}</span>
        </p>
        <p className="mt-2 text-xs text-muted-foreground">{t.summary.shippingNote}</p>
      </aside>
    </div>
  );
}

function Notice({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  return <section className="mt-6 rounded-lg border border-border p-6">
    <h2 className="text-xl font-semibold">{title}</h2>
    <p className="mt-2 text-muted-foreground">{body}</p>
    <div className="mt-4">{children}</div>
  </section>;
}

function Field({ id, label, hint, error, children }: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return <div className="grid gap-1.5">
    <label htmlFor={id} className="text-sm font-medium">
      {label}{hint && <span className="ms-2 font-normal text-muted-foreground">({hint})</span>}
    </label>
    {children}
    {error && <p role="alert" className="text-xs text-red-700 dark:text-red-400">{error}</p>}
  </div>;
}
