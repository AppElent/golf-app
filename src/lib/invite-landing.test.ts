import { expect, it } from "vitest";
import { inviteLanding } from "./invite-landing";

it("hands a valid URL to the installed app without sharing it with other origins", async () => {
	const token = "a".repeat(32);
	const origin = "https://fairway.appelent.nl";
	const response = inviteLanding(
		new Request(`${origin}/join/${token}?x=ignored`, {
			headers: { "Accept-Language": "nl-NL" },
		}),
	);
	expect(response?.headers.get("Referrer-Policy")).toBe("no-referrer");
	expect(response?.headers.get("Cache-Control")).toBe("no-store");
	const html = await response?.text();
	expect(html).toContain(`href="fairway://join/${token}"`);
	expect(html).toContain("Meespelen");
	expect(html).not.toContain("ignored");
	expect(inviteLanding(new Request(`${origin}/r/${token}`))).toBeNull();
	expect(inviteLanding(new Request(`${origin}/join/${token}a`))).toBeNull();
});
