import "server-only";

import sharp from "sharp";

export const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_PRODUCT_IMAGE_DIMENSION = 8_000;
export const MAX_PRODUCT_IMAGE_PIXELS = 25_000_000;
export const MAX_PRODUCT_IMAGE_REQUEST_BYTES = MAX_PRODUCT_IMAGE_BYTES + 64 * 1024;

export type ProductImageFormat = "jpg" | "png" | "webp";

type ProductImageUploadErrorCode = "REQUEST_TOO_LARGE" | "INVALID_REQUEST" | "FILE_TOO_LARGE" | "INVALID_IMAGE" | "UNSUPPORTED_FORMAT" | "DIMENSIONS_EXCEEDED" | "PIXEL_LIMIT_EXCEEDED";

export class ProductImageUploadError extends Error {
  readonly code: ProductImageUploadErrorCode;

  constructor(
    code: ProductImageUploadErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ProductImageUploadError";
    this.code = code;
  }
}

export async function readProductImageUpload(request: Request): Promise<Buffer> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) throw new ProductImageUploadError("INVALID_REQUEST", "Choose one valid image file.");
    if (Number(contentLength) > MAX_PRODUCT_IMAGE_REQUEST_BYTES) {
      throw new ProductImageUploadError("REQUEST_TOO_LARGE", "Image request exceeds the 5 MB upload limit.");
    }
  }
  if (!/^multipart\/form-data\s*;/i.test(request.headers.get("content-type") ?? "") || !request.body) {
    throw new ProductImageUploadError("INVALID_REQUEST", "Choose one valid image file.");
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_PRODUCT_IMAGE_REQUEST_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new ProductImageUploadError("REQUEST_TOO_LARGE", "Image request exceeds the 5 MB upload limit.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  let form: FormData;
  try {
    const boundedRequest = new Request(request.url, {
      method: "POST",
      headers: { "Content-Type": request.headers.get("content-type") ?? "" },
      body: Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))),
    });
    form = await boundedRequest.formData();
  } catch {
    throw new ProductImageUploadError("INVALID_REQUEST", "Choose one valid image file.");
  }

  const entries = [...form.entries()];
  if (entries.length !== 1 || entries[0][0] !== "file" || !(entries[0][1] instanceof File)) {
    throw new ProductImageUploadError("INVALID_REQUEST", "Choose one valid image file.");
  }
  const file = entries[0][1];
  if (file.size <= 0) throw new ProductImageUploadError("INVALID_IMAGE", "The selected file is empty or is not a valid image.");
  if (file.size > MAX_PRODUCT_IMAGE_BYTES) throw new ProductImageUploadError("FILE_TOO_LARGE", "Image must be no larger than 5 MB.");
  return Buffer.from(await file.arrayBuffer());
}

export async function validateAndUploadProductImage(
  bytes: Buffer,
  upload: (validatedBytes: Buffer, format: ProductImageFormat) => Promise<string>,
): Promise<string> {
  if (bytes.length <= 0) throw new ProductImageUploadError("INVALID_IMAGE", "The selected file is empty or is not a valid image.");
  if (bytes.length > MAX_PRODUCT_IMAGE_BYTES) throw new ProductImageUploadError("FILE_TOO_LARGE", "Image must be no larger than 5 MB.");

  let metadata: sharp.Metadata;
  try {
    metadata = await sharp(bytes, { failOn: "warning" }).metadata();
  } catch {
    throw new ProductImageUploadError("INVALID_IMAGE", "The selected file is malformed or is not a valid image.");
  }

  const format: ProductImageFormat | null = metadata.format === "jpeg"
    ? "jpg"
    : metadata.format === "png" || metadata.format === "webp"
      ? metadata.format
      : null;
  if (!format) throw new ProductImageUploadError("UNSUPPORTED_FORMAT", "Choose a JPG, JPEG, PNG, or WebP image.");
  if (!metadata.width || !metadata.height) {
    throw new ProductImageUploadError("INVALID_IMAGE", "The selected file is malformed or is not a valid image.");
  }
  if (metadata.width > MAX_PRODUCT_IMAGE_DIMENSION || metadata.height > MAX_PRODUCT_IMAGE_DIMENSION) {
    throw new ProductImageUploadError("DIMENSIONS_EXCEEDED", "Image dimensions must not exceed 8000 × 8000 pixels.");
  }
  const pageCount = metadata.pages ?? 1;
  if (!Number.isSafeInteger(pageCount) || pageCount < 1 || metadata.width * metadata.height * pageCount > MAX_PRODUCT_IMAGE_PIXELS) {
    throw new ProductImageUploadError("PIXEL_LIMIT_EXCEEDED", "Image must contain no more than 25 megapixels.");
  }

  try {
    await sharp(bytes, { failOn: "warning", limitInputPixels: MAX_PRODUCT_IMAGE_PIXELS, pages: pageCount }).stats();
  } catch {
    throw new ProductImageUploadError("INVALID_IMAGE", "The selected file is malformed or is not a valid image.");
  }

  return upload(bytes, format);
}
