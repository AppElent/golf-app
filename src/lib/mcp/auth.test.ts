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

async function signer() {
	const { privateKey, publicKey } = await generateKeyPair("RS256");
	const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
	const keys = createLocalJWKSet({ keys: [jwk] });
	const sign = (
		claims: Record<string, unknown>,
		aud = resource,
		iss = issuer,
	) =>
		new SignJWT(claims)
			.setProtectedHeader({ alg: "RS256", kid: "k1" })
			.setIssuer(iss)
			.setAudience(aud)
			.setSubject("user_1")
			.setIssuedAt()
			.setExpirationTime("1h")
			.sign(privateKey);
	return { keys, sign };
}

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

	it("rejects a token without a client, as a session token has", async () => {
		const { keys, sign } = await signer();
		const verify = createClerkTokenVerifier(issuer, keys);
		expect(
			await verify(await sign({ scope: "fairway:read" }), resource),
		).toBeUndefined();
	});

	it("rejects tokens for another audience or issuer", async () => {
		const { keys, sign } = await signer();
		const verify = createClerkTokenVerifier(issuer, keys);
		expect(
			await verify(await sign({}, "https://other.example/mcp"), resource),
		).toBeUndefined();
		expect(await verify(await sign({}, "convex"), resource)).toBeUndefined();
		expect(
			await verify(await sign({}, resource, "https://evil.example"), resource),
		).toBeUndefined();
		expect(await verify("not-a-jwt", resource)).toBeUndefined();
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
