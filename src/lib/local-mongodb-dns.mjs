import dns from "node:dns";

const DOH_ENDPOINT = "https://dns.google/resolve";
const DOH_TIMEOUT_MS = 8_000;
const state = globalThis;

function localOverrideEnabled() {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.MONGODB_USE_PUBLIC_DNS === "true"
  );
}

function diagnosticsEnabled() {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.MONGODB_DNS_DIAGNOSTICS === "true"
  );
}

async function queryDnsOverHttps(name, type) {
  const url = new URL(DOH_ENDPOINT);
  url.searchParams.set("name", name);
  url.searchParams.set("type", type);

  const response = await fetch(url, {
    headers: { accept: "application/dns-json" },
    signal: AbortSignal.timeout(DOH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`DNS-over-HTTPS request failed with HTTP ${response.status}.`);
  }

  const result = await response.json();
  if (result.Status !== 0) {
    throw new Error(`DNS-over-HTTPS ${type} query returned DNS status ${result.Status}.`);
  }
  return result.Answer ?? [];
}

function parseTxtData(data) {
  const chunks = [...data.matchAll(/"((?:\\.|[^"\\])*)"/g)].map((match) =>
    match[1].replaceAll('\\"', '"').replaceAll("\\\\", "\\"),
  );
  const text = chunks.length > 0 ? chunks.join("") : data;
  return new URLSearchParams(text);
}

export async function resolveAtlasSrvRecordsOverHttps(clusterHost) {
  const [srvAnswers, txtAnswers] = await Promise.all([
    queryDnsOverHttps(`_mongodb._tcp.${clusterHost}`, "SRV"),
    queryDnsOverHttps(clusterHost, "TXT"),
  ]);

  const records = srvAnswers
    .filter(({ type }) => type === 33)
    .map(({ data }) => {
      const [priorityText, weightText, portText, targetText] = data.trim().split(/\s+/);
      const priority = Number(priorityText);
      const weight = Number(weightText);
      const port = Number(portText);
      const target = targetText?.replace(/\.$/, "").toLowerCase();
      if (
        !Number.isInteger(priority) ||
        !Number.isInteger(weight) ||
        !Number.isInteger(port) ||
        port < 1 ||
        port > 65535 ||
        !target?.endsWith(".mongodb.net")
      ) {
        throw new Error("Atlas SRV response contained an invalid target record.");
      }
      return { priority, weight, port, target };
    });

  if (records.length === 0) {
    throw new Error("Atlas SRV query returned no connection targets.");
  }

  const txtOptions = new URLSearchParams();
  for (const answer of txtAnswers.filter(({ type }) => type === 16)) {
    for (const [key, value] of parseTxtData(answer.data)) {
      if (["authSource", "replicaSet", "loadBalanced"].includes(key)) {
        txtOptions.set(key, value);
      }
    }
  }

  return { records, txtOptions };
}

function toStandardMongoUri(uri, records, txtOptions) {
  const parsed = new URL(uri);
  if (parsed.protocol !== "mongodb+srv:") return uri;
  if (parsed.port) throw new Error("mongodb+srv URIs cannot include an explicit port.");

  const userInfo = parsed.username
    ? `${parsed.username}${parsed.password ? `:${parsed.password}` : ""}@`
    : "";
  const hosts = records.map(({ target, port }) => `${target}:${port}`).join(",");
  const options = new URLSearchParams(parsed.searchParams);
  for (const [key, value] of txtOptions) {
    if (!options.has(key)) options.set(key, value);
  }
  if (!options.has("tls")) options.set("tls", "true");

  const query = options.size ? `?${options.toString()}` : "";
  return `mongodb://${userInfo}${hosts}${parsed.pathname}${query}`;
}

export function initializeLocalMongoUri(uri) {
  if (!localOverrideEnabled()) return Promise.resolve(uri);

  if (!state.__localMongoUriPromise) {
    const before = dns.getServers();
    if (diagnosticsEnabled()) {
      console.info("[mongo-dns] local HTTPS resolver initialization started", {
        nodeEnv: process.env.NODE_ENV,
        publicDnsEnabled: true,
        serversBefore: before,
      });
    }

    const match = /^mongodb\+srv:\/\/[^/?#]+/.exec(uri);
    if (!match) {
      state.__localMongoUriPromise = Promise.resolve(uri);
    } else {
      const clusterHost = new URL(uri).hostname;
      state.__localMongoUriPromise = resolveAtlasSrvRecordsOverHttps(clusterHost)
        .then(({ records, txtOptions }) => {
          state.__localMongoDnsInitialized = true;
          const standardUri = toStandardMongoUri(uri, records, txtOptions);
          if (diagnosticsEnabled()) {
            console.info("[mongo-dns] local HTTPS resolver initialization completed", {
              nodeEnv: process.env.NODE_ENV,
              publicDnsEnabled: true,
              serversAfter: dns.getServers(),
              srvRecordCount: records.length,
              txtOptionNames: [...txtOptions.keys()],
            });
          }
          return standardUri;
        })
        .catch((error) => {
          if (diagnosticsEnabled()) {
            console.error("[mongo-dns] local HTTPS resolver initialization failed", {
              code: error?.cause?.code ?? error?.code,
              message: error?.message,
            });
          }
          throw error;
        });
    }
  }

  return state.__localMongoUriPromise;
}
