import { RESULT_BUCKETS } from "@fairway/core/scoring";
import {
	course,
	darkColors,
	lightColors,
	SECTION_FOOTER_INK,
	SECTION_HEADER_INK,
	type Tokens,
} from "./tokens";

/** WCAG 2 relative luminance of an opaque `#rrggbb`. */
function luminance(hex: string): number {
	const [r, g, b] = [1, 3, 5].map((i) => {
		const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

const schemes: [string, Tokens][] = [
	["light", lightColors],
	["dark", darkColors],
];
const grounds = ["bg", "surface", "surface2"] as const;

describe("scoring tokens", () => {
	it("has one token per result bucket, in both schemes", () => {
		expect(RESULT_BUCKETS).toEqual([
			"albatross",
			"eagle",
			"birdie",
			"par",
			"bogey",
			"double",
		]);
		for (const [, colors] of schemes) {
			for (const bucket of RESULT_BUCKETS) {
				expect(colors[bucket]).toMatch(/^#[0-9a-f]{6}$/);
			}
		}
	});

	it.each(
		schemes.flatMap(([scheme, colors]) =>
			RESULT_BUCKETS.flatMap((bucket) =>
				grounds.map((ground) => ({ scheme, colors, bucket, ground })),
			),
		),
	)("$scheme $bucket reaches 3:1 on $ground", ({ colors, bucket, ground }) => {
		expect(contrast(colors[bucket], colors[ground])).toBeGreaterThanOrEqual(3);
	});

	it.each(schemes)("%s trend chart marks reach 3:1 on surface", (_, colors) => {
		for (const mark of ["accentFill", "chartOther", "text"] as const) {
			expect(contrast(colors[mark], colors.surface)).toBeGreaterThanOrEqual(3);
		}
	});

	it("keeps the eagle chart-mark values", () => {
		expect(lightColors.eagle).toBe("#14593a");
		expect(darkColors.eagle).toBe("#6fdc9f");
	});

	it.each(
		schemes.flatMap(([scheme, colors]) =>
			(
				[
					["eagleFill", "onEagleFill"],
					["birdieFill", "onBirdieFill"],
					["bogeyFill", "onBogeyFill"],
					["doubleFill", "onDoubleFill"],
					["tripleFill", "onTripleFill"],
				] as const
			).map(([fill, ink]) => ({ scheme, colors, fill, ink })),
		),
	)("$scheme $ink reaches 4.5:1 on $fill", ({ colors, fill, ink }) => {
		expect(contrast(colors[ink], colors[fill])).toBeGreaterThanOrEqual(4.5);
	});

	it("tells every bucket apart from its neighbours", () => {
		for (const [, colors] of schemes) {
			const values = RESULT_BUCKETS.map((bucket) => colors[bucket]);
			expect(new Set(values).size).toBe(values.length);
		}
	});

	it("leaves the course palette alone", () => {
		expect(course.birdie).toBe("#e0532f");
		expect(course.flag).toBe("#e0532f");
	});
});

describe("section header ink", () => {
	it("is the themed muted text, not a system colour", () => {
		expect(SECTION_HEADER_INK).toBe("textMuted");
	});

	it.each(schemes)("reaches 4.5:1 on bg in %s", (_, colors) => {
		expect(
			contrast(colors[SECTION_HEADER_INK], colors.bg),
		).toBeGreaterThanOrEqual(4.5);
	});

	it("matches the recorded ratios", () => {
		expect(contrast(lightColors.textMuted, lightColors.bg)).toBeCloseTo(
			5.96,
			2,
		);
		expect(contrast(darkColors.textMuted, darkColors.bg)).toBeCloseTo(7.77, 2);
	});
});

describe("contrast", () => {
	it("matches the recorded eagle ratios", () => {
		// DESIGN_SYSTEM.md, Contrast: light eagle on bg / surface / surface2.
		expect(contrast("#14593a", "#f3f4ef")).toBeCloseTo(7.54, 2);
		expect(contrast("#14593a", "#ffffff")).toBeCloseTo(8.33, 2);
		expect(contrast("#14593a", "#e7ebe3")).toBeCloseTo(6.9, 2);
	});
});

describe("section footer ink", () => {
	it("is the themed muted text, not a system colour", () => {
		expect(SECTION_FOOTER_INK).toBe("textMuted");
	});

	it.each(schemes)("reaches 4.5:1 on bg in %s", (_, colors) => {
		expect(
			contrast(colors[SECTION_FOOTER_INK], colors.bg),
		).toBeGreaterThanOrEqual(4.5);
	});

	it.each(schemes)("stays secondary to row text in %s", (_, colors) => {
		expect(colors[SECTION_FOOTER_INK]).not.toBe(colors.text);
	});
});
