import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { polygonCentroid, routeMeters } from "@fairway/core/geo";
import { describe, expect, it } from "vitest";
import { GEOMETRY_FILES, geometryFor } from "./geometry.files";
import { CATALOG } from "./index";

const convexDir = join(import.meta.dirname, "..");

/** Every .ts file under convex/, as paths relative to it. */
function convexModules(dir = convexDir): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			return entry.name === "_generated" ? [] : convexModules(path);
		}
		return entry.name.endsWith(".ts") ? [relative(convexDir, path)] : [];
	});
}

/** How far a tee's mapped route may be off the card: positions come from an
 *  aerial photo, and a card rounds and measures from the marker. */
const cardTolerance = (meters: number) => Math.max(12, meters * 0.05);

/** Holes where the ground and the card disagree, with the gap accepted.
 *  (7): the only tee visible on the aerial is the pad by the (6) green; 226-230 m
 *  from the green is past the ditch, in a farm field. The card is from 2016. */
const CARD_DISAGREES: Record<string, number> = {
	"welderen-par3 (7)": 35,
};

/** Every file under convex/ an entry module reaches through relative
 *  imports, itself included. */
function bundledFiles(entry: string): string[] {
	const seen = new Set<string>();
	const visit = (file: string) => {
		if (seen.has(file)) return;
		seen.add(file);
		if (!file.endsWith(".ts")) return;
		const source = readFileSync(file, "utf8");
		for (const [, spec] of source.matchAll(
			/(?:from|import)\s*\(?\s*["'](\.[^"']+)["']/g,
		)) {
			const target = join(dirname(file), spec);
			// TypeScript resolves `./x.js` to `./x.ts`, and so does the bundler.
			const candidates = [
				target,
				`${target}.ts`,
				target.replace(/\.js$/, ".ts"),
				join(target, "index.ts"),
			];
			const found = candidates.find(
				(c) => existsSync(c) && statSync(c).isFile(),
			);
			if (found) visit(found);
		}
	};
	visit(join(convexDir, entry));
	return [...seen];
}

describe("course catalog", () => {
	// APP-2063: the geometry ships through `convex import`, not the bundle.
	// Convex bundles every module whose name has one dot, and what it imports.
	it("keeps the geometry files out of the functions bundle", () => {
		const entryPoints = convexModules().filter(
			(path) => (path.split("/").pop()?.match(/\./g) ?? []).length === 1,
		);
		expect(entryPoints).toContain("courseCatalog.ts");
		const offenders = entryPoints.filter((entry) =>
			bundledFiles(entry).some((file) =>
				file.startsWith(join(convexDir, "catalog/geometry")),
			),
		);
		expect(offenders).toEqual([]);
	});

	it("has a geometry file for every relation a course names", () => {
		for (const course of CATALOG) {
			if (course.osmRelationId === undefined) continue;
			expect(GEOMETRY_FILES[course.osmRelationId], course.key).toBeDefined();
		}
		const files = readdirSync(join(convexDir, "catalog/geometry")).filter((f) =>
			f.endsWith(".json"),
		);
		expect(files.map((f) => Number(f.replace(".json", ""))).sort()).toEqual(
			Object.keys(GEOMETRY_FILES).map(Number).sort(),
		);
	});

	it("has unique, stable keys", () => {
		const keys = CATALOG.map((c) => c.key);
		expect(new Set(keys).size).toBe(keys.length);
		for (const key of keys) expect(key).toMatch(/^[a-z0-9-]+$/);
	});

	for (const course of CATALOG) {
		describe(course.key, () => {
			it("names its club", () => {
				expect(course.club.trim()).not.toBe("");
			});

			it("numbers holes 1..n with unique refs", () => {
				expect(course.holes.map((h) => h.number)).toEqual(
					course.holes.map((_, i) => i + 1),
				);
				const refs = course.holes.map((h) => h.ref);
				expect(new Set(refs).size).toBe(refs.length);
			});

			it("has plausible par and a unique stroke index per hole", () => {
				for (const h of course.holes) {
					expect([3, 4, 5, 6]).toContain(h.par);
					expect(h.strokeIndex).toBeGreaterThanOrEqual(1);
					expect(h.strokeIndex).toBeLessThanOrEqual(18);
					expect(h.lengthMeters).toBeGreaterThan(40);
				}
				const si = course.holes.map((h) => h.strokeIndex);
				expect(new Set(si).size).toBe(si.length);
			});

			it("rates every tee and cites a source", () => {
				expect(course.tees.length).toBeGreaterThan(0);
				const names = course.tees.map((t) => t.name);
				expect(new Set(names).size).toBe(names.length);
				const ninehole = course.holes.length === 9;
				for (const t of course.tees) {
					expect(t.slopeRating).toBeGreaterThanOrEqual(55);
					expect(t.slopeRating).toBeLessThanOrEqual(155);
					const [lo, hi] = ninehole ? [20, 40] : [50, 80];
					expect(t.courseRating).toBeGreaterThan(lo);
					expect(t.courseRating).toBeLessThan(hi);
				}
				expect(course.sources.length).toBeGreaterThan(0);
			});

			it("has map geometry for every hole, at most one green each", () => {
				// A course OSM has not mapped yet has no relation; its notes say so.
				if (course.osmRelationId === undefined) {
					expect(course.notes).toMatch(/map/i);
					return;
				}
				const geometry = geometryFor(course);
				expect(geometry.map((g) => g.ref)).toEqual(
					course.holes.map((h) => h.ref),
				);
				for (const g of geometry) {
					expect(g.holeLine?.length ?? 0).toBeGreaterThan(1);
					expect(g.greens.length).toBeLessThanOrEqual(1);
				}
				// Holes without a mapped green fall back to the hole line's end.
				const withGreen = geometry.filter((g) => g.greens.length > 0);
				expect(withGreen.length / geometry.length).toBeGreaterThan(0.8);
			});

			it("has a card length per tee color on every hole", () => {
				for (const tee of course.tees) {
					expect(tee.marker).toMatch(/^(white|yellow|blue|red|orange)$/);
					for (const h of course.holes) {
						expect(h.lengths[tee.marker]).toBeGreaterThan(40);
					}
				}
			});

			it("places every tee color so its route matches the card", () => {
				if (course.osmRelationId === undefined) return;
				const geometry = geometryFor(course);
				const off: string[] = [];
				const markers = new Set(course.tees.map((tee) => tee.marker));
				for (const h of course.holes) {
					const g = geometry.find((x) => x.ref === h.ref);
					if (!g) throw new Error(`no geometry for ${h.ref}`);
					const green = g.greens[0]
						? polygonCentroid(g.greens[0])
						: g.holeLine[g.holeLine.length - 1];
					for (const marker of markers) {
						const box = g.teeBoxes.find((b) => b.colors.includes(marker));
						const card = h.lengths[marker];
						if (!box) {
							off.push(`${h.ref} ${marker}: no tee box`);
							continue;
						}
						const route = routeMeters(box.position, g.holeLine, green);
						const allowed =
							CARD_DISAGREES[`${course.key} ${h.ref}`] ?? cardTolerance(card);
						if (Math.abs(route - card) > allowed) {
							off.push(`${h.ref} ${marker}: ${Math.round(route)} vs ${card}`);
						}
					}
				}
				expect(off).toEqual([]);
			});
		});
	}
});
