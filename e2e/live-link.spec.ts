import { type Browser, expect, type Page, test } from "@playwright/test";
import { ConvexHttpClient } from "convex/browser";
import { makeFunctionReference } from "convex/server";

// APP-1249: a round's live link. The signed-in test user starts a round and
// shares it; a signed-out browser opens /r/<token> and sees the next saved
// score within 5 s, then the stopped page after the share ends. The round is
// abandoned at the end, also when a step fails.
//
// The phone app plays rounds, so the round is made through Convex with the
// web session's token, at the deployment the page itself talks to. It runs in
// the phone project only: the desktop project shares the test user, and two
// active rounds at once are refused.

const fn = {
	active: makeFunctionReference<"query">("rounds:active"),
	abandon: makeFunctionReference<"mutation">("rounds:abandon"),
	start: makeFunctionReference<"mutation">("rounds:start"),
	saveHole: makeFunctionReference<"mutation">("rounds:saveHole"),
	hole: makeFunctionReference<"mutation">("rounds:setCurrentHole"),
	list: makeFunctionReference<"query">("courses:list"),
	get: makeFunctionReference<"query">("courses:get"),
	share: makeFunctionReference<"mutation">("liveShares:start"),
	names: makeFunctionReference<"mutation">("liveShares:setShowNames"),
	stop: makeFunctionReference<"mutation">("liveShares:stop"),
};

/** The Convex deployment URL, from the sync socket the app opens. */
async function convexUrl(page: Page) {
	const socket = page.waitForEvent("websocket", {
		predicate: (ws) => /\/api\/[^/]+\/sync$/.test(ws.url()),
	});
	await page.goto("/courses");
	const url = new URL((await socket).url());
	url.protocol = url.protocol === "wss:" ? "https:" : "http:";
	url.pathname = "";
	return url.toString().replace(/\/$/, "");
}

/** A Convex client signed in as the page's Clerk session. */
async function signedInClient(page: Page, url: string) {
	const client = new ConvexHttpClient(url);
	await page.waitForFunction(
		() =>
			!!(window as unknown as { Clerk?: { session?: unknown } }).Clerk?.session,
	);
	const token = await page.evaluate(async () => {
		const clerk = (
			window as unknown as {
				Clerk?: {
					session?: {
						getToken(o: { template: string }): Promise<string | null>;
					};
				};
			}
		).Clerk;
		return (await clerk?.session?.getToken({ template: "convex" })) ?? null;
	});
	if (!token) throw new Error("No Clerk session token for Convex.");
	client.setAuth(token);
	return client;
}

async function viewer(
	browser: Browser,
	options: {
		width: number;
		colorScheme: "light" | "dark";
		locale: "en-GB" | "nl-NL";
	},
) {
	const context = await browser.newContext({
		viewport: { width: options.width, height: 900 },
		colorScheme: options.colorScheme,
		locale: options.locale,
	});
	return { context, page: await context.newPage() };
}

test("a live link shows a saved score signed out, and stops", async ({
	page,
	browser,
}, info) => {
	test.skip(info.project.name !== "phone", "one active round per user");
	const url = await convexUrl(page);
	// Clerk's Convex tokens last a minute: take a fresh one before each phase.
	let client = await signedInClient(page, url);

	// Never touch a round this test did not start: abandoning deletes it.
	const previous = await client.query(fn.active, {});
	expect(
		previous,
		"The e2e account already has an active round. Finish or abandon it, or sign in with an account without one.",
	).toBeNull();

	const [summary] = (await client.query(fn.list, {})) as { _id: string }[];
	const course = (await client.query(fn.get, { courseId: summary._id })) as {
		tees: { _id: string }[];
		holes: { ref?: string }[];
	};
	const roundId = (await client.mutation(fn.start, {
		courseId: summary._id,
		teeId: course.tees[0]._id,
		holeRefs: course.holes.slice(0, 9).flatMap((h) => (h.ref ? [h.ref] : [])),
		format: "stroke",
		players: [
			{ name: "Eva Jansen", handicapIndex: 18 },
			{ name: "Bram de Vries", handicapIndex: 30 },
		],
	})) as string;

	try {
		await client.mutation(fn.saveHole, {
			roundId,
			holeIndex: 0,
			scores: [{ playerIndex: 0, strokes: 5 }],
		});
		const { token } = (await client.mutation(fn.share, { roundId })) as {
			token: string;
		};
		expect(token).toMatch(/^[0-9a-f]{32}$/);

		const live = await viewer(browser, {
			width: 390,
			colorScheme: "light",
			locale: "en-GB",
		});
		await live.page.goto(`/r/${token}`);
		const standings = live.page.getByRole("region", { name: "Standings" });
		const eva = standings.getByRole("row").filter({ hasText: "EJ" });
		await expect(eva).toContainText("5");
		// No names until the owner turns them on.
		await expect(live.page.getByText("Eva Jansen")).toHaveCount(0);

		// The next save reaches the signed-out page within 5 s.
		await client.mutation(fn.saveHole, {
			roundId,
			holeIndex: 1,
			scores: [{ playerIndex: 0, strokes: 7 }],
		});
		await expect(eva).toContainText("12", { timeout: 5_000 });
		// Play moves on to hole 3, as the phone does after a hole is saved.
		await client.mutation(fn.hole, { roundId, holeIndex: 2 });
		await expect(
			live.page.getByRole("region", { name: "Now on" }),
		).toContainText("Hole 3", { timeout: 5_000 });

		// Screenshots: 390 and 1280, light and dark, English and Dutch.
		for (const locale of ["en-GB", "nl-NL"] as const) {
			for (const colorScheme of ["light", "dark"] as const) {
				for (const width of [390, 1280]) {
					const shot = await viewer(browser, { width, colorScheme, locale });
					await shot.page.goto(`/r/${token}`);
					await expect(shot.page.getByText("12").first()).toBeVisible();
					await shot.page.screenshot({
						path: info.outputPath(
							`live-${width}-${colorScheme}-${locale.slice(0, 2)}.png`,
						),
						fullPage: true,
					});
					await shot.context.close();
				}
			}
		}

		client = await signedInClient(page, url);
		await client.mutation(fn.names, { roundId, token, showNames: true });
		await expect(live.page.getByText("Eva Jansen").first()).toBeVisible({
			timeout: 5_000,
		});

		// Stopped: the open page says so, and so does a fresh load.
		await client.mutation(fn.stop, { roundId, token });
		await expect(
			live.page.getByRole("heading", {
				name: "This round is no longer shared",
			}),
		).toBeVisible({ timeout: 5_000 });
		const stopped = await viewer(browser, {
			width: 390,
			colorScheme: "light",
			locale: "nl-NL",
		});
		await stopped.page.goto(`/r/${token}`);
		await expect(
			stopped.page.getByRole("heading", {
				name: "Deze ronde wordt niet meer gedeeld",
			}),
		).toBeVisible();
		await stopped.page.screenshot({
			path: info.outputPath("live-stopped-390-light-nl.png"),
		});
		await stopped.context.close();
		await live.context.close();

		// A guessed token looks the same as a stopped one.
		await page.goto(`/r/${"0".repeat(32)}`);
		await expect(
			page.getByRole("heading", { name: "This round is no longer shared" }),
		).toBeVisible();
	} finally {
		await page.goto("/courses");
		client = await signedInClient(page, url);
		await client.mutation(fn.abandon, { roundId });
	}
});
