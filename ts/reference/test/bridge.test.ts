// The reference bridge as Kedi starts it: native mode passes its preflight; protocol mode, whose
// model writes Kedi's protocol as text, serves with only its handshake checked.

import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const BRIDGE = join(dirname(fileURLToPath(import.meta.url)), "..", "openai_chat_bridge.ts");
const env = { ...process.env, KEDI_BRIDGE_CACHE: mkdtempSync(join(tmpdir(), "kedi-reference-")) };

test("native mode passes its preflight", () => {
  const checked = spawnSync(process.execPath, [BRIDGE, "--check", "--diagnostics", "json"], { env, encoding: "utf8" });
  const report = JSON.parse(checked.stdout);
  assert.equal(report.ok, true, checked.stdout);
  assert.ok(report.passed.includes("live-input") && report.passed.includes("history-processing"));
  assert.equal(checked.status, 0);
});

test("protocol mode serves without native tool calling", async () => {
  const bridge = spawn(process.execPath, [BRIDGE, "--mode", "protocol", "--base-url", "http://127.0.0.1:9/v1"], { env });
  bridge.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: 1, client: { name: "test" } } })}\n`);
  const line = await new Promise<string>((resolve) => {
    let buffered = "";
    bridge.stdout.on("data", (chunk: Buffer) => {
      buffered += chunk;
      if (buffered.includes("\n")) resolve(buffered.slice(0, buffered.indexOf("\n")));
    });
  });
  bridge.kill();
  const { result } = JSON.parse(line);
  assert.equal(result.capabilities.nativeToolCalling, false);
  assert.equal(result.capabilities.nativeTools, false);
  assert.deepEqual(result.mcp.transports, []);
});
