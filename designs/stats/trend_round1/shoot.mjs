// Screenshots every artboard. Run from the repo root: node designs/stats/trend_round1/shoot.mjs
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
const dir = dirname(fileURLToPath(import.meta.url));
const boards = JSON.parse(readFileSync(join(dir, "boards.json"), "utf8"));
const b = await chromium.launch();
for (const [name, { w, h }] of Object.entries(boards)) {
	const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1.5 });
	const html = readFileSync(join(dir, `${name}.dc.html`), "utf8").replace(/<script[\s\S]*?<\/script>/g, "");
	await p.setContent(html);
	const over = await p.evaluate(() => [...document.querySelectorAll(".card,.list,.pick,.legend,.prow")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => `${e.className}: ${e.textContent.slice(0, 40)}`));
	if (over.length) console.log(name, "overflow", over);
	await p.screenshot({ path: join(dir, `${name}.png`) });
}
await b.close();
