import "server-only";
import { emptyState, getProducts, type ProductCardData } from "./catalog";
import { apiGet } from "./api";

export type HomepageCategoryImage = { url: string; thumbnail_url?: string; alt_text?: string; width?: number; height?: number };
export type HomepageCategory = { id?: number; name: string; slug: string; image: HomepageCategoryImage | null };
export type HomepageSection = {
  id: number; position: number; title: string; section_label: string; eyebrow: string; section_type: "categories" | "products" | "newest_products";
  show_view_all: boolean; view_all_url: string;
  category_ids: number[]; product_ids: number[];
  categories: HomepageCategory[]; products: ProductCardData[];
};
export type HomepageBanner = {
  id: number; title: string; subtitle: string; alt_text: string;
  desktop_image: string; mobile_image: string | null; cta_label: string; cta_url: string;
};
export type HomepageBannerGroup = {
  id: number; name: string; slug: string; position: number; is_slideshow: boolean; banners: HomepageBanner[];
};
export type HomepageContent = {
  banners: HomepageBanner[];
  bannerGroups: HomepageBannerGroup[];
  categories: HomepageCategory[];
  newestProducts: ProductCardData[];
  discountedProducts: ProductCardData[];
  categoryShowcases: { category: HomepageCategory; products: ProductCardData[] }[];
  sections: HomepageSection[];
};

function takeUniqueProducts(
  products: ProductCardData[],
  seenProductIds: Set<number>,
  limit = Number.POSITIVE_INFINITY,
): ProductCardData[] {
  const unique: ProductCardData[] = [];
  for (const product of products) {
    if (seenProductIds.has(product.id)) continue;
    seenProductIds.add(product.id);
    unique.push(product);
    if (unique.length >= limit) break;
  }
  return unique;
}

const HOME_CATEGORIES = [
  { name: "دورس", slug: "sweatshirts" },
  { name: "بافت", slug: "knitwear" },
  { name: "شلوار", slug: "jeans" },
  { name: "هودی", slug: "hoodies" },
  { name: "جکت چرم", slug: "leather-jackets" },
] as const;

/** Keep the original storefront sections and append published admin-managed sections below them. */
export async function getHomepageContent(): Promise<HomepageContent> {
  let banners: HomepageBanner[] = [];
  let bannerGroups: HomepageBannerGroup[] = [];
  let sections: HomepageSection[] = [];
  try {
    const bannerResponse = await apiGet<{
      banners: HomepageBanner[];
      groups?: HomepageBannerGroup[];
    }>("/api/catalog/homepage-banners/", { cache: "no-store" });
    banners = bannerResponse.banners;
    bannerGroups = bannerResponse.groups ?? [];
    if (bannerGroups.length === 0 && banners.length > 0) {
      bannerGroups = [{ id: 0, name: "بنرهای اصلی", slug: "main", position: 0, is_slideshow: false, banners }];
    }
  } catch {
    // Keep the static brand hero if banner configuration is unavailable.
  }

  try {
    const configured = await apiGet<{ sections: HomepageSection[] }>("/api/catalog/homepage-sections/", {
      cache: "no-store",
    });
    sections = configured.sections ?? [];
  } catch {
    // Keep the existing homepage available if the new endpoint is temporarily unavailable.
  }

  try {
    let catalogCategories: HomepageCategory[] = [];
    let homepageCategories: HomepageCategory[] = [];
    try {
      const filters = await apiGet<{
        categories: HomepageCategory[];
        homepage_categories?: HomepageCategory[];
      }>("/api/catalog/filters/", { cache: "no-store" });
      catalogCategories = filters.categories ?? [];
      homepageCategories = filters.homepage_categories ?? [];
    } catch {
      // Category images are optional; keep the product-image fallback below.
    }

    const [page, discountedPage, categoryPages] = await Promise.all([
      getProducts(emptyState, { cache: "force-cache", next: { revalidate: 30 } }),
      apiGet<{ results: ProductCardData[] }>("/api/catalog/variant-products/?sale_only=true&page_size=8", {
        cache: "no-store",
      }).catch(() => ({ results: [] })),
      Promise.all(HOME_CATEGORIES.map(async (category) => {
        const result = await getProducts(
          { ...emptyState, category: [category.slug] },
          { cache: "force-cache", next: { revalidate: 60 } },
        ).catch(() => ({ results: [] as ProductCardData[] }));
        return { category, products: result.results };
      })),
    ]);
    const products = page.results;
    const categoryBySlug = new Map(catalogCategories.map((category) => [category.slug, category]));
    const featuredCategories = homepageCategories.length > 0
      ? homepageCategories
      : HOME_CATEGORIES.map((category) => ({
          ...category,
          id: categoryBySlug.get(category.slug)?.id,
          image: categoryBySlug.get(category.slug)?.image ?? null,
        }));

    // Allocate each product once, following the homepage shelf render order.
    // Product id, not variant_id, identifies a product across its colors.
    const seenProductIds = new Set<number>();
    const discountedProducts = takeUniqueProducts(discountedPage.results, seenProductIds, 8);
    const newestProducts = takeUniqueProducts(products, seenProductIds, 7);
    const uniqueCategoryPages = categoryPages.map((entry) => ({
      ...entry,
      products: takeUniqueProducts(entry.products, seenProductIds, 8),
    }));
    sections = sections.map((section) => section.section_type === "categories"
      ? section
      : { ...section, products: takeUniqueProducts(section.products, seenProductIds) });

    return {
      banners,
      bannerGroups,
      sections,
      categories: featuredCategories.map((category) => ({
        ...category,
        // Preserve the storefront's established labels for its original five category cards.
        name: HOME_CATEGORIES.find((item) => item.slug === category.slug)?.name ?? category.name,
        image: category.image
          ?? categoryBySlug.get(category.slug)?.image
          ?? products.find((product) => product.category.slug === category.slug)?.image
          ?? null,
      })),
      newestProducts,
      discountedProducts,
      categoryShowcases: uniqueCategoryPages
        .filter((entry) => entry.products.length > 0)
        .map((entry) => ({
          category: featuredCategories.find((item) => item.slug === entry.category.slug) ?? {
            ...entry.category,
            image: categoryBySlug.get(entry.category.slug)?.image ?? null,
          },
          products: entry.products,
        })),
    };
  } catch {
    const seenProductIds = new Set<number>();
    sections = sections.map((section) => section.section_type === "categories"
      ? section
      : { ...section, products: takeUniqueProducts(section.products, seenProductIds) });
    return {
      banners,
      bannerGroups,
      sections,
      categories: HOME_CATEGORIES.map((category) => ({ ...category, image: null })),
      newestProducts: [],
      discountedProducts: [],
      categoryShowcases: [],
    };
  }
}
