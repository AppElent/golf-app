import {
	acceptedContent,
	CLIENT_CAPABILITIES_META_KEY,
	type ClientCapabilities,
	inputRequired,
	inputResponse,
	type McpServer,
	type ServerContext,
	type ToolAnnotations,
} from "@modelcontextprotocol/server";
import * as Sentry from "@sentry/cloudflare";
import type {
	FunctionArgs,
	FunctionReference,
	FunctionReturnType,
} from "convex/server";
import { z } from "zod";
import { MCP_SCOPES, type McpAccess } from "../auth";

/** The Convex calls tools make, as the signed-in user. ConvexHttpClient fits. */
export type FairwayBackend = {
	query<Query extends FunctionReference<"query">>(
		query: Query,
		args: FunctionArgs<Query>,
	): Promise<FunctionReturnType<Query>>;
	mutation<Mutation extends FunctionReference<"mutation">>(
		mutation: Mutation,
		args: FunctionArgs<Mutation>,
	): Promise<FunctionReturnType<Mutation>>;
};

export type ToolContext = {
	backend: FairwayBackend;
	access: McpAccess;
	/** This endpoint's URL as the client sees it (the OAuth resource). */
	endpointUrl: string;
	/** Fetches the OAuth userinfo document for the caller's token. */
	userInfo: () => Promise<Record<string, unknown> | undefined>;
	now: () => Date;
};

type Shape = Record<string, z.ZodType>;

type ToolDefinition<Input extends Shape> = {
	name: string;
	title: string;
	description: string;
	input: Input;
	/** Read tools need fairway:read; write tools need fairway:write. */
	access: "read" | "write";
	annotations?: Omit<ToolAnnotations, "title" | "readOnlyHint">;
	/**
	 * Writes whose values an agent often infers. Where the client supports
	 * form elicitation, the user confirms this message before anything is
	 * saved, unless the agent passes `confirmed: true`. Other clients write
	 * on the first call; the instructions tell the agent to confirm in chat.
	 */
	confirm?: (
		args: z.infer<z.ZodObject<Input>>,
		context: ToolContext,
	) => Promise<string> | string;
	run: (
		args: z.infer<z.ZodObject<Input>>,
		context: ToolContext,
	) => Promise<unknown>;
};

export type AnyToolDefinition = ToolDefinition<Shape>;

export function defineTool<Input extends Shape>(
	definition: ToolDefinition<Input>,
): AnyToolDefinition {
	return definition as unknown as AnyToolDefinition;
}

const confirmedInput = z
	.boolean()
	.optional()
	.describe(
		"true only when the user stated or already approved every value. Leave it out when you inferred any value; clients that support it then ask the user before saving.",
	);

const CONFIRM_KEY = "confirm";
const confirmAnswer = z.object({ save: z.boolean() });
const confirmRequest = {
	type: "object" as const,
	properties: {
		save: {
			type: "boolean" as const,
			title: "Save to Fairway",
			default: true,
		},
	},
	required: ["save"],
};

/**
 * Form elicitation on protocol revision 2026-07-28, read from the request's
 * own capabilities. An empty `elicitation` object means form mode. The
 * stateless 2025 fallback has no capabilities and no way to elicit.
 */
export function supportsFormElicitation(ctx: ServerContext | undefined) {
	const envelope = ctx?.mcpReq.envelope as
		| Record<string, ClientCapabilities | undefined>
		| undefined;
	const elicitation = envelope?.[CLIENT_CAPABILITIES_META_KEY]?.elicitation;
	if (!elicitation) return false;
	return elicitation.form !== undefined || elicitation.url === undefined;
}

/** Registers only the tools the token's scopes allow. */
export function registerTools(
	server: McpServer,
	tools: readonly AnyToolDefinition[],
	context: ToolContext,
) {
	for (const tool of tools) {
		const scope = tool.access === "read" ? MCP_SCOPES.read : MCP_SCOPES.write;
		if (!context.access.scopes.has(scope)) continue;
		const config = {
			title: tool.title,
			description: tool.description,
			inputSchema: tool.confirm
				? { ...tool.input, confirmed: confirmedInput }
				: tool.input,
			annotations: {
				title: tool.title,
				readOnlyHint: tool.access === "read",
				openWorldHint: false,
				...(tool.access === "write"
					? { destructiveHint: false, idempotentHint: false }
					: {}),
				...tool.annotations,
			},
		};
		server.registerTool(
			tool.name,
			config,
			async (args: unknown, ctx?: ServerContext) => {
				const { confirmed, ...input } = args as Record<string, unknown>;
				if (
					tool.confirm &&
					confirmed !== true &&
					supportsFormElicitation(ctx)
				) {
					const answer = inputResponse(ctx?.mcpReq.inputResponses, CONFIRM_KEY);
					if (answer.kind === "missing") {
						let message: string;
						try {
							message = await tool.confirm(input as never, context);
						} catch (error) {
							return toolError(error);
						}
						return inputRequired({
							inputRequests: {
								[CONFIRM_KEY]: inputRequired.elicit({
									mode: "form",
									message,
									requestedSchema: confirmRequest,
								}),
							},
						});
					}
					const accepted = acceptedContent(
						ctx?.mcpReq.inputResponses,
						CONFIRM_KEY,
						confirmAnswer,
					);
					if (accepted?.save !== true) return notSaved();
				}
				try {
					return toolResult(await tool.run(input as never, context));
				} catch (error) {
					return toolError(error);
				}
			},
		);
	}
}

/** The user declined or cancelled the confirmation: nothing was written. */
function notSaved() {
	return toolResult(
		{ saved: false },
		"Not saved: the user did not confirm. Ask what to change.",
	);
}

/** Errors a tool raises on purpose; their message is safe to show. */
export class ToolInputError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "ToolInputError";
	}
}

export function toolResult(value: unknown, summary?: string) {
	const structured =
		value && typeof value === "object" && !Array.isArray(value)
			? (value as Record<string, unknown>)
			: { result: value };
	return {
		content: [
			{ type: "text" as const, text: summary ?? JSON.stringify(structured) },
		],
		structuredContent: structured,
	};
}

/**
 * What the agent may read about a failed Convex call: a `ConvexError`'s own
 * message (Fairway refusing on purpose), else the first line of a thrown
 * message when the deployment shows it (dev; production hides those), else
 * nothing. Stack traces and request ids never pass.
 */
export function convexErrorText(error: unknown): string | undefined {
	if (!(error instanceof Error)) return undefined;
	if (error.name === "ConvexError") {
		const data = (error as { data?: unknown }).data;
		if (typeof data === "string") return data;
		if (data && typeof data === "object") {
			const { message, code } = data as { message?: unknown; code?: unknown };
			if (typeof message === "string") return message;
			if (typeof code === "string") return `Fairway refused this: ${code}.`;
		}
		return undefined;
	}
	const thrown = /Uncaught (?:Error: )?([^\n]+)/.exec(error.message)?.[1];
	if (!thrown || /ArgumentValidationError|Server Error/.test(thrown))
		return undefined;
	return thrown.trim();
}

export function toolError(error: unknown) {
	if (error instanceof ToolInputError) return errorResult(error.message);
	const text = convexErrorText(error);
	// A message Fairway wrote is the app refusing on purpose; anything else is a fault.
	if (text === undefined)
		Sentry.captureException(error, { tags: { operation: "mcp.tool" } });
	return errorResult(text ?? "The Fairway tool failed.");
}

function errorResult(message: string) {
	return {
		isError: true,
		content: [{ type: "text" as const, text: message }],
	};
}

export function isoTime(ms: number | undefined | null): string | undefined {
	return typeof ms === "number" ? new Date(ms).toISOString() : undefined;
}

export function parseTimestamp(value: string, label: string) {
	const ms = Date.parse(value);
	if (Number.isNaN(ms))
		throw new ToolInputError(`${label} must be an ISO 8601 date or time.`);
	return ms;
}
