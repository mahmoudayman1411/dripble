import { notFound } from "next/navigation";
import ProductUI from "../productDetailsCard";
import { toLegacyCartProduct } from "@/lib/storefrontProduct";
import { getProductById } from "@/lib/products";

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await getProductById(id);

  if (!product) notFound();

  return <ProductUI product={toLegacyCartProduct(product)} />;
}
