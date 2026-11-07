import { randomBytes, scryptSync } from "node:crypto";

if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== "function") {
  console.error("Run this command in an interactive terminal so the password is not echoed.");
  process.exit(1);
}

process.stdout.write("Admin password (input hidden): ");
process.stdin.setRawMode(true);
process.stdin.resume();
process.stdin.setEncoding("utf8");

let password = "";
function finish() {
  process.stdin.setRawMode(false);
  process.stdin.pause();
  process.stdin.removeListener("data", onData);
}

function onData(key) {
  if (key === "\u0003") {
    finish();
    process.stdout.write("\nCancelled.\n");
    process.exit(130);
  }
  if (key === "\r" || key === "\n") {
    if (password.length < 12) {
      finish();
      process.stdout.write("\nUse a password with at least 12 characters. No hash was generated.\n");
      process.exitCode = 1;
      return;
    }
    const salt = randomBytes(16).toString("base64url");
    const hash = scryptSync(password, Buffer.from(salt, "base64url"), 64).toString("base64url");
    password = "";
    finish();
    process.stdout.write(`\nADMIN_PASSWORD_HASH=scrypt:${salt}:${hash}\n`);
    return;
  }
  if (key === "\u007f" || key === "\b") {
    password = password.slice(0, -1);
    return;
  }
  if (!key.startsWith("\u001b") && key >= " ") password += key;
}

process.stdin.on("data", onData);
