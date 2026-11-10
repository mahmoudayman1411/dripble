import assert from "node:assert/strict";
import { test } from "node:test";
import { ObjectId } from "mongodb";

const { validateProductFields } = await import("../src/lib/admin-products.ts");
const { inspectProducts, runImport } = await import("../scripts/bulk-import-products.mjs");

function product(overrides = {}) {
  return {
    name: "Test Jersey", slug: "test-jersey", description: "A test jersey product.",
    category: "Jersyes", club: "Test Club", season: "Summer", price: 100,
    purchaseCost: 60, hasOffer: false, offerPrice: null,
    sizes: [{ size: "M", quantity: 3 }], images: ["https://example.com/test.jpg"],
    featured: false, isActive: true, ...overrides,
  };
}

function fixtureCollection(existing = []) {
  const inserted = [];
  const queries = [];
  return {
    inserted, queries,
    async indexes() { return [{ name: "product_slug_unique", key: { slug: 1 }, unique: true }]; },
    find(filter, options = {}) {
      queries.push({ filter, options });
      return { toArray: async () => existing.filter(({ slug }) => filter.slug.$in.includes(slug)).map(({ slug }) => ({ slug })) };
    },
    async insertMany(documents, options) {
      assert.equal(options.ordered, true);
      inserted.push(...documents);
      return { insertedCount: documents.length, insertedIds: documents.map(() => new ObjectId()) };
    },
  };
}

function fixtureClient() {
  const state = { started: 0, closed: 0, transactions: 0 };
  return {
    state,
    startSession() {
      state.started += 1;
      return {
        async withTransaction(callback) { state.transactions += 1; await callback(); },
        async endSession() { state.closed += 1; },
      };
    },
  };
}

test("rejects validation failures and unexpected fields", async () => {
  const invalid = product({ price: 0 });
  const extra = product({ internalNote: "no" });
  const result = inspectProducts([invalid, extra], validateProductFields);
  assert.equal(result.invalidCount, 2);
  assert.match(result.rows[0].validation.error, /Price/);
  assert.match(result.rows[1].validation.error, /unsupported fields/);
  const collection = fixtureCollection();
  const imported = await runImport({ products: [invalid], validateProductFields, collection, client: fixtureClient(), apply: true });
  assert.equal(imported.aborted, true);
  assert.equal(collection.inserted.length, 0);
});

test("detects duplicate slugs within the input file", async () => {
  const rows = [product(), product({ name: "Other title" })];
  const result = inspectProducts(rows, validateProductFields);
  assert.equal(result.duplicateSlugs.length, 1);
  assert.equal(result.duplicateSlugs[0].slug, "test-jersey");
  const collection = fixtureCollection();
  const imported = await runImport({ products: rows, validateProductFields, collection, client: fixtureClient(), apply: true });
  assert.equal(imported.aborted, true);
  assert.equal(collection.inserted.length, 0);
});

test("aborts when a slug already exists in MongoDB", async () => {
  const collection = fixtureCollection([{ slug: "test-jersey" }]);
  const imported = await runImport({ products: [product()], validateProductFields, collection, client: fixtureClient(), apply: true });
  assert.deepEqual(imported.existingSlugConflicts, ["test-jersey"]);
  assert.equal(imported.insertedCount, 0);
  assert.equal(collection.inserted.length, 0);
});

test("default dry run checks conflicts but never starts a write transaction", async () => {
  const collection = fixtureCollection();
  const client = fixtureClient();
  const imported = await runImport({ products: [product()], validateProductFields, collection, client });
  assert.equal(imported.applied, false);
  assert.equal(imported.insertedCount, 0);
  assert.equal(collection.inserted.length, 0);
  assert.equal(client.state.started, 0);
});

test("successful apply inserts validated documents with BSON dates in one transaction", async () => {
  const collection = fixtureCollection();
  const client = fixtureClient();
  const timestamp = new Date("2026-11-08T10:00:00.000Z");
  const imported = await runImport({ products: [product()], validateProductFields, collection, client, apply: true, now: () => timestamp });
  assert.equal(imported.insertedCount, 1);
  assert.equal(imported.applied, true);
  assert.equal(collection.inserted.length, 1);
  assert.ok(collection.inserted[0].createdAt instanceof Date);
  assert.ok(collection.inserted[0].updatedAt instanceof Date);
  assert.equal(collection.inserted[0]._id, undefined);
  assert.equal(client.state.transactions, 1);
  assert.equal(client.state.closed, 1);
});

test("fails closed without MongoDB transaction support", async () => {
  const collection = fixtureCollection();
  await assert.rejects(runImport({ products: [product()], validateProductFields, collection, client: {}, apply: true }), /transaction support is required/);
  assert.equal(collection.inserted.length, 0);
});
