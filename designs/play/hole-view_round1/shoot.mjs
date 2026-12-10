// Screenshots the boards: node designs/play/hole-view_round1/shoot.mjs <work folder>
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const work = process.argv[2];
const { sizes } = JSON.parse(readFileSync(join(work, "boards.json"), "utf8"));
const browser = await chromium.launch();
for (const colorScheme of ["light", "dark"]) {
	mkdirSync(join(work, "shots", colorScheme), { recursive: true });
	for (const [file, { w, h, live }] of Object.entries(sizes)) {
		if (live) continue; // needs the canvas runtime
		const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1.5, colorScheme });
		await page.goto(pathToFileURL(join(work, "project", file)).href);
		const wrong = await page.evaluate(() => [
			...[...document.querySelectorAll("[data-fit]")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => `text too wide by ${e.scrollWidth - e.clientWidth}`),
			...[...document.querySelectorAll("[data-rail]")].flatMap((e) => [
				...(e.offsetHeight > Number(e.dataset.room) + 1 ? [`rail ${e.offsetHeight} > ${e.dataset.room}`] : []),
				...[...e.querySelectorAll("button")].filter((b) => b.scrollWidth > b.clientWidth + 1 || b.firstChild.offsetWidth > b.clientWidth - 8).map((b) => `row too wide: ${b.textContent}`),
			]),
		]);
		if (colorScheme === "light" && wrong.length) console.log(file, wrong);
		await page.screenshot({ path: join(work, "shots", colorScheme, file.replace(".dc.html", ".jpg")), type: "jpeg", quality: 82 });
		await page.close();
	}
}
await browser.close();
