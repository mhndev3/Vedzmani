import type { Locale } from "@/i18n/config";

type Strings<T> = { [K in keyof T]: T[K] extends string ? string : Strings<T[K]> };

const fa = {
  title: "تکمیل خرید",
  intro: "اطلاعات تحویل را ثبت کنید، سفارش را بازبینی کنید و روش پرداخت را انتخاب کنید.",
  loading: "در حال بارگذاری صفحه تکمیل خرید…",
  unavailable: {
    title: "سبد خرید در حال حاضر قابل انتقال نیست",
    body: "ممکن است یک کالا ناموجود شده یا موجودی آن تغییر کرده باشد. سبد خرید را بررسی کنید و دوباره تلاش کنید.",
    retry: "بررسی دوباره",
    backToCart: "بازگشت به سبد خرید",
  },
  signIn: {
    title: "برای ادامه وارد شوید یا حساب بسازید",
    body: "با شماره موبایل خود ادامه دهید. اگر حسابی نداشته باشید، پس از تأیید شماره برایتان ایجاد می‌شود.",
  },
  empty: {
    title: "سبد خرید شما خالی است",
    body: "پیش از تکمیل خرید، محصولاتی به سبد خرید اضافه کنید.",
    browse: "مشاهده محصولات",
  },
  summary: {
    title: "خلاصه خرید",
    quantity: "تعداد: {quantity}",
    itemsTotal: "جمع کالاها",
    shippingNote: "روش ارسال: تیپاکس. کرایه ارسال پس‌کرایه است و هنگام تحویل مستقیماً به تیپاکس پرداخت می‌شود.",
    unavailableLine: "این کالا دیگر موجود نیست",
    insufficientLine: "موجودی این کالا کافی نیست",
    issues: "برخی اقلام نیاز به بررسی دارند. امکان ادامه ثبت سفارش تا رفع مشکل وجود ندارد.",
  },
  form: {
    title: "اطلاعات تحویل",
    recipient_name: "نام گیرنده",
    province: "استان",
    city: "شهر",
    address: "نشانی کامل",
    postal_code: "کد پستی",
    postalHint: "۱۰ رقم",
    phoneNote: "شماره تماس ثبت‌شده در حساب شما: {phone}",
  },
  disabledNote: "پس از ثبت اطلاعات، جزئیات سفارش و مبلغ نهایی را پیش از پرداخت بررسی می‌کنید.",
  actions: {
    submit: "ثبت اطلاعات و ادامه",
    submitting: "در حال ثبت سفارش…",
    pay: "ادامه به پرداخت",
    paying: "در حال اتصال به درگاه…",
    sep: "پرداخت با درگاه سامان (SEP)",
    torobpay: "پرداخت با ترب‌پی",
    retry: "تلاش دوباره",
    back: "بازگشت به سبد خرید",
  },
  review: {
    title: "بازبینی سفارش",
    order: "شماره سفارش: {id}",
    recipient: "گیرنده",
    postalCode: "کد پستی",
    shipping: "ارسال با تیپاکس",
    shippingPayment: "کرایه تیپاکس در مبلغ پرداخت آنلاین محاسبه نشده و هنگام تحویل مستقیماً به تیپاکس پرداخت می‌شود.",
    payable: "مبلغ قابل پرداخت آنلاین",
    paymentMethod: "روش پرداخت",
    created: "سفارش ثبت شد. پیش از پرداخت، اطلاعات زیر را بررسی کنید.",
  },
  errors: {
    required: "تکمیل این فیلد الزامی است.",
    too_long: "متن واردشده بیش از حد مجاز است.",
    invalid_postal_code: "کد پستی باید ۱۰ رقم باشد.",
    invalid_characters: "این فیلد شامل نویسه غیرمجاز است.",
    invalid: "مقدار واردشده معتبر نیست.",
    cart_issues: "ابتدا مشکلات موجودی سبد خرید را برطرف کنید.",
    order_failed: "ثبت سفارش انجام نشد. اطلاعات را بررسی و دوباره تلاش کنید.",
    outcome_unknown: "پاسخ ثبت سفارش دریافت نشد. ممکن است سفارش ثبت شده باشد؛ دوباره ثبت نکنید تا از ایجاد سفارش تکراری جلوگیری شود. برای بررسی وضعیت با پشتیبانی تماس بگیرید.",
    payment_failed: "اتصال به درگاه پرداخت انجام نشد. سفارش شما ثبت شده و می‌توانید دوباره برای پرداخت تلاش کنید.",
    torobpay_ineligible: "این سفارش در حال حاضر شرایط پرداخت با ترب‌پی را ندارد.",
    payment_disabled: "پرداخت آنلاین در حال حاضر فعال نیست.",
    unavailable: "ارتباط با سرور برقرار نشد. دوباره تلاش کنید.",
  },
};

export type CheckoutDictionary = Strings<typeof fa>;
export function getCheckoutDictionary(_locale: Locale): CheckoutDictionary { return fa; }
export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? ""));
}
