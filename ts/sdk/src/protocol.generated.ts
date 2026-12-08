// Generated from schema/v1/protocol.json by scripts/generate-types.ts; do not edit.

export type RunId = string;
export type Count = number | null;
export type MediaKind = "image" | "audio" | "video" | "document";
export type ToolRisk = "read_only" | "mutating" | "sensitive";
export type ToolOrigin = "adapter_native" | "mcp" | "provider_builtin";
export type HookEvent = "pre_tool_use" | "post_tool_use" | "post_tool_use_failure";
export type EffortLevel = "minimal" | "low" | "medium" | "high" | "xhigh" | "max";
export type McpTransport = "stdio" | "http" | "sse";
/**
 * Media bytes in base64, or a URL Kedi passes through.
 */
export type MediaSource =
  | {
      data: string;
    }
  | {
      url: string;
    };
export type Media = {
  kind: MediaKind;
  mediaType?: string | null;
} & MediaSource;
/**
 * A part of the user turn, in Kedi's layout: text, or an attachment where its label puts it.
 */
export type UserContentPart =
  | TextPart
  | ({
      type: "media";
      name: string;
      kind: MediaKind;
      mediaType?: string | null;
    } & MediaSource);
/**
 * A part of a run's answer to a media output.
 */
export type ContentPart =
  | TextPart
  | ({
      type: "media";
      kind: MediaKind;
      mediaType?: string | null;
    } & MediaSource);
export type TranscriptPart =
  | TextPart
  | {
      [k: string]: unknown | undefined;
    }
  | {
      type: "toolCall";
      id: string;
      name: string;
      arguments: unknown;
    }
  | {
      type: "toolResult";
      id: string;
      result: unknown;
      isError?: boolean;
    }
  | {
      type: "reasoning";
      text?: string;
    };
export type Transcript = TranscriptMessage[];
/**
 * null for text; schema and toolName for data; media for an image or speech the model makes.
 */
export type Output =
  | null
  | {
      schema: {};
      toolName: string;
    }
  | {
      media: "image";
      schema?: {};
      toolName?: string;
    }
  | {
      media: "audio";
      voice: string | null;
      /**
       * With audioDeltas: stream the speech as run/event audio.delta and answer with content: [].
       */
      stream?: boolean;
    };
export type Session = null | {
  id: string;
  turn: number;
  state: unknown;
};
export type Subagent = null | {
  id: string | null;
  parentRunId: string | null;
  conversationId: string;
  name: string | null;
  limits: {
    requests?: Count;
    toolCalls?: Count;
    inputTokens?: Count;
    outputTokens?: Count;
    totalTokens?: Count;
  };
};
/**
 * text, data or content; or, in protocol mode, invalid with the parse error when the model's answer was not one action.
 */
export type RunResult = {
  [k: string]: unknown | undefined;
};
export type ToolCallResult =
  | {
      ok: true;
      result: unknown;
    }
  | {
      ok: false;
      error: string;
    };
export type BudgetAdmitResult =
  | {
      admitted: true;
    }
  | {
      admitted: false;
      dimension: "request" | "toolAttempt";
      reason: string;
      limit?: number;
      consumed?: number;
      scopeDepth?: number;
    };

export interface Empty {}
export interface RunRef {
  runId: RunId;
}
export interface TextPart {
  type: "text";
  text: string;
}
export interface TranscriptMessage {
  /**
   * Kedi's id for the message; send it back as given.
   */
  id?: string;
  role: "user" | "assistant" | "tool";
  parts: TranscriptPart[];
  /**
   * Opaque to Kedi: the bridge's, sent back as given.
   */
  providerData?: {
    [k: string]: unknown | undefined;
  };
}
export interface Tool {
  name: string;
  description?: string | null;
  inputSchema: {} | null;
  outputSchema?: {} | null;
  requiredBeforeOutput?: boolean;
}
export interface InstructionPart {
  identity: string;
  source: "profile" | "capability" | "skills" | "artifacts" | "runtime";
  content: string;
}
export interface McpServer {
  transport: McpTransport;
  command?: string | null;
  args?: string[];
  env?: {
    [k: string]: string | undefined;
  };
  url?: string | null;
  headers?: {
    [k: string]: string | undefined;
  };
}
/**
 * A count left out is unknown, not zero.
 */
export interface Usage {
  requests?: Count;
  inputTokens?: Count;
  outputTokens?: Count;
  totalTokens?: Count;
}
export interface HarnessError {
  type?: string;
  message?: string;
  cause?: HarnessError;
}
/**
 * data of a bridge's error: the harness's own error, and what an interrupted attempt hands back.
 */
export interface ErrorData {
  harness?: HarnessError;
  state?: unknown;
  messages?: Transcript;
  transcript?: Transcript;
}
export interface InitializeParams {
  protocolVersion: 1;
  client: {
    name: string;
  };
  /**
   * Kedi asks the bridge to send its model requests with model/complete.
   */
  testModel?: boolean;
}
/**
 * What the bridge implements. A capability left out is unavailable.
 */
export interface Capabilities {
  structuredOutput?: boolean;
  tools?: boolean;
  nativeStructuredOutput?: boolean;
  nativeToolCalling?: boolean;
  nativeTools?: boolean;
  events?: boolean;
  mediaInput?: boolean;
  sessions?: boolean;
  transcript?: boolean;
  governed?: boolean;
  subagents?: boolean;
  liveInput?: boolean;
  interrupt?: boolean;
  usage?: boolean;
  modelFallback?: boolean;
  imageOutput?: boolean;
  audioOutput?: boolean;
  audioDeltas?: boolean;
  testModel?: boolean;
  [k: string]: boolean | undefined;
}
export interface InitializeResult {
  protocolVersion: 1;
  backend: {
    name: string;
    version?: string;
  };
  kind: "agent-framework" | "agent-harness";
  capabilities: Capabilities;
  mediaKinds?: MediaKind[];
  settings?: string[];
  effort?: EffortLevel[];
  mcp?: {
    transports?: McpTransport[];
  };
  compaction?: {
    threshold: boolean;
  };
  codemode?: {
    language: "python" | "javascript";
  };
}
export interface RunParams {
  runId: RunId;
  callKind: "invoke" | "produce";
  promptKind: "raw" | "template" | "claim";
  model: string | null;
  fallbackModels?: string[];
  settings?: {};
  effort?: null | EffortLevel;
  system: string | null;
  instructionParts: InstructionPart[];
  user: string;
  userContent: null | UserContentPart[];
  output: Output;
  tools: Tool[];
  continuation: null | {
    answer: {};
    message: string;
  };
  session: Session;
  history?: Transcript;
  processHistory?: boolean;
  compaction?: null | {
    mode: "native" | "disabled";
    threshold: null | number;
  };
  codemode?: boolean;
  subagent: Subagent;
  hooks?: HookEvent[];
  mcpServers?: McpServer[];
  admitResults?: boolean;
}
export interface RunInputParams {
  runId: RunId;
  /**
   * @minItems 1
   */
  items: [
    {
      id: string;
      text: string;
    },
    ...{
      id: string;
      text: string;
    }[]
  ];
}
export interface RunInputResult {
  delivered: boolean;
}
export interface ToolCallParams {
  runId: RunId;
  callId?: string;
  name: string;
  arguments?: {};
}
export interface BudgetAdmitParams {
  runId: RunId;
  dimension: "request" | "toolAttempt";
}
export interface ApprovalRequestParams {
  runId: RunId;
  callId?: string;
  tool: string;
  arguments: {};
  risk: ToolRisk;
  description?: string | null;
  origin?: ToolOrigin;
}
export interface ApprovalRequestResult {
  decision: "allow" | "deny" | "edit";
  reason?: string;
  arguments?: {};
}
export interface HookInvokeParams {
  runId: RunId;
  event: HookEvent;
  callId: string;
  tool: string;
  origin: ToolOrigin;
  arguments: {};
  inputSchema?: {};
  result?: unknown;
  error?: {
    type?: string;
    message?: string;
  };
  interrupted?: boolean;
}
/**
 * pre_tool_use answers a decision; the other events answer {}.
 */
export interface HookInvokeResult {
  decision?: "continue" | "edit" | "deny";
  arguments?: {};
  reason?: string;
}
export interface ArtifactAdmitParams {
  runId: RunId;
  callId: string;
  tool: string;
  origin?: ToolOrigin;
  result: unknown;
}
export interface ArtifactAdmitResult {
  result: unknown;
}
export interface MediaGetParams {
  runId: RunId;
  ref: string;
}
export interface HistoryProcessParams {
  runId: RunId;
  messages: Transcript;
}
export interface HistoryProcessResult {
  messages: Transcript;
}
export interface ModelCompleteParams {
  runId: RunId;
  model?: string | null;
  system?: string | null;
  messages: Transcript;
  tools?: {
    name: string;
    description?: string | null;
    inputSchema?: {} | null;
  }[];
  output?: null | {
    schema?: {};
    toolName?: string;
  };
  purpose?: "turn" | "compaction";
}
export interface ModelCompleteResult {
  message: TranscriptMessage;
  usage?: {
    inputTokens?: Count;
    outputTokens?: Count;
    totalTokens?: Count;
    cacheReadTokens?: Count;
    cacheWriteTokens?: Count;
  };
}
export interface RunUsageParams {
  runId: RunId;
  inputTokens?: Count;
  outputTokens?: Count;
  totalTokens?: Count;
  cacheReadTokens?: Count;
  cacheWriteTokens?: Count;
}
export interface RunEventParams {
  runId: RunId;
  type: "message.delta" | "message.completed" | "tool.boundary" | "audio.delta";
  messageId?: string;
  text?: string;
  phase?: "commentary" | "final";
  /**
   * audio.delta: a piece of the speech.
   */
  data?: string;
  sampleRate?: number;
  /**
   * pcm16: signed 16-bit little-endian mono PCM, no header; mp3: a slice of an MP3 stream.
   */
  format?: "pcm16" | "mp3";
}
