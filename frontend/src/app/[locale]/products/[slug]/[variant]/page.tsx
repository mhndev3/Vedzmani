import { notFound, redirect } from "next/navigation";
import { isLocale } from "@/i18n/config";

type Props = {
  params: Promise<{ locale: string; slug: string; variant: string }>;
};

/** Keep old variant URLs working, but use one canonical product-detail route and URL state. */
export default async function VariantProductPage({ params }: Props) {
  const { locale, slug, variant } = await params;
  if (!isLocale(locale)) notFound();
  redirect(`/${locale}/products/${encodeURIComponent(slug)}?color=${encodeURIComponent(variant)}`);
}
