#!/usr/bin/env node
// Turns a GPS trace the phone shared ("Deel opname", APP-2070) into a fixture
// for the shot detector's tests (APP-1252): trimmed to the round, round id
// dropped, hand-marked shots as the truth. Writes `<date>-<course>.json` and a
// README beside it into packages/core/src/__fixtures__/gps-traces/ (or --out).
//
//   pnpm gps-trace:fixture ~/Downloads/fairway-trace-….jsonl [--out DIR]
//
// Refuses to overwrite a fixture, so a README with notes is never lost.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
	fixtureName,
	fixtureSummary,
	parseTrace,
	traceFixture,
} from "../packages/core/src/gps-trace.ts";

const DEFAULT_OUT = join(
	dirname(fileURLToPath(import.meta.url)),
	"../packages/core/src/__fixtures__/gps-traces",
);

/** The README for one round: what is in it, and room for what Eric saw. */
export function fixtureReadme(name, fixture, skipped) {
	const s = fixtureSummary(fixture);
	const holes = s.shotsPerHole
		.map(([hole, shots]) => `${hole + 1}: ${shots}`)
		.join(", ");
	return `# ${fixture.course.name}, ${fixture.startedAt.slice(0, 10)}

Recorded with "Ronde opnemen voor slagherkenning" (APP-2070) for the shot
detector of APP-1252. Fixture: \`${name}.json\`.

- Samples: ${s.fixes} (${s.foreground} foreground, ${s.background} background)
- Marked shots: ${s.shots} (per hole, from 1: ${holes})
- Length: ${s.durationMinutes} min, from ${fixture.startedAt}
- Lines skipped when reading the export: ${skipped}

## Waits for the group ahead

<!-- Hole and rough time of each obvious wait, as noted on the course. -->

## Notes

<!-- Anything that explains odd samples: a lost ball, a cart, a phone left in the bag. -->
`;
}

/** Converts one export; returns the paths written. */
export function convert(input, outDir = DEFAULT_OUT) {
	const trace = parseTrace(readFileSync(input, "utf8"));
	const fixture = traceFixture(trace);
	const name = fixtureName(fixture);
	const json = join(outDir, `${name}.json`);
	const readme = join(outDir, `${name}.md`);
	for (const path of [json, readme]) {
		if (existsSync(path)) throw new Error(`${path} exists; not overwriting`);
	}
	mkdirSync(outDir, { recursive: true });
	writeFileSync(json, `${JSON.stringify(fixture, null, "\t")}\n`);
	writeFileSync(readme, fixtureReadme(name, fixture, trace.skipped));
	return { json, readme };
}

/** The exports to convert and the optional `--out` folder; null when unusable. */
export function parseArgs(args) {
	const outAt = args.indexOf("--out");
	if (outAt < 0) return args.length > 0 ? { inputs: args, out: undefined } : null;
	const out = args[outAt + 1];
	const inputs = args.filter((_, i) => i !== outAt && i !== outAt + 1);
	return out && inputs.length > 0 ? { inputs, out } : null;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const parsed = parseArgs(process.argv.slice(2));
	if (!parsed) {
		console.error("Usage: pnpm gps-trace:fixture <export.jsonl>… [--out DIR]");
		process.exit(1);
	}
	const { inputs, out } = parsed;
	for (const input of inputs) {
		const { json, readme } = convert(input, out ? resolve(out) : undefined);
		console.log(`Wrote ${json}\n      ${readme}`);
	}
}
