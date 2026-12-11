// Screenshots each SF-*.dc.html board as a PNG beside this script.
// Usage: node shoot.mjs <dir-with-project>   (run from the repo root)
import { readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const here = dirname(fileURLToPath(import.meta.url));
const dir = resolve(process.argv[2] ?? here, "project");
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1600, height: 1200 } });
for (const f of readdirSync(dir).filter((n) => /^SF-.*\.dc\.html$/.test(n))) {
	await page.goto(`file://${join(dir, f)}`);
	await page.locator(".board").screenshot({ path: join(here, f.replace(".dc.html", ".png")) });
	console.log(f);
}
await browser.close();
