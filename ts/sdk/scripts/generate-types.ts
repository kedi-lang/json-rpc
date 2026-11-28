// Generates the protocol's types from schema/v1/protocol.json, the protocol's one source.
//   node scripts/generate-types.ts          write src/protocol.generated.ts
//   node scripts/generate-types.ts --check  fail if it is out of date
// The SDK's own types (types.ts, handshake.ts) are checked against these at compile time, in
// test/schema-types.ts: tsc fails when they drift.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "json-schema-to-typescript";

const here = dirname(fileURLToPath(import.meta.url));
const source = join(here, "..", "..", "..", "schema", "v1", "protocol.json");
const target = join(here, "..", "src", "protocol.generated.ts");
const schema = JSON.parse(readFileSync(source, "utf8"));
// Every definition becomes a named type; the root itself holds nothing.
const root = { title: "Protocol", type: "object" as const, additionalProperties: false, $defs: schema.$defs };
const body = await compile(root, "Protocol", {
  bannerComment: "",
  unreachableDefinitions: true,
  additionalProperties: false,
  strictIndexSignatures: true,
});
const cleaned = body
  .replace(/export interface Protocol \{\}\n/, "")
  .replace(/^ \*\n \* This interface was referenced by `Protocol`'s JSON-Schema\n \* via the `definition` "\w+".\n/gm, "")
  .replace(/^\/\*\*\n \* This interface was referenced by `Protocol`'s JSON-Schema\n \* via the `definition` "\w+".\n \*\/\n/gm, "");
const text = `// Generated from schema/v1/protocol.json by scripts/generate-types.ts; do not edit.\n\n${cleaned}`;
if (process.argv.includes("--check")) {
  if (readFileSync(target, "utf8") !== text) {
    console.error("src/protocol.generated.ts is out of date: run node scripts/generate-types.ts");
    process.exit(1);
  }
} else {
  writeFileSync(target, text);
}
