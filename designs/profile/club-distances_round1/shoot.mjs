// Screenshots every artboard (scripts stripped; the markup is static).
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const pw = process.env.PLAYWRIGHT ?? "@playwright/test";
const { chromium } = await import(pw);
const dir = join(dirname(fileURLToPath(import.meta.url)), "project");
const shots = join(dirname(fileURLToPath(import.meta.url)), "shots");
mkdirSync(shots, { recursive: true });
const browser = await chromium.launch();
for (const file of readdirSync(dir).filter((f) => f.endsWith(".dc.html"))) {
	const source = readFileSync(join(dir, file), "utf8");
	const [, width, height] = source.match(/"width":(\d+),"height":(\d+)/);
	const page = await browser.newPage({ viewport: { width: Number(width), height: Number(height) }, deviceScaleFactor: 1.5 });
	await page.setContent(source.replace(/<script[\s\S]*?<\/script>/g, ""));
	await page.screenshot({ path: join(shots, file.replace(".dc.html", ".png")) });
}
await browser.close();
