import { describe, expect, it } from "vitest";
import oosterhoutse from "./__fixtures__/oosterhoutse.overpass.json";
import welderen from "./__fixtures__/welderen.overpass.json";
import { detectLoops, selectLoops } from "./loops";
import { normalizeCourse } from "./osm";

const holesOf = (fixture: { elements: unknown[] }) =>
	normalizeCourse(
		fixture.elements as Parameters<typeof normalizeCourse>[0],
	).holes.map((h) => ({ ref: h.ref, number: h.number }));

describe("detectLoops", () => {
	it("splits plain 1–18 into two loops and parenthesized refs into their own", () => {
		const loops = detectLoops([
			...Array.from({ length: 18 }, (_, i) => ({
				ref: `${i + 1}`,
				number: i + 1,
			})),
			...Array.from({ length: 9 }, (_, i) => ({
				ref: `(${i + 1})`,
				number: i + 1,
			})),
		]);
		expect(loops.map((l) => l.label)).toEqual(["1–9", "10–18", "(1)–(9)"]);
		expect(loops[0].refs).toEqual([
			"1",
			"2",
			"3",
			"4",
			"5",
			"6",
			"7",
			"8",
			"9",
		]);
		expect(loops[2].refs[0]).toBe("(1)");
		expect(loops[2].refs).toHaveLength(9);
	});

	it("orders refs numerically within a loop regardless of input order", () => {
		const loops = detectLoops([
			{ ref: "3", number: 3 },
			{ ref: "1", number: 1 },
			{ ref: "2", number: 2 },
		]);
		expect(loops).toHaveLength(1);
		expect(loops[0].refs).toEqual(["1", "2", "3"]);
		expect(loops[0].label).toBe("1–3");
	});

	it("finds three 9-hole loops at Welderen (real data)", () => {
		const loops = detectLoops(holesOf(welderen));
		expect(loops).toHaveLength(3);
		expect(loops.every((l) => l.refs.length === 9)).toBe(true);
	});

	it("finds three 9-hole loops at De Oosterhoutse (real data)", () => {
		const loops = detectLoops(holesOf(oosterhoutse));
		expect(loops).toHaveLength(3);
		expect(loops.every((l) => l.refs.length === 9)).toBe(true);
	});
});

describe("selectLoops", () => {
	const holes = [
		...Array.from({ length: 18 }, (_, i) => ({
			ref: String(i + 1),
			number: i + 1,
			par: 4,
			strokeIndex: i + 1,
		})),
		{ ref: "(1)", number: 1, par: 3 },
		{ number: 19 },
	];
	const loops = detectLoops(holes);

	it("leaves holes without a ref out of every loop", () => {
		expect(loops.map((l) => l.label)).toEqual(["1–9", "10–18", "(1)–(1)"]);
	});
	it("totals par and flags holes without par or stroke index", () => {
		const eighteen = selectLoops(holes, loops, [0, 1]);
		expect(eighteen.holeRefs).toHaveLength(18);
		expect(eighteen.par).toBe(72);
		expect(eighteen.parHoles).toBe(18);
		expect(eighteen.incomplete).toEqual([]);
		expect(eighteen.label).toBe("1–9 + 10–18");
		expect(selectLoops(holes, loops, [2]).incomplete).toEqual(["(1)"]);
	});
	it("counts only the holes that have a par", () => {
		const partial = [
			{ ref: "1", number: 1, par: 4, strokeIndex: 1 },
			{ ref: "2", number: 2, par: 3 },
			{ ref: "3", number: 3, strokeIndex: 3 },
			{ ref: "4", number: 4 },
		];
		const loop = selectLoops(partial, detectLoops(partial), [0]);
		expect(loop.par).toBe(7);
		expect(loop.parHoles).toBe(2);
		expect(loop.holeRefs).toHaveLength(4);
		expect(selectLoops(partial, detectLoops(partial), [0, 0]).parHoles).toBe(4);
	});
});
