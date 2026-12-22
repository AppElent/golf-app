// @vitest-environment node
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import registry from "../../../docs/standards/mcp/clerk-scopes.json";
import {
	authChallenge,
	clerkIssuerFromPublishableKey,
	createClerkTokenVerifier,
	MCP_SCOPES,
	parseBearerToken,
} from "./auth";

const issuer = "https://calm-cricket-82.clerk.accounts.dev";
const resource = "https://fairway.example/mcp";

type TokenOptions = {
	audience?: string;
	issuer?: string;
	expiresAt?: string | number;
};

async function signer() {
	const { privateKey, publicKey } = await generateKeyPair("RS256");
	const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
	const keys = createLocalJWKSet({ keys: [jwk] });
	const sign = (
		claims: Record<string, unknown>,
		{
			audience = resource,
			issuer: tokenIssuer = issuer,
			expiresAt = "1h",
		}: TokenOptions = {},
	) =>
		new SignJWT(claims)
			.setProtectedHeader({ alg: "RS256", kid: "k1" })
			.setIssuer(tokenIssuer)
			.setAudience(audience)
			.setSubject("user_1")
			.setIssuedAt()
			.setExpirationTime(expiresAt)
			.sign(privateKey);
	return { keys, sign };
}

/** Claims a connected app's OAuth access token carries. */
const oauthClaims = { scope: "fairway:read", client_id: "client_1" };

describe("MCP auth", () => {
	it("matches Fairway's scopes in the shared Clerk registry", () => {
		expect(Object.values(MCP_SCOPES).sort()).toEqual(
			[...registry.apps.fairway.scopes].sort(),
		);
	});

	it("derives Clerk's issuer from a publishable key", () => {
		expect(
			clerkIssuerFromPublishableKey(
				"pk_test_Y2FsbS1jcmlja2V0LTgyLmNsZXJrLmFjY291bnRzLmRldiQ",
			),
		).toBe(issuer);
		expect(
			clerkIssuerFromPublishableKey("pk_live_Y2xlcmsuYXBwZWxlbnQubmwk"),
		).toBe("https://clerk.appelent.nl");
	});

	it("parses only well-formed bearer headers", () => {
		expect(parseBearerToken("Bearer abc")).toBe("abc");
		expect(parseBearerToken("bearer abc")).toBe("abc");
		expect(parseBearerToken("Basic abc")).toBeUndefined();
		expect(parseBearerToken("Bearer a b")).toBeUndefined();
		expect(parseBearerToken(null)).toBeUndefined();
	});

	it("accepts a token for this resource and reads its scopes", async () => {
		const { keys, sign } = await signer();
		const verify = createClerkTokenVerifier(issuer, keys);
		const token = await sign({
			scope: "openid fairway:read fairway:write",
			client_id: "client_1",
		});
		const access = await verify(token, resource);
		expect(access?.userId).toBe("user_1");
		expect(access?.clientId).toBe("client_1");
		expect([...(access?.scopes ?? [])].sort()).toEqual([
			"fairway:read",
			"fairway:write",
			"openid",
		]);
	});

	it("refuses a token for another audience", async () => {
		const { keys, sign } = await signer();
		const verify = createClerkTokenVerifier(issuer, keys);
		expect(
			await verify(
				await sign(oauthClaims, { audience: "https://other.example/mcp" }),
				resource,
			),
		).toBeUndefined();
		expect(
			await verify(await sign(oauthClaims, { audience: "convex" }), resource),
		).toBeUndefined();
	});

	it("refuses a token from another issuer", async () => {
		const { keys, sign } = await signer();
		const verify = createClerkTokenVerifier(issuer, keys);
		expect(
			await verify(
				await sign(oauthClaims, { issuer: "https://evil.example" }),
				resource,
			),
		).toBeUndefined();
	});

	it("refuses an expired token", async () => {
		const { keys, sign } = await signer();
		const verify = createClerkTokenVerifier(issuer, keys);
		const anHourAgo = Math.floor(Date.now() / 1000) - 3600;
		expect(
			await verify(await sign(oauthClaims, { expiresAt: anHourAgo }), resource),
		).toBeUndefined();
	});

	it("refuses a token signed by another key", async () => {
		const { keys } = await signer();
		const other = await signer();
		const verify = createClerkTokenVerifier(issuer, keys);
		expect(
			await verify(await other.sign(oauthClaims), resource),
		).toBeUndefined();
		expect(await verify("not-a-jwt", resource)).toBeUndefined();
	});

	it("refuses a token without a string client_id, as a session token has", async () => {
		const { keys, sign } = await signer();
		const verify = createClerkTokenVerifier(issuer, keys);
		expect(
			await verify(await sign({ scope: "fairway:read" }), resource),
		).toBeUndefined();
		expect(
			await verify(
				await sign({ scope: "fairway:read", client_id: 42 }),
				resource,
			),
		).toBeUndefined();
	});

	it("points the challenge at protected resource metadata", () => {
		const challenge = authChallenge(
			new Request("https://fairway.example/mcp"),
			"invalid_token",
		);
		expect(challenge).toContain('error="invalid_token"');
		expect(challenge).toContain(
			'resource_metadata="https://fairway.example/.well-known/oauth-protected-resource/mcp"',
		);
		expect(challenge).toContain("fairway:read");
	});
});
