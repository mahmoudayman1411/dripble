import "server-only";

import { randomUUID } from "node:crypto";
import { v2 as cloudinary } from "cloudinary";

const PRODUCT_IMAGE_FOLDER = "dripble/products";
const ALLOWED_IMAGE_FORMATS = ["jpg", "jpeg", "png", "webp"];

type ProductImageUploadOptions = {
  folder: string;
  public_id: string;
  overwrite: false;
  allowed_formats: string[];
  resource_type: "image";
};

type CloudinaryUpload = (buffer: Buffer, options: ProductImageUploadOptions) => Promise<string>;

async function uploadToCloudinary(buffer: Buffer, options: ProductImageUploadOptions): Promise<string> {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) throw new Error("Cloudinary is not configured.");

  cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true });

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(options, (error, result) => {
      if (error || !result?.secure_url) {
        reject(new Error("Cloudinary image upload failed."));
        return;
      }
      resolve(result.secure_url);
    });
    stream.end(buffer);
  });
}

export function uploadProductImage(buffer: Buffer, upload: CloudinaryUpload = uploadToCloudinary): Promise<string> {
  const options: ProductImageUploadOptions = {
    resource_type: "image",
    folder: PRODUCT_IMAGE_FOLDER,
    public_id: randomUUID(),
    overwrite: false,
    allowed_formats: ALLOWED_IMAGE_FORMATS,
  };
  return upload(buffer, options);
}
