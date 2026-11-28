// The SDK's protocol types against the schema's (src/protocol.generated.ts, generated from
// schema/v1/protocol.json): `tsc` (npm run check) fails when they drift. Each pair has the same
// fields, and the SDK's type, which is narrower where the schema is open, fits the schema's.

import type { Capabilities, EffortLevel, Handshake, McpTransport, MediaKind } from "../src/handshake.ts";
import type * as Schema from "../src/protocol.generated.ts";
import type * as Sdk from "../src/types.ts";

/** The named fields of `T`, without its index signature. */
type Fields<T> = keyof { [K in keyof T as string extends K ? never : number extends K ? never : K]: T[K] };
type SameFields<A, B> = [Fields<A>] extends [Fields<B>] ? ([Fields<B>] extends [Fields<A>] ? true : false) : false;
/** `T` without its index signature: the schema leaves capabilities open to later ones. */
type Named<T> = { [K in keyof T as string extends K ? never : number extends K ? never : K]: T[K] };
type Fits<A, B> = [A] extends [B] ? true : false;
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Agree<A, B> = SameFields<A, B> extends true ? Fits<A, B> : false;

function agree<_ extends true>(): void {}

agree<Same<MediaKind, Schema.MediaKind>>();
agree<Same<EffortLevel, Schema.EffortLevel>>();
agree<Same<McpTransport, Schema.McpTransport>>();
agree<Same<Sdk.ToolRisk, Schema.ToolRisk>>();
agree<Same<Sdk.ToolOrigin, Schema.ToolOrigin>>();
agree<Same<Sdk.HookEvent, Schema.HookEvent>>();

agree<Agree<Capabilities, Named<Schema.Capabilities>>>();
agree<Agree<Handshake, Omit<Schema.InitializeResult, "protocolVersion" | "capabilities"> & { capabilities: Named<Schema.Capabilities> }>>();
agree<Agree<Sdk.RunParams, Schema.RunParams>>();
agree<Agree<Sdk.Tool, Schema.Tool>>();
agree<Agree<Sdk.McpServer, Schema.McpServer>>();
agree<Agree<Sdk.AnswerUsage, Schema.Usage>>();
agree<Agree<Sdk.Usage, Omit<Schema.RunUsageParams, "runId">>>();
agree<Agree<Sdk.TranscriptMessage, Schema.TranscriptMessage>>();
agree<Fits<Sdk.TranscriptPart, Schema.TranscriptPart>>();
agree<Fits<Sdk.UserContentPart, Schema.UserContentPart>>();
agree<Fits<Sdk.ContentPart, Schema.ContentPart>>();
agree<Fits<Sdk.Output, Schema.Output>>();
agree<Agree<Sdk.Compaction, NonNullable<Schema.RunParams["compaction"]>>>();
agree<Agree<Sdk.ModelCall, Omit<Schema.ModelCompleteParams, "runId" | "model" | "purpose">>>();
agree<Agree<Sdk.TokenCounts, NonNullable<Schema.ModelCompleteResult["usage"]>>>();
agree<Fits<Sdk.ToolOutcome, Schema.ToolCallResult>>();
