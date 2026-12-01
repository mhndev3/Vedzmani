import { notFound } from "next/navigation";
import { isLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { getHomepageContent } from "@/lib/homepage";
import { HomeCategoryGrid } from "@/components/storefront/HomeCategoryGrid";
import { HomepageHeroSlider } from "@/components/storefront/HomepageHeroSlider";
import { NewestProductsCarousel } from "@/components/storefront/NewestProductsCarousel";
import { AdminStorefrontMode, AdminStorefrontSection } from "@/components/admin/AdminStorefrontMode";

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale);
  const content = await getHomepageContent();

  return (
    <AdminStorefrontMode locale={locale}>
      {content.bannerGroups.length > 0 ? content.bannerGroups.map(group => (
        <HomepageHeroSlider
          key={group.id}
          banners={group.banners}
          locale={locale}
          slideshow={group.is_slideshow}
        />
      )) : (
        <HomepageHeroSlider banners={content.banners.slice(0, 1)} locale={locale} slideshow={false} />
      )}
      <HomeCategoryGrid locale={locale} categories={content.categories} />
      <NewestProductsCarousel
        locale={locale}
        t={t}
        products={content.newestProducts}
        emptyText={t.home.emptySection}
        title={t.home.sections.newestProducts}
      />
      {content.sections.map((section) => (
        section.section_type === "categories" ? (
          <AdminStorefrontSection key={section.id} section={{
            id: section.id,
            position: section.position,
            title: section.title,
            eyebrow: section.eyebrow,
            section_type: section.section_type,
            show_view_all: section.show_view_all,
            view_all_url: section.view_all_url,
            category_ids: section.category_ids,
            product_ids: section.product_ids,
          }}>
            <HomeCategoryGrid
              sectionId={`home-categories-${section.id}`}
              locale={locale}
              categories={section.categories}
              title={section.title}
              eyebrow={section.section_label || section.eyebrow}
            />
          </AdminStorefrontSection>
        ) : (
          <AdminStorefrontSection key={section.id} section={{
            id: section.id,
            position: section.position,
            title: section.title,
            eyebrow: section.eyebrow,
            section_type: section.section_type,
            show_view_all: section.show_view_all,
            view_all_url: section.view_all_url,
            category_ids: section.category_ids,
            product_ids: section.product_ids,
          }}>
            <NewestProductsCarousel
              sectionId={`home-newest-products-${section.id}`}
              locale={locale}
              t={t}
              products={section.products}
              emptyText={t.home.emptySection}
              title={section.title}
              eyebrow={section.section_label || section.eyebrow}
              viewAllHref={section.show_view_all && section.view_all_url ? (section.view_all_url.startsWith(`/${locale}/`) ? section.view_all_url : `/${locale}${section.view_all_url}`) : undefined}
              showViewAll={section.show_view_all}
            />
          </AdminStorefrontSection>
        )
      ))}
    </AdminStorefrontMode>
  );
}
