import CatalogTaxonomyManager from "../CatalogTaxonomyManager";

export default function CatalogCollectionsPage() {
  return (
    <main dir="rtl" className="mx-auto w-full max-w-6xl px-4 py-8 sm:py-10 admin-workspace">
      <CatalogTaxonomyManager mode="collections" />
    </main>
  );
}
