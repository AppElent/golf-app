import {
	MCP_ENDPOINTS,
	MCP_PATH,
	mcpResourceUrl,
	PROTECTED_RESOURCE_PATH,
} from "./auth";
import { handleFairwayMcpRequest } from "./handler";
import { handleWellKnownRequest } from "./wellKnown";

const WELL_KNOWN = new Set([
	PROTECTED_RESOURCE_PATH,
	`${PROTECTED_RESOURCE_PATH}${MCP_PATH}`,
	"/.well-known/oauth-authorization-server",
	`/.well-known/oauth-authorization-server${MCP_PATH}`,
]);

/**
 * The MCP endpoint and its OAuth discovery documents (docs/runbooks/mcp.md),
 * answered by the Worker before the app renders. `undefined` for every other
 * path, and on a host whose endpoint Convex does not trust (staging, PR
 * previews), which the app serves as before.
 */
export function mcpResponse(request: Request): Promise<Response> | undefined {
	if (!MCP_ENDPOINTS.includes(mcpResourceUrl(request))) return undefined;
	const { pathname } = new URL(request.url);
	if (pathname === MCP_PATH) return handleFairwayMcpRequest(request);
	if (WELL_KNOWN.has(pathname)) return handleWellKnownRequest(request);
	return undefined;
}
