import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";

const {
  MAX_PRODUCT_IMAGE_BYTES,
  MAX_PRODUCT_IMAGE_PIXELS,
  MAX_PRODUCT_IMAGE_REQUEST_BYTES,
  ProductImageUploadError,
  readProductImageUpload,
  validateAndUploadProductImage,
} = await import("../src/lib/product-image-upload.ts");
const { uploadProductImage } = await import("../src/lib/cloudinary.ts");
const { handleAdminProductImageUpload } = await import("../src/lib/admin-product-image-handler.ts");

async function image(format, width = 8, height = 6) {
  return sharp({ create: { width, height, channels: 3, background: "#557799" } })[format]().toBuffer();
}

function multipartRequest(fileBytes, filename = "image.jpg") {
  const form = new FormData();
  form.append("file", new File([fileBytes], filename, { type: "image/jpeg" }));
  return new Request("http://localhost/api/admin/uploads", { method: "POST", body: form });
}

test("Admin upload route rejects unauthorized requests before reading file bytes", async () => {
  const request = multipartRequest(Buffer.from("image"));
  const response = await handleAdminProductImageUpload(request, async () => ({ response: Response.json({ success: false }, { status: 401 }) }), async () => "");
  assert.equal(response.status, 401);
  assert.equal(request.bodyUsed, false);
});

test("actual JPEG, PNG, and WebP bytes pass validation and are the only bytes sent to the uploader", async () => {
  for (const [encoder, expected] of [["jpeg", "jpg"], ["png", "png"], ["webp", "webp"]]) {
    const bytes = await image(encoder);
    let calls = 0;
    const url = await validateAndUploadProductImage(bytes, async (validatedBytes, format) => {
      calls += 1;
      assert.deepEqual(validatedBytes, bytes);
      assert.equal(format, expected);
      return "https://res.cloudinary.com/test/image/upload/test.jpg";
    });
    assert.equal(calls, 1);
    assert.match(url, /^https:\/\//);
  }
});

test("files above 5 MB are rejected before image decoding or upload", async () => {
  let called = false;
  await assert.rejects(
    validateAndUploadProductImage(Buffer.alloc(MAX_PRODUCT_IMAGE_BYTES + 1), async () => { called = true; return ""; }),
    (error) => error instanceof ProductImageUploadError && error.code === "FILE_TOO_LARGE",
  );
  assert.equal(called, false);
});

test("malformed content is rejected even when its filename has an allowed extension", async () => {
  let called = false;
  await assert.rejects(
    validateAndUploadProductImage(Buffer.from("not really a jpeg"), async () => { called = true; return ""; }),
    (error) => error instanceof ProductImageUploadError && error.code === "INVALID_IMAGE",
  );
  assert.equal(called, false);
});

test("truncated image data is rejected even when its header and extension look valid", async () => {
  const valid = await image("jpeg");
  const truncated = valid.subarray(0, valid.length - 12);
  let called = false;
  await assert.rejects(
    validateAndUploadProductImage(truncated, async () => { called = true; return ""; }),
    (error) => error instanceof ProductImageUploadError && error.code === "INVALID_IMAGE",
  );
  assert.equal(called, false);
});

test("upload handler ignores a forged image extension and MIME type for malformed bytes", async () => {
  let uploadCalls = 0;
  const response = await handleAdminProductImageUpload(
    multipartRequest(Buffer.from("not a jpeg"), "photo.jpg"),
    async () => ({ response: null }),
    async () => { uploadCalls += 1; return "https://res.cloudinary.com/test/image/upload/fake.jpg"; },
  );
  const result = await response.json();
  assert.equal(response.status, 400);
  assert.match(result.error, /malformed|valid image/i);
  assert.equal(uploadCalls, 0);
});

test("unsupported actual image formats are rejected", async () => {
  const tiff = await image("tiff");
  await assert.rejects(
    validateAndUploadProductImage(tiff, async () => ""),
    (error) => error instanceof ProductImageUploadError && error.code === "UNSUPPORTED_FORMAT",
  );
});

test("image width or height greater than 8000 is rejected", async () => {
  const tooWide = await image("png", 8_001, 1);
  await assert.rejects(validateAndUploadProductImage(tooWide, async () => ""), (error) => error.code === "DIMENSIONS_EXCEEDED");
  const tooTall = await image("png", 1, 8_001);
  await assert.rejects(validateAndUploadProductImage(tooTall, async () => ""), (error) => error.code === "DIMENSIONS_EXCEEDED");
});

test("images exceeding 25 megapixels are rejected", async () => {
  const tooManyPixels = await image("png", 5_001, 5_000);
  assert.ok(5_001 * 5_000 > MAX_PRODUCT_IMAGE_PIXELS);
  await assert.rejects(validateAndUploadProductImage(tooManyPixels, async () => ""), (error) => error.code === "PIXEL_LIMIT_EXCEEDED");
});

test("multipart request body is bounded before parsing", async () => {
  const request = new Request("http://localhost/api/admin/uploads", {
    method: "POST",
    headers: { "Content-Type": "multipart/form-data; boundary=bound" },
    body: "x".repeat(MAX_PRODUCT_IMAGE_REQUEST_BYTES + 1),
  });
  await assert.rejects(readProductImageUpload(request), (error) => error.code === "REQUEST_TOO_LARGE");
});

test("route maps Cloudinary failures to a safe response after validating the image", async () => {
  const bytes = await image("jpeg");
  const response = await handleAdminProductImageUpload(
    multipartRequest(bytes),
    async () => ({ response: null }),
    async () => { throw new Error("Cloudinary secret and stack details"); },
  );
  const result = await response.json();
  assert.equal(response.status, 502);
  assert.equal(result.error, "Image upload failed. Please try again.");
  assert.equal(JSON.stringify(result).includes("secret"), false);
});

test("only one image file is accepted from a well-formed multipart request", async () => {
  const bytes = await image("png");
  const parsed = await readProductImageUpload(multipartRequest(bytes, "image.png"));
  assert.deepEqual(parsed, bytes);

  const extra = new FormData();
  extra.append("file", new File([bytes], "image.png"));
  extra.append("folder", "attacker-controlled");
  await assert.rejects(readProductImageUpload(new Request("http://localhost/api/admin/uploads", { method: "POST", body: extra })), (error) => error.code === "INVALID_REQUEST");
});

test("Cloudinary options remain server-controlled and upload failures propagate safely", async () => {
  const bytes = await image("jpeg");
  let options;
  const secureUrl = await uploadProductImage(bytes, async (_buffer, suppliedOptions) => {
    options = suppliedOptions;
    return "https://res.cloudinary.com/test/image/upload/test.jpg";
  });
  assert.match(secureUrl, /^https:\/\//);
  assert.equal(options.resource_type, "image");
  assert.equal(options.folder, "dripble/products");
  assert.match(options.public_id, /^[0-9a-f-]{36}$/i);
  assert.equal(options.overwrite, false);
  assert.deepEqual(options.allowed_formats, ["jpg", "jpeg", "png", "webp"]);

  await assert.rejects(uploadProductImage(bytes, async () => { throw new Error("provider secret detail"); }), /provider secret detail/);
});
