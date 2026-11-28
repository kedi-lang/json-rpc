// The handshake rules at compile time: `tsc` (npm run check) fails if a broken handshake
// compiles, or a valid one does not.

import { defineHandshake } from "../src/handshake.ts";

const backend = { name: "probe" };

defineHandshake({ backend, kind: "agent-harness", capabilities: { tools: true, governed: true, subagents: true, liveInput: true, interrupt: true } });
defineHandshake({ backend, kind: "agent-harness", capabilities: { mediaInput: true }, mediaKinds: ["image"] });
defineHandshake({ backend, kind: "agent-harness", capabilities: { nativeTools: true }, mcp: { transports: ["stdio"] } });
defineHandshake({ backend, kind: "agent-harness", capabilities: { sessions: true }, compaction: { threshold: true } });
defineHandshake({ backend, kind: "agent-harness", capabilities: { tools: true }, codemode: { language: "javascript" } });

// @ts-expect-error KB001: subagents needs governed
defineHandshake({ backend, kind: "agent-harness", capabilities: { subagents: true } });
// @ts-expect-error KB002: liveInput needs subagents
defineHandshake({ backend, kind: "agent-harness", capabilities: { governed: true, liveInput: true } });
// @ts-expect-error KB003: interrupt needs liveInput
defineHandshake({ backend, kind: "agent-harness", capabilities: { governed: true, subagents: true, interrupt: true } });
// @ts-expect-error KB004: mediaInput needs mediaKinds
defineHandshake({ backend, kind: "agent-harness", capabilities: { mediaInput: true } });
// @ts-expect-error KB007: mcp needs nativeTools
defineHandshake({ backend, kind: "agent-harness", capabilities: {}, mcp: { transports: ["stdio"] } });
// @ts-expect-error KB011: compaction needs sessions
defineHandshake({ backend, kind: "agent-harness", capabilities: {}, compaction: { threshold: true } });
// @ts-expect-error KB012: codemode needs tools
defineHandshake({ backend, kind: "agent-harness", capabilities: {}, codemode: { language: "python" } });
