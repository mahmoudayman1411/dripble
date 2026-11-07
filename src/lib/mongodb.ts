
import "server-only";
import dns from "node:dns";
import { initializeLocalMongoUri } from "@/lib/local-mongodb-dns.mjs";
import { MongoClient, ServerApiVersion } from "mongodb";

const options = {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
};

const globalWithMongo = globalThis as typeof globalThis & {
  _mongoClientPromise?: Promise<MongoClient>;
  __localMongoDnsInitialized?: boolean;
};

let localMongoClientPromise: Promise<MongoClient> | undefined;

/** Connects on first database use and shares the in-flight or established client. */
export function getMongoClient(): Promise<MongoClient> {
  const cachedPromise = globalWithMongo._mongoClientPromise ?? localMongoClientPromise;
  if (cachedPromise) return cachedPromise;

  const connectionUri = process.env.MONGODB_URI;
  if (!connectionUri) {
    throw new Error("Please add MONGODB_URI to .env.local");
  }

  if (
    process.env.NODE_ENV === "development" &&
    process.env.MONGODB_DNS_DIAGNOSTICS === "true"
  ) {
    console.info("[mongo-dns] MongoDB connection starting", {
      nodeEnv: process.env.NODE_ENV,
      publicDnsEnabled: process.env.MONGODB_USE_PUBLIC_DNS === "true",
      serversBeforeConnect: dns.getServers(),
      initializerExecuted: globalWithMongo.__localMongoDnsInitialized === true,
    });
  }

  const clientPromise = initializeLocalMongoUri(connectionUri).then((resolvedUri: string) => {
    if (
      process.env.NODE_ENV === "development" &&
      process.env.MONGODB_DNS_DIAGNOSTICS === "true"
    ) {
      console.info("[mongo-dns] MongoClient.connect is starting", {
        nodeEnv: process.env.NODE_ENV,
        publicDnsEnabled: process.env.MONGODB_USE_PUBLIC_DNS === "true",
        initializerExecuted: globalWithMongo.__localMongoDnsInitialized === true,
        serversBeforeConnect: dns.getServers(),
      });
    }
    return new MongoClient(resolvedUri, options).connect();
  });

  localMongoClientPromise = clientPromise;
  globalWithMongo._mongoClientPromise = clientPromise;
  void clientPromise.catch(() => {
    if (localMongoClientPromise === clientPromise) localMongoClientPromise = undefined;
    if (globalWithMongo._mongoClientPromise === clientPromise) globalWithMongo._mongoClientPromise = undefined;
  });

  return clientPromise;
}
