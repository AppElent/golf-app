import { expect, type Page } from "@playwright/test";

/** The passwordless test user on the Clerk development instance. */
export const DEFAULT_E2E_USER_EMAIL = "fairway-e2e+clerk_test@example.com";

/** Clerk development instances accept this code for `+clerk_test` emails. */
const CLERK_TEST_VERIFICATION_CODE = "424242";

/**
 * Signs in through Clerk's <SignIn> card. Without `E2E_USER_PASSWORD` it signs
 * in a `+clerk_test` user with Clerk's fixed test code, which only the
 * development instance accepts, so no credentials are needed.
 */
export async function signIn(page: Page) {
	const email = process.env.E2E_USER_EMAIL || DEFAULT_E2E_USER_EMAIL;
	const password = process.env.E2E_USER_PASSWORD;
	if (!password && !/\+clerk_test@/i.test(email)) {
		throw new Error(
			"Without E2E_USER_PASSWORD, E2E_USER_EMAIL must be a +clerk_test address.",
		);
	}
	// "/" is public since APP-235; a protected path shows the sign-in card.
	await page.goto("/profile");
	await page.getByLabel(/email address/i).fill(email);
	// Clerk can show the code field before its request to send the code has
	// answered; a code typed then is refused ("You need to send a verification
	// code before attempting to verify"). Watch for that answer from the start.
	const emailCodeSent = page
		.waitForResponse(
			(res) =>
				res.url().includes("/prepare_first_factor") &&
				(res.request().postData() ?? "").includes("strategy=email_code") &&
				res.ok(),
			{ timeout: 15_000 },
		)
		.catch(() => null);
	await page.getByRole("button", { name: "Continue", exact: true }).click();
	if (password) {
		await page.getByLabel(/^password/i).fill(password);
		await page.getByRole("button", { name: "Continue", exact: true }).click();
	} else {
		const code = page.getByRole("textbox", { name: "Enter verification code" });
		const anotherMethod = page.getByRole("link", {
			name: "Use another method",
		});
		// Clerk can show the method link alongside an already prepared code field.
		await code.or(anotherMethod).first().waitFor();
		if (await code.isVisible()) await emailCodeSent;
		else {
			await anotherMethod.click();
			// When switching from an email link, wait for Clerk to prepare the code.
			await Promise.all([
				page.waitForResponse(
					(res) =>
						res.url().includes("/prepare_first_factor") &&
						(res.request().postData() ?? "").includes("strategy=email_code") &&
						res.ok(),
				),
				page.getByRole("button", { name: /email code/i }).click(),
			]);
		}
		// Clerk submits once all six digits are in.
		await code.pressSequentially(CLERK_TEST_VERIFICATION_CODE);
	}
	// The tab bar shows while signed out too; a page renders only once Clerk and
	// Convex both have the session.
	await expect(page.locator("main")).toBeVisible({ timeout: 30_000 });
	await dismissWhatsNew(page);
}

/**
 * The "New in Fairway" notice (APP-1955) opens as a modal once per release,
 * from the live appelent.nl feed, and blocks every click behind it. Sign-in
 * lands on the public home page, which has no notice, so open a signed-in
 * page, wait for the notice to mark itself seen (localStorage, kept in the
 * stored session for later tests) and close it. With the feed unreachable it
 * never opens.
 */
async function dismissWhatsNew(page: Page) {
	await page.goto("/courses");
	await expect(page.locator("main")).toBeVisible({ timeout: 30_000 });
	// The notice writes this key as it opens; the feed gives up after 10 s.
	const seen = () =>
		page.evaluate(() => window.localStorage.getItem("fairway:whats-new-seen"));
	await expect
		.poll(seen, { timeout: 15_000 })
		.not.toBeNull()
		.catch(() => {});
	const notice = page.getByRole("dialog", { name: "New in Fairway" });
	if (await notice.isVisible()) {
		await notice.getByRole("button", { name: "Got it" }).click();
		await expect(notice).toBeHidden();
	}
}
