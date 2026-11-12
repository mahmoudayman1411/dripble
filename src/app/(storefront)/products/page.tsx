import ProductsShop from "@/app/products/ProductsShop";
import { PRODUCT_CATEGORIES, PRODUCT_SEASONS, type ProductCategory, type ProductSeason } from "@/types/product";

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string | string[]; category?: string | string[]; search?: string | string[]; q?: string | string[]; page?: string | string[]; bestOffers?: string | string[] }>;
}) {
  const params = await searchParams;
  const requestedSeason = Array.isArray(params.season) ? params.season[0] : params.season;
  const requestedCategory = Array.isArray(params.category) ? params.category[0] : params.category;
  const requestedSearch = Array.isArray(params.search) ? params.search[0] : params.search;
  const legacySearch = Array.isArray(params.q) ? params.q[0] : params.q;
  const requestedPage = Array.isArray(params.page) ? params.page[0] : params.page;
  const requestedBestOffers = Array.isArray(params.bestOffers) ? params.bestOffers[0] : params.bestOffers;
  const initialSeason = PRODUCT_SEASONS.includes(requestedSeason as ProductSeason)
    ? requestedSeason as ProductSeason
    : undefined;
  const initialCategory = PRODUCT_CATEGORIES.includes(requestedCategory as ProductCategory)
    ? requestedCategory as ProductCategory
    : undefined;
  const initialSearch = (requestedSearch ?? legacySearch ?? "").trim();
  const parsedPage = typeof requestedPage === "string" && /^\d+$/.test(requestedPage) ? Number(requestedPage) : 1;
  const initialPage = Number.isSafeInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  return <ProductsShop initialSeason={initialSeason} initialCategory={initialCategory} initialSearch={initialSearch} initialPage={initialPage} initialBestOffers={requestedBestOffers === "true"} />;
}
