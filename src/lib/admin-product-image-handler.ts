import "server-only";

import { ProductImageUploadError, readProductImageUpload, validateAndUploadProductImage } from "@/lib/product-image-upload";

type AuthorizationCheck = () => Promise<{ response: Response | null }>;
type ImageUploader = (bytes: Buffer) => Promise<string>;

export async function handleAdminProductImageUpload(
  request: Request,
  authorize: AuthorizationCheck,
  upload: ImageUploader,
): Promise<Response> {
  const authorization = await authorize();
  if (authorization.response) return authorization.response;

  try {
    const bytes = await readProductImageUpload(request);
    const secureUrl = await validateAndUploadProductImage(bytes, (validatedBytes) => upload(validatedBytes));
    return Response.json({ success: true, data: { secureUrl } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof ProductImageUploadError) {
      const status = error.code === "REQUEST_TOO_LARGE" || error.code === "FILE_TOO_LARGE" ? 413 : 400;
      return Response.json({ success: false, error: error.message }, { status, headers: { "Cache-Control": "no-store" } });
    }
    return Response.json({ success: false, error: "Image upload failed. Please try again." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
