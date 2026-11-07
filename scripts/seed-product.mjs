import { resolve } from "node:path";
import nextEnv from "@next/env";

// Next loads .env.local first (when present), then the standard .env files.
nextEnv.loadEnvConfig(resolve(process.cwd()));

const sampleProducts = [
  {
    name: "Al Ahly Home Jersey — Test Sample",
    slug: "test-al-ahly-home-jersey",
    season: "Summer",
    description: "TEST SAMPLE: Red Al Ahly inspired home jersey listing. Placeholder artwork, not a product photograph.",
    category: "Jersey",
    club: "Al Ahly",
    price: 1800,
    hasOffer: true,
    offerPrice: 1500,
    sizes: [{ size: "S", quantity: 3 }, { size: "M", quantity: 7 }, { size: "L", quantity: 5 }, { size: "XL", quantity: 2 }],
    images: ["https://placehold.co/800x1000/f1f5f9/111827?text=TEST+-+Al+Ahly+Jersey"],
    featured: true,
    isActive: true,
  },
  {
    name: "Zamalek Retro Shirt — Test Sample",
    slug: "test-zamalek-retro-shirt",
    season: "Winter",
    description: "TEST SAMPLE: White Zamalek inspired retro shirt listing. Placeholder artwork, not a product photograph.",
    category: "Retro",
    club: "Zamalek",
    price: 1650,
    hasOffer: false,
    offerPrice: null,
    sizes: [{ size: "S", quantity: 1 }, { size: "M", quantity: 4 }, { size: "L", quantity: 0 }, { size: "XL", quantity: 2 }],
    images: ["https://placehold.co/800x1000/f1f5f9/111827?text=TEST+-+Zamalek+Retro"],
    featured: true,
    isActive: true,
  },
  {
    name: "Egypt Training Top — Test Sample",
    slug: "test-egypt-training-top",
    season: "Summer",
    description: "TEST SAMPLE: Egypt national team inspired training top listing. Placeholder artwork, not a product photograph.",
    category: "Training",
    club: "Egypt National Team",
    price: 1250,
    hasOffer: true,
    offerPrice: 990,
    sizes: [{ size: "S", quantity: 5 }, { size: "M", quantity: 8 }, { size: "L", quantity: 6 }, { size: "XL", quantity: 3 }],
    images: ["https://placehold.co/800x1000/f1f5f9/111827?text=TEST+-+Egypt+Training"],
    featured: true,
    isActive: true,
  },
  {
    name: "Liverpool Track Jacket — Test Sample",
    slug: "test-liverpool-track-jacket",
    season: "Winter",
    description: "TEST SAMPLE: Liverpool inspired lightweight track jacket listing. Placeholder artwork, not a product photograph.",
    category: "Jacket",
    club: "Liverpool",
    price: 2400,
    hasOffer: false,
    offerPrice: null,
    sizes: [{ size: "S", quantity: 2 }, { size: "M", quantity: 3 }, { size: "L", quantity: 4 }, { size: "XL", quantity: 1 }],
    images: ["https://placehold.co/800x1000/f1f5f9/111827?text=TEST+-+Liverpool+Jacket"],
    featured: false,
    isActive: true,
  },
  {
    name: "Real Madrid Training Shorts — Test Sample",
    slug: "test-real-madrid-training-shorts",
    season: "Summer",
    description: "TEST SAMPLE: Real Madrid inspired training shorts listing. Placeholder artwork, not a product photograph.",
    category: "Shorts",
    club: "Real Madrid",
    price: 900,
    hasOffer: true,
    offerPrice: 750,
    sizes: [{ size: "S", quantity: 6 }, { size: "M", quantity: 4 }, { size: "L", quantity: 5 }, { size: "XL", quantity: 2 }],
    images: ["https://placehold.co/800x1000/f1f5f9/111827?text=TEST+-+Real+Madrid+Shorts"],
    featured: false,
    isActive: true,
  },
  {
    name: "Argentina 1986 Retro Jersey — Test Sample",
    slug: "test-argentina-1986-retro-jersey",
    season: "Winter",
    description: "TEST SAMPLE: Argentina national team inspired retro jersey listing. Placeholder artwork, not a product photograph.",
    category: "Retro",
    club: "Argentina National Team",
    price: 1750,
    hasOffer: false,
    offerPrice: null,
    sizes: [{ size: "S", quantity: 2 }, { size: "M", quantity: 5 }, { size: "L", quantity: 3 }, { size: "XL", quantity: 1 }],
    images: ["https://placehold.co/800x1000/f1f5f9/111827?text=TEST+-+Argentina+Retro"],
    featured: true,
    isActive: true,
  },
];

let client;

try {
  const { PRODUCT_CATEGORIES, PRODUCT_SEASONS, isValidProduct } = await import("../src/types/product.ts");
  const { getMongoClient } = await import("../src/lib/mongodb.ts");
  const databaseName = process.env.MONGODB_DB;
  if (!databaseName || !process.env.MONGODB_URI) {
    throw new Error("MongoDB environment is not configured");
  }

  const now = new Date();
  for (const product of sampleProducts) {
    if (!PRODUCT_CATEGORIES.includes(product.category)) {
      throw new Error(`Invalid category in sample product: ${product.slug}`);
    }
    if (!PRODUCT_SEASONS.includes(product.season)) {
      throw new Error(`Invalid season in sample product: ${product.slug}`);
    }
    if (!isValidProduct({ ...product, createdAt: now, updatedAt: now })) {
      throw new Error(`Sample product failed schema validation: ${product.slug}`);
    }
  }

  client = await getMongoClient();
  const collection = client.db(databaseName).collection("products");

  await Promise.all([
    collection.createIndex({ slug: 1 }, { unique: true, name: "product_slug_unique" }),
    collection.createIndex({ category: 1 }, { name: "product_category" }),
    collection.createIndex({ club: 1 }, { name: "product_club" }),
    collection.createIndex({ featured: 1, isActive: 1 }, { name: "product_featured_active" }),
  ]);

  let inserted = 0;
  let alreadyPresent = 0;
  for (const product of sampleProducts) {
    const { season, ...insertProduct } = product;
    const result = await collection.updateOne(
      { slug: product.slug },
      {
        $set: { season },
        $setOnInsert: { ...insertProduct, createdAt: now, updatedAt: now },
      },
      { upsert: true },
    );
    if (result.upsertedCount === 1) inserted += 1;
    else alreadyPresent += 1;
  }

  console.log(`Sample products inserted: ${inserted}; already present: ${alreadyPresent}; total requested: ${sampleProducts.length}.`);
} catch (error) {
  console.error("Could not seed sample products:", error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
} finally {
  await client?.close();
}
