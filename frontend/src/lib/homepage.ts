import "server-only";
import { emptyState, getProducts, PAGE_SIZE, type ProductCardData } from "./catalog";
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

function productIdentity(product: ProductCardData): string {
  // A product's canonical slug is stable across API projections and color-card representations.
  return typeof product.slug === "string" ? product.slug.trim().toLowerCase() : "";
}

function takeUnseenProducts(
  products: ProductCardData[],
  seen: Set<string>,
): ProductCardData[] {
  return products.filter((product) => {
    const key = productIdentity(product);
    // Cards without a canonical slug have no valid detail destination and must never be shown.
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function getAllUniqueProducts(
  state: Parameters<typeof getProducts>[0],
  limit = Number.POSITIVE_INFINITY,
  init?: RequestInit,
): Promise<ProductCardData[]> {
  const unique = new Map<string, ProductCardData>();
  let page = 1;
  let pageCount = 1;

  while (page <= pageCount && unique.size < limit) {
    const response = await getProducts({ ...state, page }, init);
    for (const product of response.results) {
      const key = productIdentity(product);
      if (key && !unique.has(key)) unique.set(key, product);
    }
    pageCount = Math.ceil(response.count / PAGE_SIZE);
    page += 1;
  }

  return [...unique.values()].slice(0, limit);
}

async function getAllDiscountedProducts(limit: number): Promise<ProductCardData[]> {
  const unique = new Map<string, ProductCardData>();
  let page = 1;
  let pageCount = 1;

  while (page <= pageCount && unique.size < limit) {
    const response = await apiGet<{
      count: number;
      results: ProductCardData[];
    }>(`/api/catalog/products/?sale_only=true&page_size=${PAGE_SIZE}&page=${page}`, {
      cache: "no-store",
    });
    for (const product of response.results) {
      const key = productIdentity(product);
      if (key && !unique.has(key)) unique.set(key, product);
    }
    pageCount = Math.ceil(response.count / PAGE_SIZE);
    page += 1;
  }

  return [...unique.values()].slice(0, limit);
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
    let categoryFiltersLoaded = false;
    try {
      const filters = await apiGet<{
        categories: HomepageCategory[];
        homepage_categories?: HomepageCategory[];
      }>("/api/catalog/filters/", { cache: "no-store" });
      catalogCategories = filters.categories ?? [];
      homepageCategories = filters.homepage_categories ?? [];
      categoryFiltersLoaded = true;
    } catch {
      // Category images are optional; keep the product-image fallback below.
    }

    const [newestProducts, discountedProducts] = await Promise.all([
      getAllUniqueProducts(emptyState, 7, { cache: "force-cache", next: { revalidate: 30 } }),
      getAllDiscountedProducts(8).catch(() => [] as ProductCardData[]),
    ]);
    const categoryBySlug = new Map(catalogCategories.map((category) => [category.slug, category]));
    // An empty featured-category list is an intentional admin choice, not a reason to resurrect defaults.
    const featuredCategories = categoryFiltersLoaded
      ? homepageCategories
      : HOME_CATEGORIES.map((category) => ({
          ...category,
          id: categoryBySlug.get(category.slug)?.id,
          image: categoryBySlug.get(category.slug)?.image ?? null,
        }));
    const categoryPages = await Promise.all(featuredCategories.map(async (category) => {
      const products = await getAllUniqueProducts(
        { ...emptyState, category: [category.slug] },
        Number.POSITIVE_INFINITY,
        { cache: "force-cache", next: { revalidate: 60 } },
      ).catch(() => [] as ProductCardData[]);
      return { category, products };
    }));

    // Deduplicate globally by canonical product slug in the exact order shelves render.
    const seenHomepageProducts = new Set<string>();
    const uniqueDiscountedProducts = takeUnseenProducts(discountedProducts, seenHomepageProducts);
    const uniqueNewestProducts = takeUnseenProducts(newestProducts, seenHomepageProducts);
    const uniqueCategoryPages = categoryPages.map((entry) => ({
      ...entry,
      products: takeUnseenProducts(entry.products, seenHomepageProducts),
    }));
    const uniqueSections = sections.map((section) => section.section_type === "categories"
      ? section
      : { ...section, products: takeUnseenProducts(section.products, seenHomepageProducts) });

    return {
      banners,
      bannerGroups,
      sections: uniqueSections,
      categories: featuredCategories.map((category) => ({
        ...category,
        // Preserve the storefront's established labels for its original five category cards.
        name: HOME_CATEGORIES.find((item) => item.slug === category.slug)?.name ?? category.name,
        image: category.image
          ?? categoryBySlug.get(category.slug)?.image
          ?? categoryPages.find((entry) => entry.category.slug === category.slug)?.products[0]?.image
          ?? null,
      })),
      newestProducts: uniqueNewestProducts,
      discountedProducts: uniqueDiscountedProducts,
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
    const seenFallbackProducts = new Set<string>();
    sections = sections.map((section) => section.section_type === "categories"
      ? section
      : { ...section, products: takeUnseenProducts(section.products, seenFallbackProducts) });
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
