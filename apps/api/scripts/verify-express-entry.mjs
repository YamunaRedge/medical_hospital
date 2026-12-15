import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const apiRoot = process.cwd();
const entryPoint = path.join(apiRoot, "dist", "express-server.js");

async function getFreePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert(address && typeof address === "object");
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

async function waitForResponse(child, url, output) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) throw new Error("Compiled Express entry exited before listening");
    try {
      return await fetch(url);
    } catch {
      await delay(100);
    }
  }
  throw new Error(`Compiled Express entry did not listen; captured ${output.length} log characters`);
}

async function runScenario(overrides) {
  const port = await getFreePort();
  const storageRoot = await mkdtemp(path.join(os.tmpdir(), "nmh-express-entry-"));
  const output = [];
  const child = spawn(process.execPath, [entryPoint], {
    cwd: apiRoot,
    env: {
      ...process.env,
      NODE_ENV: "test",
      LOG_LEVEL: "info",
      API_HOST: "127.0.0.1",
      PORT: String(port),
      LOCAL_STORAGE_PATH: storageRoot,
      DATABASE_URL: "",
      DB_HOST: "",
      DB_PORT: "",
      DB_NAME: "",
      DB_USER: "",
      DB_PASSWORD: "",
      MIGRATION_DATABASE_URL: "",
      ...overrides,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk) => output.push(chunk));
  child.stderr.on("data", (chunk) => output.push(chunk));

  try {
    await new Promise((resolve, reject) => {
      child.once("spawn", resolve);
      child.once("error", reject);
    });
    const health = await waitForResponse(child, `http://127.0.0.1:${port}/healthz`, output);
    const readiness = await fetch(`http://127.0.0.1:${port}/readyz`);
    return {
      healthStatus: health.status,
      readinessStatus: readiness.status,
      readiness: await readiness.json(),
      logs: output.join(""),
    };
  } finally {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, "exit").then(() => true);
      child.kill();
      const stopped = await Promise.race([exited, delay(3000).then(() => false)]);
      if (!stopped) {
        child.kill("SIGKILL");
        await Promise.race([exited, delay(1000)]);
      }
    }
    await rm(storageRoot, { recursive: true, force: true });
  }
}

const migrationOnly = await runScenario({
  MIGRATION_DATABASE_URL: "postgresql://migration-only-canary",
});
assert.equal(migrationOnly.healthStatus, 200);
assert.equal(migrationOnly.readinessStatus, 503);
assert.equal(migrationOnly.readiness.checks.database.error, "Database is not configured");
assert.match(migrationOnly.logs, /"configurationSource":"missing"/);
assert.match(migrationOnly.logs, /"migrationDatabaseUrlPresent":true/);
assert.match(migrationOnly.logs, /"poolInitialized":false/);
assert.doesNotMatch(migrationOnly.logs, /migration-only-canary/);

const unreachableDatabase = await runScenario({
  DB_HOST: "127.0.0.1",
  DB_PORT: "1",
  DB_NAME: "nmh_test",
  DB_USER: "nmh_app",
  DB_PASSWORD: "local-only-password-canary",
});
assert.equal(unreachableDatabase.healthStatus, 200);
assert.equal(unreachableDatabase.readinessStatus, 503);
assert.equal(unreachableDatabase.readiness.checks.database.error, "ECONNREFUSED");
assert.match(unreachableDatabase.logs, /"dbHostPresent":true/);
assert.match(unreachableDatabase.logs, /"dbPortValid":true/);
assert.match(unreachableDatabase.logs, /"dbNamePresent":true/);
assert.match(unreachableDatabase.logs, /"dbUserPresent":true/);
assert.match(unreachableDatabase.logs, /"dbPasswordPresent":true/);
assert.match(unreachableDatabase.logs, /"poolInitialized":true/);
assert.match(unreachableDatabase.logs, /"databaseStatus":"connection_failed"/);
assert.doesNotMatch(unreachableDatabase.logs, /local-only-password-canary/);

console.log("Compiled Express entry checks passed without using production credentials.");
