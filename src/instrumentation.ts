/**
 * Next.js invokes register during server startup before serving requests.
 * Resolve Atlas SRV/TXT records over HTTPS during local server startup so
 * route-module evaluation cannot race connection setup. It is inert outside
 * opted-in development mode.
 */
export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NODE_ENV === "development" &&
    process.env.MONGODB_USE_PUBLIC_DNS === "true" &&
    process.env.MONGODB_URI
  ) {
    const { initializeLocalMongoUri } = await import("./lib/local-mongodb-dns.mjs");
    await initializeLocalMongoUri(process.env.MONGODB_URI);
  }
}
