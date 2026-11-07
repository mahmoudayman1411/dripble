import { authorizeAdminApi } from "@/lib/admin-auth";
import { uploadProductImage } from "@/lib/cloudinary";
import { handleAdminProductImageUpload } from "@/lib/admin-product-image-handler";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return handleAdminProductImageUpload(request, authorizeAdminApi, uploadProductImage);
}
