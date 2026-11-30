import { afterEach, describe, expect, it, vi } from "vitest";
import { MCP_ENDPOINTS } from "./auth";
import { mcpResponse } from "./route";

afterEach(() => {
	vi.unstubAllEnvs();
	vi.resetModules();
});

describe("mcpResponse", () => {
	it("serves the endpoint and discovery on the trusted hosts", async () => {
		// pk_test_ + base64("clerk.example$"): CI has no env file.
		vi.stubEnv(
			"VITE_CLERK_PUBLISHABLE_KEY",
			`pk_test_${btoa("clerk.example$")}`,
		);
		for (const endpoint of MCP_ENDPOINTS) {
			const origin = new URL(endpoint).origin;
			const mcp = await mcpResponse(
				new Request(`${origin}/mcp`, { method: "POST" }),
			);
			expect(mcp?.status, endpoint).toBe(401);
			const metadata = mcpResponse(
				new Request(`${origin}/.well-known/oauth-protected-resource/mcp`),
			);
			expect(metadata, endpoint).toBeDefined();
		}
	});

	it("leaves other paths and untrusted hosts to the app", () => {
		expect(
			mcpResponse(new Request("https://fairway.appelent.nl/rounds")),
		).toBeUndefined();
		for (const origin of [
			"https://fairway-stg.appelent.nl",
			"https://golf-app-pr-12.appelent.workers.dev",
			"http://localhost:3001",
		]) {
			expect(
				mcpResponse(new Request(`${origin}/mcp`, { method: "POST" })),
				origin,
			).toBeUndefined();
			expect(
				mcpResponse(
					new Request(`${origin}/.well-known/oauth-protected-resource/mcp`),
				),
			).toBeUndefined();
		}
	});

	it("matches the token audiences Convex trusts", async () => {
		vi.stubEnv("CLERK_JWT_ISSUER_DOMAIN", "https://clerk.example/");
		const { default: config } = await import("../../../convex/auth.config");
		const audiences = config.providers
			.filter((p) => "type" in p && p.type === "customJwt")
			.map((p) => p.applicationID);
		expect(audiences).toEqual([...MCP_ENDPOINTS]);
	});
});
