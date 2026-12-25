// Screenshots of each board in scorecard-stats_final.html: node designs/rounds/scorecard-stats_final/shoot.mjs
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const here = dirname(fileURLToPath(import.meta.url));
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1900, height: 1200 } });
await page.goto(pathToFileURL(join(here, "..", "scorecard-stats_final.html")).href);
for (const id of ["portrait-light", "portrait-dark", "landscape-light", "landscape-dark", "small", "back-nine", "scramble"]) {
	await page.locator(`#${id} .phone`).screenshot({ path: join(here, `${id}.png`) });
}
await page.screenshot({ path: join(here, "all.png"), fullPage: true });
await browser.close();
