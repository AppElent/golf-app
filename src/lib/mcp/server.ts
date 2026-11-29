import { McpServer } from "@modelcontextprotocol/server";
import { skillCatalogFor } from "./skills";
import {
	type AnyToolDefinition,
	registerTools,
	type ToolContext,
} from "./tools/define";
import { readTools } from "./tools/read";
import { writeTools } from "./tools/write";

export const FAIRWAY_MCP_TOOLS: readonly AnyToolDefinition[] = [
	...readTools,
	...writeTools,
];

/** General rules only; workflows live in the skills under `./skills`. */
export const INSTRUCTIONS = `Fairway is the user's golf companion: their rounds with scores per hole, the courses they play, and their handicap.
- IDs come from list tools; never invent them.
- Times are ISO 8601. Distances are meters.
- Create tools that take an idempotencyKey need a fresh UUID per intended write; reuse it only to retry that same write.
- Fairway's skills cover logging a past round and reviewing the user's game; load the matching one first.
- Confirm with the user before saving anything they did not clearly ask for, and confirm values you inferred before you save them, unless the client asks the user for you. Agents cannot delete data; deletions happen in the app.`;

export async function createFairwayMcpServer(
	context: ToolContext,
): Promise<McpServer> {
	const server = new McpServer(
		{
			name: "fairway",
			title: "Fairway",
			version: "1.0.0",
			websiteUrl: "https://fairway.appelent.nl",
			icons: [
				{
					src: "https://fairway.appelent.nl/logo192.png",
					mimeType: "image/png",
					sizes: ["192x192"],
				},
			],
		},
		{ instructions: INSTRUCTIONS },
	);
	registerTools(server, FAIRWAY_MCP_TOOLS, context);
	const skills = skillCatalogFor(context.access.scopes);
	if (skills) (await skills).attach(server);
	return server;
}
