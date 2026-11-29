const clerkIssuer = process.env.CLERK_JWT_ISSUER_DOMAIN?.replace(/\/$/, "");

/**
 * The MCP endpoints whose Clerk OAuth access tokens Convex accepts
 * (docs/runbooks/mcp.md). Each URL is a token audience, so tokens for other
 * resources or apps on the shared Clerk instance are rejected. Fixed here
 * instead of read from a variable (Eric, APP-1030): a new variable would have
 * to be set on every deployment before a push. A deployment trusts only its
 * own issuer, so the production URL means nothing to a dev deployment and the
 * local one nothing to production.
 */
const MCP_RESOURCE_URLS = [
	"https://fairway.appelent.nl/mcp",
	"http://localhost:3000/mcp",
];

export default {
	providers: [
		{
			domain: process.env.CLERK_JWT_ISSUER_DOMAIN,
			applicationID: "convex",
		},
		...(clerkIssuer
			? MCP_RESOURCE_URLS.map((resource) => ({
					type: "customJwt" as const,
					issuer: clerkIssuer,
					jwks: `${clerkIssuer}/.well-known/jwks.json`,
					algorithm: "RS256" as const,
					applicationID: resource,
				}))
			: []),
	],
};
