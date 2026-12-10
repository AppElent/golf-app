// Screenshots every artboard. Run from the repo root: node designs/rounds/round-detail_final/shoot.mjs
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const dir = dirname(fileURLToPath(import.meta.url));
const browser = await chromium.launch();
for (const file of readdirSync(dir).filter((f) => f.endsWith(".dc.html"))) {
	const source = readFileSync(join(dir, file), "utf8");
	const [, width, height] = source.match(/"width":(\d+),"height":(\d+)/);
	const page = await browser.newPage({
		viewport: { width: Number(width), height: Number(height) },
		deviceScaleFactor: 1.5,
	});
	await page.setContent(source.replace(/<script[\s\S]*?<\/script>/g, ""));
	await page.screenshot({
		path: join(dir, file.replace(".dc.html", ".png")),
	});
}
await browser.close();
