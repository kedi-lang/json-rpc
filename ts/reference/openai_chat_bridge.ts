// Kedi JSON-RPC bridge (protocol version 1) for an OpenAI-compatible chat endpoint, written with
// the SDK. Kedi ships it bundled (npm run build) as its reference bridge, openai_chat_bridge.mjs.
//
// Kedi renders every model-visible text; this bridge transports it. It sends Kedi's system
// text and prompt verbatim, Kedi's tools and output schema as native fields (--mode native)
// or nothing extra (--mode protocol: Kedi's protocol parts are already in the system text),
// and calls Kedi tools back with tool/call. It writes no instructions of its own.
//
// It is governed: the SDK asks Kedi (budget/admit) before every request to the endpoint, and
// the bridge makes no requests of its own besides those: no retries. With fallbackModels it
// tries the next model when a request fails, each attempt admitted like any other request.
//
// With --image-output it asks image models to draw (OpenRouter's chat completions: modalities
// image, message.images); with --audio-output it asks audio models to speak (OpenAI's chat
// completions audio). Both need --mode native.
//
// Usage: node openai_chat_bridge.mjs --base-url URL [--mode native|protocol]
//        [--api-key-env NAME] [--max-steps N] [--image-output] [--audio-output]
//        node openai_chat_bridge.mjs --check [--diagnostics json]
//
// In native mode it connects stdio MCP servers (> mcp:) for each run and offers their tools,
// each call going through Kedi's hooks, approval, tool-attempt budget and artifact admission.
// stdout carries only protocol frames; diagnostics go to stderr.

import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import {
  defineHandshake,
  ErrorCode,
  type Json,
  type JsonObject,
  type McpServer,
  type ModelCall,
  type ModelRequest,
  type Run,
  type RunAnswer,
  type RunParams,
  RpcError,
  serve,
  type TranscriptMessage,
  type TranscriptPart,
  type Usage,
} from "../sdk/src/index.ts";

function option(name: string, fallback?: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

const baseUrl = option("base-url");
const mode = option("mode", "native");
const apiKey = process.env[option("api-key-env", "OPENAI_API_KEY")!] ?? "unused";
const maxSteps = Number(option("max-steps", "8"));
const native = mode === "native";
const imageOutput = native && process.argv.includes("--image-output");
const audioOutput = native && process.argv.includes("--audio-output");

function log(...parts: unknown[]): void {
  process.stderr.write(`[openai-chat-bridge] ${parts.join(" ")}\n`);
}

// Kedi's > settings: names this bridge applies, and the OpenAI fields they become.
const SETTINGS: Record<string, string> = {
  temperature: "temperature",
  max_tokens: "max_tokens",
  top_p: "top_p",
  seed: "seed",
  stop_sequences: "stop",
  presence_penalty: "presence_penalty",
  frequency_penalty: "frequency_penalty",
};
// Kedi's > effort: levels this bridge sends as reasoning_effort.
const EFFORT = ["minimal", "low", "medium", "high"] as const;

// The chat completions shapes this bridge uses.

interface ChatCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

type ChatPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content?: string | ChatPart[] | null;
  tool_calls?: ChatCall[];
  tool_call_id?: string;
  audio?: { data?: string };
  images?: { image_url?: { url?: string } }[];
}

interface ChatTool {
  type: "function";
  function: { name: string; description: string; parameters: Json };
}

interface ChatReply {
  choices: { message: ChatMessage }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
}

interface ChatBody {
  messages: ChatMessage[];
  tools?: ChatTool[];
  response_format?: { type: "json_schema"; json_schema: { name: string; schema: JsonObject } };
  modalities?: string[];
  audio?: { voice: string; format: "wav" };
  [field: string]: unknown;
}

async function post(body: ChatBody, model: string | null, signal: AbortSignal): Promise<ChatReply> {
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ ...body, model: model ?? "default", stream: false }),
    signal,
  });
  if (response.ok) return (await response.json()) as ChatReply;
  const failure = new RpcError(ErrorCode.runFailed, `model ${model ?? "default"} answered ${response.status}: ${await response.text()}`);
  log(failure.message);
  throw failure;
}

function text(content: ChatMessage["content"]): string {
  return typeof content === "string" ? content : "";
}

function calls(parts: TranscriptPart[]): ChatCall[] {
  return parts.flatMap((part) =>
    part.type === "toolCall" ? [{ id: part.id, type: "function" as const, function: { name: part.name, arguments: JSON.stringify(part.arguments) } }] : [],
  );
}

function chatToKedi(message: ChatMessage): TranscriptMessage {
  // A chat message in Kedi's schema; a test model gets media inline.
  if (message.role !== "user" || typeof message.content === "string") {
    return message.role === "user" ? { role: "user", parts: [{ type: "text", text: text(message.content) }] } : toKedi(message);
  }
  return {
    role: "user",
    parts: (message.content ?? []).map((part): TranscriptPart => {
      if (part.type === "text") return { type: "text", text: part.text };
      const found = /^data:([^;,]+);base64,(.*)$/s.exec(part.image_url.url);
      return found ? { type: "media", kind: "image", mediaType: found[1], data: found[2] } : { type: "media", kind: "image", url: part.image_url.url };
    }),
  };
}

function kediToChat(message: TranscriptMessage): ChatMessage {
  // The test model's answer as the endpoint's message.
  const said = message.parts.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("");
  const toolCalls = calls(message.parts);
  return { role: "assistant", content: said || null, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) };
}

type MediaInput = { type: "text"; text: string } | { type: "media"; data?: string; url?: string; mediaType?: string | null };

function userParts(content: MediaInput[]): ChatPart[] {
  // Kedi's layout of the user turn: text parts and images where their labels put them.
  return content.map((part) => {
    if (part.type === "text") return { type: "text", text: part.text };
    const url = part.data === undefined ? String(part.url) : `data:${part.mediaType};base64,${part.data}`;
    return { type: "image_url", image_url: { url } };
  });
}

// Transcript mode: Kedi holds the conversation in its own schema.

const mediaCache = new Map<string, JsonObject>();

async function mediaFor(run: Run, ref: string): Promise<JsonObject> {
  // The bytes of a conversation's media: ones seen before, or Kedi's copy.
  if (!mediaCache.has(ref)) mediaCache.set(ref, await run.media(ref));
  return mediaCache.get(ref)!;
}

async function fromTranscript(run: Run, history: TranscriptMessage[]): Promise<ChatMessage[]> {
  // Kedi's transcript as chat messages.
  const out: ChatMessage[] = [];
  for (const message of history) {
    const parts = message.parts;
    if (message.role === "user") {
      const content: ChatPart[] = [];
      for (const part of parts) {
        if (part.type === "text") content.push({ type: "text", text: part.text });
        if (part.type === "media") content.push(...userParts([(await mediaFor(run, String(part.ref))) as MediaInput]));
      }
      const plain = content.length === 1 && content[0].type === "text";
      out.push({ role: "user", content: plain ? (content[0] as { text: string }).text : content });
    } else if (message.role === "assistant") {
      const said = parts.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("");
      const toolCalls = calls(parts);
      out.push({ role: "assistant", content: said || null, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) });
    } else {
      for (const part of parts) {
        if (part.type !== "toolResult") continue;
        const content = typeof part.result === "string" ? part.result : JSON.stringify(part.result);
        out.push({ role: "tool", tool_call_id: part.id, content });
      }
    }
  }
  return out;
}

function toTranscript(params: RunParams, turn: ChatMessage[], withUser: boolean): TranscriptMessage[] {
  // Chat messages in Kedi's schema. The turn's own user message names its media by ref.
  const [first, ...rest] = turn;
  const user: TranscriptPart[] = params.userContent
    ? params.userContent.map((part) => (part.type === "text" ? { type: "text", text: part.text } : { type: "media", ref: part.name }))
    : [{ type: "text", text: params.user }];
  const head: TranscriptMessage[] = withUser ? [{ role: "user", parts: user }] : first ? [toKedi(first)] : [];
  return [...head, ...rest.map(toKedi)];
}

function toKedi(message: ChatMessage): TranscriptMessage {
  // One chat message in Kedi's schema.
  if (message.role === "tool") {
    return { role: "tool", parts: [{ type: "toolResult", id: String(message.tool_call_id), result: message.content as Json }] };
  }
  const parts: TranscriptPart[] = message.content ? [{ type: "text", text: String(message.content) }] : [];
  for (const call of message.tool_calls ?? []) {
    const args = JSON.parse(call.function.arguments || "{}") as Json;
    parts.push({ type: "toolCall", id: call.id, name: call.function.name, arguments: args });
  }
  return { role: message.role as "user" | "assistant", parts };
}

function answerText(answer: JsonObject): string {
  // A previous answer, replayed before Kedi's correction, as the model wrote it.
  if ("invalid" in answer) return String(answer.invalid);
  if (!native) return JSON.stringify({ action: "final", ...answer });
  return "text" in answer ? String(answer.text) : JSON.stringify(answer.data);
}

class McpClient {
  // One stdio MCP server for the run: JSON-RPC, one message per line.
  readonly #child: ChildProcessWithoutNullStreams;
  #next = 1;
  readonly #pending = new Map<number, { resolve: (value: JsonObject) => void; reject: (error: Error) => void }>();

  constructor(server: McpServer) {
    this.#child = spawn(String(server.command), server.args ?? [], {
      env: { ...process.env, ...(server.env ?? {}) },
      stdio: ["pipe", "pipe", "inherit"],
    }) as unknown as ChildProcessWithoutNullStreams;
    let buffered = "";
    this.#child.stdout.setEncoding("utf8");
    this.#child.stdout.on("data", (chunk: string) => {
      buffered += chunk;
      let end;
      while ((end = buffered.indexOf("\n")) !== -1) {
        const line = buffered.slice(0, end);
        buffered = buffered.slice(end + 1);
        if (!line.trim()) continue;
        const message = JSON.parse(line) as { id?: number; result?: JsonObject; error?: { message: string } };
        const waiter = this.#pending.get(Number(message.id));
        if (!waiter) continue;
        this.#pending.delete(Number(message.id));
        if (message.error) waiter.reject(new Error(message.error.message));
        else waiter.resolve(message.result ?? {});
      }
    });
    const fail = (error: Error) => {
      for (const waiter of this.#pending.values()) waiter.reject(error);
      this.#pending.clear();
    };
    this.#child.on("error", fail);
    this.#child.on("exit", () => fail(new Error(`MCP server ${server.command} exited`)));
  }

  #write(message: JsonObject): void {
    this.#child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
  }

  #request(method: string, params: JsonObject): Promise<JsonObject> {
    const id = this.#next++;
    this.#write({ id, method, params });
    return new Promise((resolve, reject) => this.#pending.set(id, { resolve, reject }));
  }

  async start(): Promise<{ name: string; description?: string; inputSchema: Json }[]> {
    const client = { name: "openai-chat-bridge", version: "1" };
    await this.#request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: client });
    this.#write({ method: "notifications/initialized", params: {} });
    return ((await this.#request("tools/list", {})).tools ?? []) as unknown as { name: string; description?: string; inputSchema: Json }[];
  }

  async call(name: string, args: JsonObject): Promise<Json> {
    const reply = await this.#request("tools/call", { name, arguments: args });
    const content = (reply.content ?? []) as { type: string; text?: string }[];
    const said = content.flatMap((part) => (part.type === "text" ? [String(part.text)] : [])).join("\n");
    if (reply.isError) throw new Error(said || `MCP tool ${name} failed`);
    return (reply.structuredContent as Json | undefined) ?? said;
  }

  close(): void {
    this.#child.kill();
  }
}

async function run(bridgeRun: Run): Promise<RunAnswer> {
  // Connects the run's MCP servers, converses, and closes them.
  const params = bridgeRun.params;
  const clients: McpClient[] = [];
  const mcp = new Map<string, McpClient>();
  const definitions: ChatTool[] = [];
  try {
    for (const server of params.mcpServers ?? []) {
      const client = new McpClient(server);
      clients.push(client);
      for (const tool of await client.start()) {
        if (mcp.has(tool.name) || params.tools.some((kedi) => kedi.name === tool.name)) {
          throw new RpcError(ErrorCode.runFailed, `MCP tool ${tool.name} has the name of another tool`);
        }
        mcp.set(tool.name, client);
        definitions.push({ type: "function", function: { name: tool.name, description: tool.description ?? "", parameters: tool.inputSchema } });
      }
    }
    return await converse(bridgeRun, mcp, definitions);
  } finally {
    for (const client of clients) client.close();
  }
}

async function converse(bridgeRun: Run, mcp: Map<string, McpClient>, definitions: ChatTool[]): Promise<RunAnswer> {
  const params = bridgeRun.params;
  const messages: ChatMessage[] = [];
  if (params.system) messages.push({ role: "system", content: params.system });
  // Kedi holds the transcript, or, in a session, hands back the state this bridge returned.
  const transcript = Array.isArray(params.history);
  const history: ChatMessage[] = transcript
    ? await fromTranscript(bridgeRun, params.history!)
    : (((params.session?.state as JsonObject | null)?.messages as unknown as ChatMessage[] | undefined) ?? []);
  messages.push(...history);
  const turnStart = messages.length;
  messages.push({ role: "user", content: params.userContent ? userParts(params.userContent as MediaInput[]) : params.user });
  if (params.continuation) {
    messages.push({ role: "assistant", content: answerText(params.continuation.answer) });
    messages.push({ role: "user", content: params.continuation.message });
  }
  const body: ChatBody = { messages };
  for (const [name, value] of Object.entries(params.settings ?? {})) body[SETTINGS[name]] = value;
  if (params.effort) body.reasoning_effort = params.effort;
  if (native && params.tools.length + definitions.length) {
    body.tools = params.tools.map((tool) => ({
      type: "function" as const,
      function: { name: tool.name, description: tool.description ?? "", parameters: tool.inputSchema },
    }));
    body.tools.push(...definitions);
  }
  const output = params.output;
  const media = output?.media;
  if (media === "image") body.modalities = ["image", "text"];
  if (media === "audio") {
    body.modalities = ["text", "audio"];
    body.audio = { voice: output?.media === "audio" ? (output.voice ?? "alloy") : "alloy", format: "wav" };
  }
  // A drawing answers with an image; one that may name a request image writes its name.
  if (native && output && !media) {
    body.response_format = { type: "json_schema", json_schema: { name: output.toolName, schema: output.schema } };
  }
  // With a history processor, Kedi's processed conversation replaces ours before each request:
  // base is the processed part in Kedi's schema, and messages from mark on follow it.
  let base: TranscriptMessage[] = transcript ? params.history! : [];
  let mark = turnStart;
  let userPending = true;
  const kediTurn = (turn: ChatMessage[]) => toTranscript(params, turn, userPending);
  const finish = (result: RunAnswer, content: string | null): RunAnswer => {
    const turn: ChatMessage[] = [...messages.slice(turnStart), { role: "assistant", content }];
    const since: ChatMessage[] = [...messages.slice(mark), { role: "assistant", content }];
    if (params.processHistory) return { ...result, transcript: [...base, ...kediTurn(since)] };
    if (transcript) return { ...result, messages: toTranscript(params, turn, true) };
    if (!params.session) return result;
    return { ...result, state: { messages: [...history, ...turn] as unknown as Json } };
  };
  // What an interrupted attempt hands Kedi: the conversation so far, for the next attempt.
  bridgeRun.onInterrupt((): JsonObject => {
    if (params.processHistory) return { transcript: [...base, ...kediTurn(messages.slice(mark))] as unknown as Json };
    if (transcript) return { messages: toTranscript(params, messages.slice(turnStart), true) as unknown as Json };
    return params.session ? { state: { messages: [...history, ...messages.slice(turnStart)] as unknown as Json } } : {};
  });
  // Live input from Kedi joins the conversation before the next model request.
  bridgeRun.onInput((texts) => {
    for (const said of texts) messages.push({ role: "user", content: said });
  });
  const request: ModelRequest<ChatReply> = {
    send: (model, signal) => post(body, model, signal),
    describe: (): ModelCall => {
      const [system, ...rest] = messages[0]?.role === "system" ? messages : [null, ...messages];
      const format = body.response_format?.json_schema;
      return {
        system: system ? text(system.content) : null,
        messages: rest.map((message) => chatToKedi(message as ChatMessage)),
        tools: (body.tools ?? []).map((tool) => ({
          name: tool.function.name,
          description: tool.function.description,
          inputSchema: tool.function.parameters as JsonObject,
        })),
        output: format ? { schema: format.schema, toolName: format.name } : null,
      };
    },
    reply: (message, usage) => ({
      choices: [{ message: kediToChat(message) }],
      usage: { prompt_tokens: usage?.inputTokens ?? 0, completion_tokens: usage?.outputTokens ?? 0, total_tokens: usage?.totalTokens ?? 0 },
    }),
    usage: (reply): Usage => ({
      inputTokens: reply.usage?.prompt_tokens,
      outputTokens: reply.usage?.completion_tokens,
      totalTokens: reply.usage?.total_tokens,
    }),
    history: {
      get: () => [...base, ...kediTurn(messages.slice(mark))],
      set: async (kept) => {
        base = kept;
        userPending = false;
        const system = params.system ? 1 : 0;
        messages.splice(system, messages.length - system, ...(await fromTranscript(bridgeRun, base)));
        mark = messages.length;
      },
    },
  };
  for (let step = 0; step < maxSteps; step++) {
    const message = (await bridgeRun.modelRequest(request)).choices[0].message;
    if (native) {
      const toolCalls = message.tool_calls ?? [];
      const said = text(message.content);
      if (!toolCalls.length) {
        if (media) return finish(produced(message, output!), said);
        if (!output) return finish({ text: said }, said);
        try {
          return finish({ data: JSON.parse(said) as Json }, said);
        } catch (error) {
          return { invalid: said, error: String(error) };
        }
      }
      // The model's text alongside its tool calls, for Kedi's event observers.
      if (said) bridgeRun.event("message.completed", { messageId: `step-${step}`, text: said, phase: "commentary" });
      messages.push({ role: "assistant", content: message.content ?? null, tool_calls: toolCalls });
      for (const call of toolCalls) {
        const args = JSON.parse(call.function.arguments || "{}") as JsonObject;
        const client = mcp.get(call.function.name);
        // An MCP tool is this bridge's own: Kedi's hooks, approval, budget and artifacts apply.
        const outcome = client
          ? await bridgeRun.nativeTool(
              { callId: call.id, name: call.function.name, arguments: args, origin: "mcp", risk: "mutating" },
              (approved) => client.call(call.function.name, approved),
            )
          : await bridgeRun.callTool(call.id, call.function.name, args);
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(outcome) });
      }
      continue;
    }
    const said = text(message.content);
    let action: JsonObject;
    try {
      action = JSON.parse(said) as JsonObject;
    } catch (error) {
      return { invalid: said, error: String(error) };
    }
    if (action.action === "final") {
      const result: RunAnswer = output ? { data: action.data as Json } : { text: String(action.text) };
      return finish(result, said);
    }
    if (action.action !== "call_tool") {
      return { invalid: said, error: `unknown action ${JSON.stringify(action.action)}` };
    }
    messages.push({ role: "assistant", content: said });
    const callId = String(action.callId);
    const outcome = await bridgeRun.callTool(callId, String(action.name), (action.arguments ?? {}) as JsonObject);
    messages.push({ role: "tool", tool_call_id: callId, content: JSON.stringify(outcome) });
  }
  throw new RpcError(ErrorCode.runFailed, `no final answer after ${maxSteps} model requests`);
}

function produced(message: ChatMessage, output: NonNullable<RunParams["output"]>): RunAnswer {
  // The run's answer for a media output: the image or speech the model made, or, for an image
  // that may name one of the request, the name it wrote.
  const said = text(message.content);
  const parts = said ? [{ type: "text" as const, text: said }] : [];
  if (output.media === "audio" && message.audio?.data) {
    return { content: [...parts, { type: "media", kind: "audio", mediaType: "audio/wav", data: message.audio.data }] };
  }
  const url = message.images?.[0]?.image_url?.url;
  if (output.media === "image" && url) {
    const found = /^data:([^;,]+);base64,(.*)$/s.exec(url);
    const part = found ? { type: "media" as const, kind: "image" as const, mediaType: found[1], data: found[2] } : { type: "media" as const, kind: "image" as const, url };
    return { content: [...parts, part] };
  }
  if (output.media === "image" && output.schema && said) {
    try {
      return { data: JSON.parse(said) as Json };
    } catch {
      return { data: said.trim() };
    }
  }
  throw new RpcError(ErrorCode.runFailed, `the model gave no ${output.media === "audio" ? "speech" : "image"}`);
}

await serve(
  {
    handshake: defineHandshake({
      backend: { name: "openai-chat-bridge", version: "1" },
      kind: "agent-framework",
      capabilities: {
        structuredOutput: true,
        tools: true,
        nativeStructuredOutput: native,
        nativeToolCalling: native,
        // Its MCP servers' tools are its own (native mode).
        nativeTools: native,
        events: true,
        mediaInput: true,
        sessions: true,
        // Kedi holds the conversation (transcript), or this bridge does (sessions).
        transcript: true,
        governed: true,
        // Kedi runs its children here as ordinary runs; params.subagent says whose they are.
        subagents: true,
        liveInput: true,
        interrupt: true,
        usage: true,
        modelFallback: true,
        imageOutput,
        audioOutput,
        // Kedi's test model can answer the model requests instead of the endpoint.
        testModel: true,
      },
      settings: Object.keys(SETTINGS),
      effort: [...EFFORT],
      mediaKinds: ["image"],
      mcp: { transports: native ? ["stdio"] : [] },
    }),
    run,
  },
  // The fixtures script native replies; in protocol mode the model writes Kedi's protocol as
  // text, so only the handshake is checked.
  { preflight: native ? "cached" : "off" },
);
