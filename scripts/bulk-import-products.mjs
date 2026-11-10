import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import nextEnv from "@next/env";

const IMPORT_FILE_OPTION = "--file";

export function parseProductFile(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Input file must contain valid JSON.");
  }
  if (!Array.isArray(parsed)) throw new Error("Input JSON must be an array of product objects.");
  if (parsed.length === 0) throw new Error("Input JSON must contain at least one product.");
  return parsed;
}

export function inspectProducts(products, validateProductFields) {
  const rows = products.map((product, index) => {
    const validation = validateProductFields(product);
    return { index, slug: typeof product?.slug === "string" ? product.slug.trim() : null, validation };
  });
  const slugRows = new Map();
  for (const row of rows) {
    if (row.slug === null) continue;
    slugRows.set(row.slug, [...(slugRows.get(row.slug) ?? []), row.index]);
  }
  const duplicateSlugs = [...slugRows.entries()].filter(([, indices]) => indices.length > 1).map(([slug, indices]) => ({ slug, indices }));
  return {
    rows,
    validCount: rows.filter(({ validation }) => validation.valid).length,
    invalidCount: rows.filter(({ validation }) => !validation.valid).length,
    duplicateSlugs,
  };
}

export async function hasUniqueSlugIndex(collection) {
  if (typeof collection.indexes !== "function") return false;
  const indexes = await collection.indexes();
  return indexes.some((index) => index.unique === true && index.key?.slug === 1);
}

/** Import only through a transaction. A deployment without transaction support fails closed before any insert. */
export async function runImport({ products, validateProductFields, collection, client, apply = false, now = () => new Date() }) {
  const inspection = inspectProducts(products, validateProductFields);
  let existingSlugs = [];
  if (inspection.validCount > 0) {
    const inputSlugs = inspection.rows.map(({ slug }) => slug).filter(Boolean);
    existingSlugs = (await collection.find({ slug: { $in: inputSlugs } }, { projection: { _id: 0, slug: 1 } }).toArray()).map(({ slug }) => slug);
  }
  const conflicts = [...new Set(existingSlugs)];
  const abort = inspection.invalidCount > 0 || inspection.duplicateSlugs.length > 0 || conflicts.length > 0;
  if (!apply || abort) {
    return { ...inspection, existingSlugConflicts: conflicts, insertedCount: 0, applied: false, aborted: abort };
  }

  if (typeof client?.startSession !== "function") throw new Error("MongoDB transaction support is required; no products were inserted.");
  if (!await hasUniqueSlugIndex(collection)) throw new Error("The unique product slug index is missing; import stopped without writing.");
  const session = client.startSession();
  let insertedCount = 0;
  try {
    await session.withTransaction(async () => {
      // Repeat conflict detection in the transaction to close the preflight race.
      const canonicalSlugs = inspection.rows.map(({ validation }) => validation.data.slug);
      const inTransaction = await collection.find({ slug: { $in: canonicalSlugs } }, { projection: { _id: 0, slug: 1 }, session }).toArray();
      if (inTransaction.length) throw new Error("Existing slug conflict found during transactional recheck; no products were inserted.");
      const timestamp = now();
      const documents = inspection.rows.map(({ validation }) => ({ ...validation.data, createdAt: new Date(timestamp), updatedAt: new Date(timestamp) }));
      const result = await collection.insertMany(documents, { ordered: true, session });
      insertedCount = result.insertedCount;
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" }, readPreference: "primary" });
  } finally {
    await session.endSession();
  }
  return { ...inspection, existingSlugConflicts: [], insertedCount, applied: true, aborted: false };
}

function printSummary(result, total) {
  console.log(`Total records: ${total}`);
  console.log(`Valid records: ${result.validCount}`);
  console.log(`Invalid records: ${result.invalidCount}`);
  console.log(`Duplicate slugs in file: ${result.duplicateSlugs.length}`);
  console.log(`Existing slug conflicts: ${result.existingSlugConflicts.length}`);
  console.log(`Inserted: ${result.insertedCount}`);
  if (result.duplicateSlugs.length) console.log(`Duplicate slugs: ${result.duplicateSlugs.map(({ slug }) => slug).join(", ")}`);
  if (result.existingSlugConflicts.length) console.log(`Existing slugs: ${result.existingSlugConflicts.join(", ")}`);
}

async function main(argv = process.argv.slice(2)) {
  const apply = argv.includes("--apply");
  const args = argv.filter((arg) => arg !== "--apply");
  if (args.length !== 2 || args[0] !== IMPORT_FILE_OPTION) {
    throw new Error("Usage: node scripts/bulk-import-products.mjs --file <products.json> [--apply]");
  }
  nextEnv.loadEnvConfig(process.cwd());
  if (process.env.VERCEL === "1") throw new Error("This local importer cannot run inside a Vercel deployment.");
  const databaseName = process.env.MONGODB_DB;
  if (!databaseName || !process.env.MONGODB_URI) throw new Error("MongoDB environment is not configured. Set MONGODB_URI and MONGODB_DB in local environment files.");

  const products = parseProductFile(await readFile(resolve(args[1]), "utf8"));
  const { validateProductFields } = await import("../src/lib/admin-products.ts");
  const { getMongoClient } = await import("../src/lib/mongodb.ts");
  let client;
  try {
    client = await getMongoClient();
    const result = await runImport({ products, validateProductFields, collection: client.db(databaseName).collection("products"), client, apply });
    printSummary(result, products.length);
    for (const row of result.rows) if (!row.validation.valid) console.log(`Invalid record ${row.index + 1}${row.slug ? ` (${row.slug})` : ""}: ${row.validation.error}`);
    if (!apply) console.log("DRY RUN: no documents were written. Add --apply to import after reviewing the report.");
    if (result.aborted) process.exitCode = 1;
  } finally {
    await client?.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Product import failed.");
    process.exitCode = 1;
  });
}
