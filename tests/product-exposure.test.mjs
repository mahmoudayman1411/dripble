import assert from "node:assert/strict";
import { test } from "node:test";
import { ObjectId } from "mongodb";

const { serializePublicProduct } = await import("../src/lib/public-product-serialization.ts");
const { serializeStorefrontProduct } = await import("../src/lib/products.ts");
const { validateProductFields } = await import("../src/lib/admin-products.ts");

function fixture() {
  return {
    _id: new ObjectId(),
    name: "Test Jersey",
    slug: "test-jersey",
    season: "Summer",
    description: "A product used by serialization tests.",
    category: "Jersyes",
    club: "Test Club",
    price: 100,
    purchaseCost: 60,
    hasOffer: true,
    offerPrice: 90,
    sizes: [{ size: "M", quantity: 3, purchaseCost: 60, internalNote: "secret", inventoryDeduction: { status: "deducted" } }],
    images: ["https://example.com/test.jpg"],
    featured: true,
    isActive: true,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-02T00:00:00.000Z"),
    purchaseCostAtOrder: 50,
    internalNotes: "secret",
    accessTokenHash: "secret",
    encryptedAccessToken: { ciphertext: "secret" },
    recoveryKeyHash: "secret",
    adminOnly: { hidden: true },
  };
}

test("public collection serializer projects size entries and excludes unknown document fields", () => {
  const serialized = serializePublicProduct(fixture());
  assert.deepEqual(serialized.sizes, [{ size: "M", quantity: 3 }]);
  assert.equal("purchaseCost" in serialized, false);
  assert.equal("internalNotes" in serialized, false);
  assert.equal("accessTokenHash" in serialized, false);
  assert.equal("adminOnly" in serialized, false);
});

test("product detail serializer keeps required storefront fields and excludes unknown Mongo fields", () => {
  const document = fixture();
  const serialized = serializeStorefrontProduct(document);
  assert.equal(serialized._id, String(document._id));
  for (const field of ["name", "slug", "category", "club", "season", "description", "price", "hasOffer", "offerPrice", "sizes", "images", "featured", "isActive", "createdAt", "updatedAt"]) {
    assert.ok(field in serialized, `expected storefront field ${field}`);
  }
  assert.deepEqual(serialized.sizes, [{ size: "M", quantity: 3 }]);
  for (const field of ["purchaseCost", "purchaseCostAtOrder", "internalNotes", "accessTokenHash", "encryptedAccessToken", "recoveryKeyHash", "adminOnly"]) {
    assert.equal(field in serialized, false, `${field} must not leak`);
  }
});

test("product validation still rejects more than 20 saved image URLs", () => {
  const product = {
    name: "Test Jersey", slug: "test-jersey", description: "A product description",
    category: "Jersyes", club: "Test Club", season: "Summer", price: 100,
    purchaseCost: 60, hasOffer: false, offerPrice: null,
    sizes: [{ size: "M", quantity: 3 }],
    images: Array.from({ length: 21 }, (_, index) => `https://example.com/${index}.jpg`),
    featured: false, isActive: true,
  };
  const result = validateProductFields(product);
  assert.equal(result.valid, false);
  assert.match(result.error, /20 images/);
});
