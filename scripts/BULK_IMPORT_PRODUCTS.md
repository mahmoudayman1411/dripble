# Local product bulk import

Prepare a JSON file containing an array of product objects. Start with `bulk-import-products.example.json` and replace its sample data. Each object must use the Admin product API fields: `name`, `slug`, `description`, `category`, `club`, `season`, `price`, `purchaseCost`, `hasOffer`, `offerPrice`, `sizes`, `images`, `featured`, and `isActive`. Do not include `_id`, timestamps, or extra fields. Image entries must already be reachable HTTP/HTTPS URLs; this importer does not upload or alter images.

Set `MONGODB_URI` and `MONGODB_DB` in local `.env.local` (or the project's local environment file). The target is exactly the database named by `MONGODB_DB`; inspect that name locally before running. The importer loads local env files with Next's `@next/env` and never prints the URI.

Run a dry run first:

```powershell
npm run products:import:dry-run -- --file .\products.json
```

Review the validation and slug-conflict summary. To write, pass the explicit apply flag:

```powershell
npm run products:import:apply -- --file .\products.json
```

The script validates all records with the existing `validateProductFields`, rejects extra fields, checks duplicate file slugs and existing product slugs, and aborts on any issue before writing. Apply repeats the database slug check inside a MongoDB transaction and performs one ordered `insertMany` in that transaction. The MongoDB Atlas deployment must support multi-document transactions (replica set or sharded cluster). If transactions are unavailable, the import fails closed rather than falling back to non-atomic writes. Existing documents are never updated or deleted. The unique product slug index remains the final concurrency safeguard.

Use a disposable test database for importer tests; do not run tests with production credentials or point the importer at production until the data and target have been reviewed.
