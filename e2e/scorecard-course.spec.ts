import { expect, type Page, test } from "@playwright/test";

// APP-1251: a club that is not in the catalog. The golfer types its scorecard
// into a course of their own on the web, and plays it on the phone. The
// course is deleted at the end, also when a step fails. Its name sorts after
// the catalog, so the other specs still open a catalog course first.

const card = { club: "Golfclub Zz E2e", city: "Leiden" };

/** 9 holes, par 4, odd stroke indexes, as 9-hole cards often print them. */
const SI = [5, 13, 1, 9, 17, 3, 11, 7, 15];

async function deleteCourse(page: Page) {
	await page.getByRole("button", { name: "Delete course" }).click();
	await page
		.getByRole("button", { name: "Delete course", exact: true })
		.click();
	await page.waitForURL("**/courses");
}

async function shoot(
	page: Page,
	info: { outputPath(name: string): string },
	name: string,
) {
	await page.screenshot({
		path: info.outputPath(`${name}.png`),
		fullPage: true,
	});
}

for (const scheme of ["light", "dark"] as const) {
	test.describe(`${scheme} theme`, () => {
		test.use({ colorScheme: scheme });

		test("a course from a scorecard", async ({ page }, info) => {
			const tag = `${info.project.name}-${scheme}`;
			const name = `Zz e2e ${tag} ${Date.now()}`;

			await page.goto("/courses");
			await page
				.getByRole("link", { name: "New course from a scorecard" })
				.click();
			await page
				.getByRole("heading", { name: "New course from a scorecard" })
				.waitFor();
			await expect(
				page.getByRole("navigation", { name: "Breadcrumb" }),
			).toContainText("New course");

			// Nothing filled in: each field names what is missing.
			await page
				.getByRole("button", { name: "Continue to the scorecard" })
				.click();
			await expect(page.getByText("Enter the club.")).toBeVisible();
			await expect(page.getByLabel("Club")).toBeFocused();
			await shoot(page, info, `new-invalid-${tag}`);

			await page.getByLabel("Club").fill(card.club);
			await page.getByLabel("Course name").fill(name);
			await page.getByLabel("City").fill(card.city);
			await page.getByText("9 holes", { exact: true }).click();
			await expect(
				page.getByRole("checkbox", { name: /Also suggest it/ }),
			).toBeChecked();
			await page
				.getByRole("button", { name: "Continue to the scorecard" })
				.click();

			await page.getByRole("heading", { name, level: 1 }).waitFor();
			try {
				await expect(page.getByText("0 of 9 holes filled in")).toBeVisible();
				await expect(
					page.getByRole("checkbox", { name: "Suggested to Fairway" }),
				).toBeChecked();

				await page.getByRole("button", { name: "Add tee" }).click();
				await page.getByRole("button", { name: "Yellow" }).click();
				await page.getByLabel("Yellow, men, course rating").fill("35.2");
				await page.getByLabel("Yellow, men, slope").fill("29");
				await expect(
					page.getByText("Slope is between 55 and 155."),
				).toBeVisible();
				await page.getByLabel("Yellow, men, slope").fill("120");

				for (const [i, si] of SI.entries()) {
					await page.getByLabel(`Hole ${i + 1}, par`).fill("4");
					await page.getByLabel(`Hole ${i + 1}, stroke index`).fill(String(si));
					await page
						.getByLabel(`Hole ${i + 1}, Yellow tee, metres`)
						.fill(String(300 + i * 10));
				}
				// The same stroke index twice is flagged on both holes, counted once,
				// and blocks Save.
				await page.getByLabel("Hole 2, stroke index").fill("5");
				await expect(
					page.getByLabel("Hole 1, stroke index"),
				).toHaveAccessibleDescription(
					"SI 5 is on hole 2 too. Use each number once.",
				);
				await expect(
					page.getByLabel("Hole 2, stroke index"),
				).toHaveAccessibleDescription(
					"SI 5 is on hole 1 too. Use each number once.",
				);
				await expect(page.getByText("1 thing to fix.")).toBeVisible();
				await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
				await shoot(page, info, `editor-invalid-${tag}`);

				await page.getByLabel("Hole 2, stroke index").fill("13");
				await expect(page.getByText("Ready to play.")).toBeVisible();
				await page.getByRole("button", { name: "Save" }).click();
				await expect(
					page.getByRole("button", { name: "Saved" }),
				).toBeDisabled();
				await shoot(page, info, `editor-saved-${tag}`);

				// Saved: the card comes back after a reload.
				await page.reload();
				await expect(page.getByLabel("Hole 9, stroke index")).toHaveValue("15");
				await expect(page.getByLabel("Yellow, men, course rating")).toHaveValue(
					"35.2",
				);

				// Withdraw the suggestion, then file it again.
				const suggested = page.getByRole("checkbox", {
					name: "Suggested to Fairway",
				});
				await suggested.uncheck({ force: true });
				await expect(suggested).not.toBeChecked();
				await expect(suggested).toBeEnabled();
				await suggested.check({ force: true });
				await expect(suggested).toBeChecked();

				// An unsaved change asks before leaving.
				await page.getByLabel("Hole 1, par").fill("5");
				await page
					.getByRole("navigation", { name: "Breadcrumb" })
					.getByRole("link", { name: "Courses" })
					.click();
				await expect(page.getByText("Leave without saving?")).toBeVisible();
				await page.getByRole("button", { name: "Stay" }).click();
				await page.getByLabel("Hole 1, par").fill("4");

				// The list marks it as the golfer's own course without a map.
				await page
					.getByRole("navigation", { name: "Breadcrumb" })
					.getByRole("link", { name: "Courses" })
					.click();
				const row = page.getByRole("link", { name: new RegExp(name) });
				await expect(row).toContainText("My course");
				await expect(row).toContainText("No map");
				await expect(row).toContainText(`${card.club} · ${card.city}`);
				await shoot(page, info, `list-${tag}`);
				await row.click();
				await page.getByRole("heading", { name, level: 1 }).waitFor();
			} finally {
				await deleteCourse(page);
			}
			await expect(
				page.getByRole("link", { name: new RegExp(name) }),
			).toHaveCount(0);
		});
	});
}
