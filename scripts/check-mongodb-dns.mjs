import dns from "node:dns";
import { resolveSrv } from "node:dns/promises";
import { resolveAtlasSrvRecordsOverHttps } from "../src/lib/local-mongodb-dns.mjs";

const srvName = "_mongodb._tcp.dripble.tftq8zq.mongodb.net";
const timeoutMs = 8_000;

console.log("Node runtime:", process.execPath, process.version);
const defaultServers = dns.getServers();
console.log("Default DNS servers:", defaultServers);

try {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
} catch (error) {
  console.error("dns.setServers failed:", error);
  process.exitCode = 1;
} 

console.log("DNS servers after setServers:", dns.getServers());
console.log(`Resolving ${srvName} directly over DNS (timeout ${timeoutMs}ms)...`);

let timeout;
try {
  const records = await Promise.race([
    resolveSrv(srvName),
    new Promise((_, reject) => {
      timeout = setTimeout(() => {
        const error = new Error(`SRV lookup exceeded ${timeoutMs}ms`);
        error.code = "DIAGNOSTIC_TIMEOUT";
        reject(error);
      }, timeoutMs);
    }),
  ]);
  console.log("SRV lookup succeeded:", records);
} catch (error) {
  console.error("SRV lookup failed:", {
    code: error?.code,
    errno: error?.errno,
    syscall: error?.syscall,
    hostname: error?.hostname,
    message: error?.message,
  });
  // The later HTTPS DNS fallback is the application path. A direct DNS error
  // is diagnostic information; only failure of that fallback should fail the
  // overall command.
} finally {
  clearTimeout(timeout);
}

// Restore Node's configured list before the HTTPS probe. The app fallback
// does not call setServers; this keeps the two tests independent.
dns.setServers(defaultServers);
console.log("DNS servers restored before HTTPS probe:", dns.getServers());
console.log("Resolving Atlas SRV/TXT records over DNS-over-HTTPS...");
try {
  const { records, txtOptions } = await resolveAtlasSrvRecordsOverHttps("dripble.tftq8zq.mongodb.net");
  console.log("DNS-over-HTTPS SRV records:", records);
  console.log("DNS-over-HTTPS TXT option names:", [...txtOptions.keys()]);
} catch (error) {
  console.error("DNS-over-HTTPS lookup failed:", {
    code: error?.cause?.code ?? error?.code,
    message: error?.message,
  });
  process.exitCode = 1;
}
