import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import readline from "node:readline";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverPath = path.join(__dirname, "index.mjs");

const child = spawn(process.execPath, [serverPath], {
  stdio: ["pipe", "pipe", "pipe"],
  env: { ...process.env, CLEARPIX_API_KEY: "" },
});

const rl = readline.createInterface({ input: child.stdout });
const pending = new Map();

rl.on("line", (line) => {
  const msg = JSON.parse(line);
  if (pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
});

let nextId = 1;
function rpc(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${method}`)), 5000);
    pending.set(id, (msg) => {
      clearTimeout(timer);
      resolve(msg);
    });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
  });
}

try {
  // 1. Initialize handshake
  const initRes = await rpc("initialize", {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "test-harness", version: "1.0.0" },
  });
  assert.equal(initRes.result.serverInfo.name, "clearpix-mcp-server");
  assert.equal(initRes.result.protocolVersion, "2025-03-26");

  // 2. Ping
  const pingRes = await rpc("ping");
  assert.deepEqual(pingRes.result, {});

  // 3. Tools list
  const listRes = await rpc("tools/list");
  assert.equal(listRes.result.tools.length, 9);
  const names = listRes.result.tools.map((t) => t.name);
  assert.ok(names.includes("clearpix_estimate_cost"));
  assert.ok(names.includes("clearpix_upscale_image"));
  assert.ok(names.includes("clearpix_depixelate_image"));
  assert.ok(names.includes("clearpix_upscale_video"));
  assert.ok(names.includes("clearpix_get_job"));

  // 4. Offline Seedance 2.6 4K estimator (30 x 15s clips)
  const estRes = await rpc("tools/call", {
    name: "clearpix_estimate_cost",
    arguments: {
      task: "video_upscale_4k",
      count: 30,
      duration_sec: 15,
      ai_video_source: "seedance_2_6",
    },
  });
  assert.equal(estRes.result.isError, false);
  const estData = JSON.parse(estRes.result.content[0].text);
  assert.equal(estData.credits_per_unit, 8);
  assert.equal(estData.total_credits, 240);
  assert.ok(estData.ai_video_4k_savings.estimated_savings_percent > 88);

  // 5. Offline 2K clip estimator fits in 20 free credits (5 x 15s = 20 cr)
  const est2k = await rpc("tools/call", {
    name: "clearpix_estimate_cost",
    arguments: { task: "video_upscale_2k", count: 5, duration_sec: 15 },
  });
  assert.equal(est2k.result.isError, false);
  const est2kData = JSON.parse(est2k.result.content[0].text);
  assert.equal(est2kData.total_credits, 20);
  assert.equal(est2kData.fits_in_20_free_signup_credits, true);

  // 6. Clean auth error when CLEARPIX_API_KEY is unset
  const authErr = await rpc("tools/call", {
    name: "clearpix_get_account",
    arguments: {},
  });
  assert.equal(authErr.result.isError, true);
  assert.match(authErr.result.content[0].text, /CLEARPIX_API_KEY/);

  console.log("ALL 6 CLEARPIX MCP STDIO TESTS PASSED (9 tools, Seedance 2.6 math, auth guard verified).");
} finally {
  child.kill();
}
