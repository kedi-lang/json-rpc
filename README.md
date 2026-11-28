# Kedi JSON-RPC

The bridge protocol of [Kedi](https://github.com/kedi-lang/kedi): how Kedi runs an
agent framework or harness written in any language, over JSON-RPC 2.0 on the bridge's
stdio.

Kedi renders every model-visible text and keeps its guarantees: run budgets, approvals,
hooks, subagent limits, history, artifacts. A bridge transports Kedi's requests to its
backend and asks Kedi before every step a budget or permission can stop. In Kedi the
other side is `JsonRpcAdapter`; see
[JSON-RPC Bridges](https://kedi-lang.github.io/kedi-docs/adapter-development/json-rpc-bridges/).

## Layout

| Directory | Contents |
|---|---|
| `spec/` | The protocol, versioned, with its changelog |
| `schema/` | JSON Schema for every message; the TypeScript SDK's protocol types are generated from it |
| `fixtures/` | Language-neutral conformance scenarios (`v1/`) and handshakes (`handshake/`), shared with Kedi's tests and the SDKs |
| `testing/` | A fake Kedi to test and preflight bridges against |
| `ts/sdk/` | The TypeScript bridge SDK: `serve()`, preflight checks, diagnostics |
| `ts/reference/` | Kedi's reference bridge for OpenAI-compatible endpoints, on the SDK; Kedi ships it bundled |
| `ts/pi/` | The bridge for the [pi](https://pi.dev) coding agent, on pi's TypeScript SDK |
| `packages/pi/` | The `pi` Kedi package: `> import: pi`, then `> agent: pi` |
| `python/` | The Python bridge SDK (`kedi-bridge`): the same `serve()`, preflight and diagnostics, standard library only |
| `python/hermes/` | The bridge for [Hermes Agent](https://github.com/NousResearch/hermes-agent), on the Python SDK (in progress) |
| `python/fast-agent/` | The bridge for [fast-agent](https://fast-agent.ai), on the Python SDK |
| `packages/fast_agent/` | The `fast_agent` Kedi package: `> import: fast_agent`, then `> agent: fast_agent` |

Kedi ships the reference bridge bundled (`kedi/agent_adapter/adapters/jsonrpc/openai_chat_bridge.mjs`),
with copies of the schema, the fixtures and `testing/fake_kedi.py`; the `kedi` workflow checks
that each copy matches its source here.

## Status

Protocol version 1 is experimental: it may change without a compatibility promise until
Kedi marks it stable.

## License

Apache-2.0.
