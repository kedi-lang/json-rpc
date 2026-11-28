# Kedi's reference bridge

A Kedi JSON-RPC bridge for OpenAI-compatible chat endpoints, written with the [SDK](../sdk).
Kedi ships it bundled as `openai_chat_bridge.mjs`: `reference_bridge_command(base_url)` starts
it, and Kedi's own tests, its conformance kit and the fixtures here run against it.

```sh
node openai_chat_bridge.ts --base-url http://127.0.0.1:8080/v1 [--mode native|protocol]
node openai_chat_bridge.ts --check            # the preflight: the fixtures, in test mode
npm run build                                 # dist/openai_chat_bridge.mjs, Node 20 on
```

`--mode native` (the default) sends Kedi's tools and output schema as native fields and offers
the tools of the run's stdio MCP servers; `--mode protocol` sends nothing extra, since Kedi's
protocol parts are already in its system text. The fixtures script native replies, so protocol
mode serves with only its handshake checked.

## Updating Kedi's copy

Kedi's copy is the bundle, byte for byte: the `kedi` workflow builds it here and compares. After
a change, run `npm run build` and copy `dist/openai_chat_bridge.mjs` to Kedi's
`src/kedi/agent_adapter/adapters/jsonrpc/`.
